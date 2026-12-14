import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { cacheLife, cacheTag } from 'next/cache';

export const BASE = 'https://www.vbridge.in/';

type AlbumRow = {
  key: string; slug: string; title: string; label: string | null; description: string; intro: string | null;
  grid_class: string | null; lead: { id: string; title: string; w: number; h: number } | null;
  sections: [string, number, number][] | null; og_image_path: string | null; sort_order: number;
};
type PhotoRow = { id?: string; legacy_id: string | null; album_key: string; title: string; width: number; height: number;
  full_path: string; thumb_path: string; sort_order: number; featured_order: number | null; full_src?: string; thumb_src?: string };

async function load(): Promise<{ albums: AlbumRow[]; photos: PhotoRow[]; base: string; fromDb: boolean }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anon) {
    const sb = createClient(url, anon, { auth: { persistSession: false } });
    const [a, p] = await Promise.all([
      sb.from('albums').select('*').order('sort_order'),
      sb.from('photos').select('*, albums(key)').order('sort_order').range(0, 4999), // PostgREST caps at 1000 by default; raise max-rows in Supabase if the library grows past that
    ]);
    if (a.error) throw a.error;
    if (p.error) throw p.error;
    const photos = (p.data as any[]).map((r) => ({ ...r, id: r.id, album_key: r.albums.key }));
    return { albums: a.data as AlbumRow[], photos, base: `${url}/storage/v1/object/public/photos/`, fromDb: true };
  }
  if (process.env.NODE_ENV === 'production') throw new Error('NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are required for production builds (the manifest fallback is dev-only).');
  // No keys yet: use the manifest produced by scripts/migrate.mjs --dry-run, images from the static site's folders.
  const m = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'manifest.json'), 'utf8'));
  return { albums: m.albums, photos: m.photos, base: '/legacy/', fromDb: false };
}

/** Everything script.js needs (window.SITE) plus per-album metadata. */
export async function getSite() {
  'use cache';
  cacheLife('hours');
  cacheTag('site'); // admin saves call revalidateTag('site')
  const { albums, photos, base, fromDb } = await load();
  const GALLERY: Record<string, { id: string; title: string; w: number; h: number }[]> = {};
  const paths: Record<string, [string, string]> = {};
  for (const a of albums) GALLERY[a.key] = [];
  const sorted = [...photos].sort((x, y) => x.sort_order - y.sort_order);
  for (const p of sorted) {
    const id = p.legacy_id ?? p.id!;
    GALLERY[p.album_key]?.push({ id, title: p.title, w: p.width, h: p.height });
    paths[id] = fromDb ? [p.full_path, p.thumb_path] : [p.full_src!, p.thumb_src!];
  }
  for (const a of albums) if (a.lead) paths[a.lead.id] = [fromDb ? `full/${a.lead.id}.jpg` : `photos/${a.lead.id}.jpg`, ''];

  const SLUG: Record<string, string> = { sel: 'favourites' };
  for (const a of albums) SLUG[a.key] = a.slug;
  const CHAPTERS = albums.map((a) => ({
    k: a.key, t: a.title, ...(a.label ? { l: a.label } : {}), d: a.description,
    ...(a.grid_class ? { g: a.grid_class } : {}), ...(a.lead ? { lead: a.lead } : {}),
    ...(a.intro ? { intro: a.intro } : {}),
    ...(a.sections && a.key !== 'monochrome' ? { sections: a.sections } : {}),
  }));
  const mono = albums.find((a) => a.key === 'monochrome');
  const MONO_N = mono?.sections?.[0]?.[2] ?? (GALLERY.monochrome?.length ?? 0);
  const LAND_W = (GALLERY.landscape ?? []).filter((p) => p.w > p.h).length;
  const FEATURED = sorted
    .filter((p) => p.featured_order !== null)
    .sort((x, y) => x.featured_order! - y.featured_order!)
    .map((p) => [p.album_key, p.title] as [string, string]);
  return { site: { GALLERY, CHAPTERS, SLUG, MONO_N, LAND_W, FEATURED, paths, base }, albums };
}

export type AlbumMeta = Awaited<ReturnType<typeof getSite>>['albums'][number];
