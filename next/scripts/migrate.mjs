// Usage:
//   node scripts/migrate.mjs --dry-run        # no keys needed; verifies files, writes manifest.json
//   node scripts/migrate.mjs                  # uploads + inserts (needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local)
// Safe to re-run: uploads use upsert, rows are upserted on legacy_id / slug.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); // static site root
const DRY = process.argv.includes('--dry-run');

// 1. Run the REAL reshape code from the static site (data.js + first 24 lines of script.js), so the DB gets the exact final arrangement.
const dataJs = fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8');
const scriptLines = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8').split('\n');
const featuredLine = scriptLines.find((l) => l.startsWith('const FEATURED='));
const reshape = scriptLines.slice(0, 24).join('\n'); // through `const SLUG=...`
const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(
  `${dataJs}\nconst GALLERY=window.GALLERY;\n${reshape}\n${featuredLine}\nglobalThis.__out={GALLERY,CHAPTERS,SLUG,FEATURED,MONO_N};`,
  ctx,
);
const { GALLERY, CHAPTERS, SLUG, FEATURED, MONO_N } = ctx.__out;

// 2. Build the manifest.
const OG = { uk: 'og/ukdrift.jpg' }; // from build.py COVER
const problems = [];
const albums = CHAPTERS.map((c, i) => ({
  key: c.k, slug: SLUG[c.k], title: c.t, label: c.l ?? null, description: c.d, intro: c.intro ?? null,
  grid_class: c.g ?? null, lead: c.lead ?? null,
  sections: c.sections ?? (c.k === 'monochrome' ? [['Monochrome', 1, MONO_N], ['Light and Shadow', MONO_N + 1, GALLERY.monochrome.length]] : null), og_image_path: OG[c.k] ?? null, sort_order: i,
}));
const photos = [];
for (const a of albums) {
  (GALLERY[a.key] ?? []).forEach((p, i) => {
    const full = `photos/${p.id}.jpg`, thumb = `thumbs/${p.id}.jpg`;
    for (const f of [full, thumb]) if (!fs.existsSync(path.join(ROOT, f))) problems.push(`missing file ${f}`);
    photos.push({ legacy_id: p.id, album_key: a.key, title: p.title, width: p.w, height: p.h, full_src: full, thumb_src: thumb,
      full_path: `full/${p.id}.jpg`, thumb_path: `thumb/${p.id}.jpg`, sort_order: i, featured_order: null });
  });
}
// lead photo (UK cover) is not in GALLERY; it only has a full-size file.
for (const a of albums) if (a.lead && !fs.existsSync(path.join(ROOT, `photos/${a.lead.id}.jpg`))) problems.push(`missing lead ${a.lead.id}`);

// Featured: match on title across ALL albums (a photo can move album, e.g. architecture-02 now lives in UK Drift,
// which made the old site silently drop it and show 5 tiles). Fail loudly on 0 or >1 matches.
FEATURED.forEach(([k, t], n) => {
  const m = photos.filter((p) => p.title === t);
  if (m.length !== 1) problems.push(`featured [${k}, ${t}] matched ${m.length}`);
  else { m[0].featured_order = n; if (m[0].album_key !== k) console.log(`note: featured "${t}" now lives in ${m[0].album_key} (was ${k})`); }
});
const ids = photos.map((p) => p.legacy_id);
if (new Set(ids).size !== ids.length) problems.push('duplicate legacy ids');

// Orphans: files in photos/ that no album uses.
const used = new Set(photos.map((p) => `${p.legacy_id}.jpg`).concat(albums.filter((a) => a.lead).map((a) => `${a.lead.id}.jpg`)));
const orphans = fs.readdirSync(path.join(ROOT, 'photos')).filter((f) => f.endsWith('.jpg') && !used.has(f));

const manifest = { albums, photos };
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`albums: ${albums.length}  photos: ${photos.length}`);
for (const a of albums) console.log(`  ${a.key.padEnd(12)} ${String(photos.filter((p) => p.album_key === a.key).length).padStart(3)}  /${a.slug}.html`);
console.log('featured:', photos.filter((p) => p.featured_order !== null).length, ' orphan jpgs:', orphans.join(', ') || 'none');
if (problems.length) { console.error('\nPROBLEMS:\n' + problems.join('\n')); process.exit(1); }
if (DRY) { console.log('\nDry run OK. manifest.json written.'); process.exit(0); }

// 3. Live run.
const { createClient } = await import('@supabase/supabase-js');
try { process.loadEnvFile(path.join(ROOT, 'next', '.env.local')); } catch {}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in next/.env.local'); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const up = async (dest, src) => {
  const { error } = await sb.storage.from('photos').upload(dest, fs.readFileSync(path.join(ROOT, src)), { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
  if (error) throw new Error(`${dest}: ${error.message}`);
};
const { data: albumRows, error: ae } = await sb.from('albums').upsert(albums, { onConflict: 'slug' }).select('id,key');
if (ae) throw ae;
const idByKey = Object.fromEntries(albumRows.map((r) => [r.key, r.id]));
let n = 0;
for (const p of photos) {
  await up(p.full_path, p.full_src); await up(p.thumb_path, p.thumb_src);
  const { album_key, full_src, thumb_src, ...row } = p;
  const { error } = await sb.from('photos').upsert({ ...row, album_id: idByKey[album_key] }, { onConflict: 'legacy_id' });
  if (error) throw error;
  if (++n % 20 === 0) console.log(`  ${n}/${photos.length}`);
}
for (const a of albums) if (a.lead) await up(`full/${a.lead.id}.jpg`, `photos/${a.lead.id}.jpg`);
console.log('Migration complete.');
