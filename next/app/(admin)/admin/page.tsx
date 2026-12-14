'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, type Session } from '@supabase/supabase-js';
import { resizeForUpload } from '@/lib/resize';
import { refreshSite } from './actions';

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const sb = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
const PUB = `${URL_}/storage/v1/object/public/photos/`;
const RESERVED = ['admin', 'favourites', 'index', 'sitemap', 'api'];

type Album = { id: string; slug: string; key: string; title: string; label: string | null; description: string; intro: string | null;
  lead: { id: string } | null; sections: [string, number, number][] | null; sort_order: number };
type Photo = { id: string; legacy_id: string | null; album_id: string; title: string; width: number; height: number;
  full_path: string; thumb_path: string; sort_order: number; featured_order: number | null };

const css = `
.a{max-width:1200px;margin:0 auto;padding:20px}
.a h1{font-family:Gloock,Georgia,serif;font-weight:400;font-size:24px;margin:0 0 14px}.a h2{font-size:16px;margin:18px 0 8px}
.a input,.a textarea,.a select{background:#1c1c1c;color:#eee;border:1px solid #444;border-radius:6px;padding:8px;font:inherit;width:100%;box-sizing:border-box}
.a textarea{min-height:70px}
.a button{background:#00b4ff;color:#001;border:0;border-radius:6px;padding:8px 12px;font:inherit;font-weight:600;cursor:pointer}
.a button.g{background:#2a2a2a;color:#eee}.a button.d{background:#c0392b;color:#fff}.a button:disabled{opacity:.4;cursor:default}
.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}
.tabs button{background:#222;color:#ccc}.tabs button.on{background:#00b4ff;color:#001}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}
.card{background:#1a1a1a;border:1px solid #333;border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px}
.card img{width:100%;aspect-ratio:4/3;object-fit:contain;background:#000;border-radius:4px}
.row{display:flex;gap:6px}.row>*{flex:1}.row button{padding:6px}
.msg{padding:8px 12px;border-radius:6px;background:#222;margin-bottom:12px}.msg.err{background:#4a1a1a}
.box{background:#171717;border:1px solid #333;border-radius:8px;padding:12px;margin-bottom:14px}
.f{display:grid;gap:8px;grid-template-columns:1fr 1fr}.f .w{grid-column:1/-1}
label{font-size:12px;color:#aaa;display:block;margin-bottom:2px}
.star{color:#ffc400}
`;

export default function Admin() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sel, setSel] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; err?: boolean } | null>(null);
  const [progress, setProgress] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false); // guards against double-clicks (state would be stale inside handlers)

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    const [a, p] = await Promise.all([
      sb.from('albums').select('*').order('sort_order'),
      sb.from('photos').select('*').order('sort_order').range(0, 4999),
    ]);
    if (a.error || p.error) { setMsg({ t: (a.error || p.error)!.message, err: true }); return; }
    setAlbums(a.data as Album[]); setPhotos(p.data as Photo[]);
    setSel((cur) => cur || (a.data![0]?.id ?? ''));
  }, []);
  useEffect(() => { if (session) load(); }, [session, load]);

  const album = albums.find((a) => a.id === sel);
  const list = useMemo(() => photos.filter((p) => p.album_id === sel).sort((x, y) => x.sort_order - y.sort_order), [photos, sel]);
  const albumOf = (id: string) => albums.find((a) => a.id === id);

  // Run one action with controls locked, then refresh data and the public site cache.
  async function run(fn: () => Promise<void>, ok = 'Saved') {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setMsg(null);
    try {
      await fn();
      await load();
      const { data } = await sb.auth.getSession();
      const r = await refreshSite(data.session?.access_token ?? '');
      setMsg(r.ok ? { t: ok } : { t: `${ok}, but the site refresh failed (${r.error}). Public pages update within a few hours, or save again to retry.`, err: true });
    } catch (e: any) { setMsg({ t: e.message || String(e), err: true }); await load(); }
    busyRef.current = false; setBusy(false);
  }
  // Albums with sections only show photos inside the section ranges, so keep the last range in step with the photo count.
  async function fitSections(a: Album | undefined, oldN: number, newN: number) {
    if (!a?.sections?.length || oldN === newN) return;
    const s = a.sections.map((x) => [...x] as [string, number, number]);
    const last = s[s.length - 1];
    if (last[2] !== oldN && last[2] <= newN) return;
    last[2] = newN;
    if (last[1] > last[2]) s.pop();
    must(await sb.from('albums').update({ sections: s.length ? s : null }).eq('id', a.id));
  }
  const must = <T,>(r: { error: { message: string } | null; data?: T }) => { if (r.error) throw new Error(r.error.message); return r.data; };

  if (session === undefined) return <div className="a">Loading…</div>;
  if (!session) return <Login />;

  async function upload(files: FileList) {
    if (!album || busyRef.current) return;
    busyRef.current = true; setBusy(true); setMsg(null);
    try {
    let nextOrder = Math.max(0, ...list.map((p) => p.sort_order)) + 1, done = 0; const errs: string[] = [];
    for (const f of Array.from(files)) { // one at a time: decoding several 6000px images at once can exhaust memory
      setProgress(`Uploading ${done + 1} of ${files.length}: ${f.name}`);
      const id = crypto.randomUUID();
      const fp = `full/${id}.jpg`, tp = `thumb/${id}.jpg`;
      try {
        const r = await resizeForUpload(f);
        const opt = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false };
        must(await sb.storage.from('photos').upload(fp, r.full, opt));
        must(await sb.storage.from('photos').upload(tp, r.thumb, opt));
        const ins = await sb.from('photos').insert({ id, album_id: album.id, title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '),
          width: r.width, height: r.height, full_path: fp, thumb_path: tp, sort_order: nextOrder++ });
        if (ins.error) { await sb.storage.from('photos').remove([fp, tp]); throw new Error(ins.error.message); }
        done++;
      } catch (e: any) { errs.push(`${f.name}: ${e.message || e}`); }
    }
    setProgress('');
    await fitSections(album, list.length, list.length + done);
    await load();
    const { data } = await sb.auth.getSession();
    const r = await refreshSite(data.session?.access_token ?? '');
    setMsg({ t: `Uploaded ${done} of ${files.length}.${errs.length ? ' Failed: ' + errs.join('; ') : ''}${r.ok ? '' : ' Site refresh failed.'}`, err: errs.length > 0 || !r.ok });
    if (fileRef.current) fileRef.current.value = '';
    } catch (e: any) { setMsg({ t: e.message || String(e), err: true }); }
    finally { setProgress(''); busyRef.current = false; setBusy(false); }
  }

  const reorder = (id: string, dir: -1 | 1) => run(async () => {
    const ids = list.map((p) => p.id), i = ids.indexOf(id), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    must(await sb.rpc('reorder_photos', { p_album: sel, p_ids: ids })); // always the full album list
  }, 'Order saved');

  const isLead = (p: Photo) => { const a = albumOf(p.album_id); return !!a?.lead && !!p.legacy_id && a.lead.id === p.legacy_id; };

  const remove = (p: Photo) => {
    if (isLead(p)) { setMsg({ t: 'This photo is the album cover (lead). Change the cover first.', err: true }); return; }
    if (!confirm(`Delete "${p.title || 'untitled'}" permanently?`)) return;
    run(async () => {
      must(await sb.from('photos').delete().eq('id', p.id)); // row first: a leftover file is harmless, a row without a file is a broken image
      await fitSections(albumOf(p.album_id), list.length, list.length - 1);
      const rm = await sb.storage.from('photos').remove([p.full_path, p.thumb_path]);
      if (rm.error || (rm.data?.length ?? 0) < 2) throw new Error('Photo removed from the site, but the image files were not deleted from storage (storage needs the admin SELECT policy; see supabase/migrations).');
    }, 'Deleted');
  };

  const moveTo = (p: Photo, toId: string) => {
    if (!toId || toId === p.album_id) return;
    if (isLead(p)) { setMsg({ t: 'This photo is the album cover (lead). Change the cover first.', err: true }); return; }
    run(async () => {
      const max = Math.max(0, ...photos.filter((x) => x.album_id === toId).map((x) => x.sort_order));
      must(await sb.from('photos').update({ album_id: toId, sort_order: max + 1 }).eq('id', p.id));
      await fitSections(albumOf(p.album_id), list.length, list.length - 1);
      await fitSections(albumOf(toId), photos.filter((x) => x.album_id === toId).length, photos.filter((x) => x.album_id === toId).length + 1);
    }, 'Moved. Check section ranges in both albums.');
  };

  const fav = (p: Photo) => run(async () => {
    const max = Math.max(0, ...photos.map((x) => x.featured_order ?? 0));
    must(await sb.from('photos').update({ featured_order: p.featured_order === null ? max + 1 : null }).eq('id', p.id));
  });

  const saveTitle = (p: Photo, title: string) => { if (title !== p.title) run(async () => { must(await sb.from('photos').update({ title }).eq('id', p.id)); }); };

  return (
    <div className="a">
      <style>{css}</style>
      <div className="bar"><h1 style={{ flex: 1, margin: 0 }}>Portfolio admin</h1>
        <a href="/" target="_blank" style={{ color: '#00b4ff' }}>View site</a>
        <button className="g" onClick={() => sb.auth.signOut()}>Sign out</button></div>
      {msg && <div className={'msg' + (msg.err ? ' err' : '')}>{msg.t}</div>}
      {progress && <div className="msg">{progress}</div>}

      <div className="bar tabs">
        {albums.map((a) => <button key={a.id} className={a.id === sel ? 'on' : ''} onClick={() => setSel(a.id)}>{a.title} ({photos.filter((p) => p.album_id === a.id).length})</button>)}
        <NewAlbum albums={albums} busy={busy} run={run} must={must} onDone={(id) => setSel(id)} />
      </div>

      {album && <>
        <AlbumForm key={album.id} album={album} count={list.length} busy={busy} run={run} must={must} />
        <h2>Photos in this album</h2>
        <div className="bar">
          <input ref={fileRef} type="file" accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp,.gif" multiple style={{ maxWidth: 360 }} disabled={busy} />
          <button disabled={busy} onClick={() => fileRef.current?.files?.length && upload(fileRef.current.files)}>Upload</button>
          <span style={{ color: '#888', fontSize: 12 }}>Any image type your browser can open (JPEG, PNG, WebP, AVIF, GIF, BMP; HEIC converted in your browser). Resized in your browser (2400 px), saved as JPEG.</span>
        </div>
        <div className="grid">
          {list.map((p, i) => (
            <div className="card" key={p.id}>
              <img src={PUB + p.thumb_path} alt={p.title} loading="lazy" />
              <input defaultValue={p.title} disabled={busy} onBlur={(e) => saveTitle(p, e.target.value)} placeholder="Title" />
              <div style={{ fontSize: 11, color: '#888' }}>#{i + 1} · {p.width}×{p.height}</div>
              <div className="row">
                <button className="g" disabled={busy || i === 0} onClick={() => reorder(p.id, -1)}>←</button>
                <button className="g" disabled={busy || i === list.length - 1} onClick={() => reorder(p.id, 1)}>→</button>
                <button className="g" disabled={busy} onClick={() => fav(p)}>{p.featured_order !== null ? <span className="star">★</span> : '☆'}</button>
                <button className="d" disabled={busy} onClick={() => remove(p)}>✕</button>
              </div>
              <select disabled={busy} value="" onChange={(e) => moveTo(p, e.target.value)}>
                <option value="">Move to album…</option>
                {albums.filter((a) => a.id !== p.album_id).map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
              </select>
            </div>
          ))}
        </div>
      </>}
    </div>
  );
}

const loginCss = `
.lg{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;
  background:linear-gradient(rgba(8,8,8,.3),rgba(8,8,8,.55)),url(/admin-bg.jpg) 58% 0%/cover no-repeat fixed,#0b0b0b}
@media(min-width:1000px){.lg{align-items:flex-start;padding-top:47vh}}
.lg-card{width:100%;max-width:380px;background:rgba(12,12,12,.72);border:1px solid rgba(255,255,255,.12);border-radius:16px;
  padding:36px 32px 30px;box-shadow:0 20px 60px rgba(0,0,0,.5);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
.lg-mark{width:76px;height:76px;margin:0 auto 18px;display:grid;place-items:center;background:#000;border:1px solid #2a2a2a;border-radius:8px;font-family:Gloock,Georgia,serif;font-size:36px;line-height:1;letter-spacing:.02em;color:#00b4ff;user-select:none;box-shadow:0 6px 20px rgba(0,0,0,.5)}
.lg-name{text-align:center;font-family:Gloock,Georgia,serif;font-size:29px;font-weight:400;letter-spacing:.005em;margin:0}
.lg-sub{text-align:center;font-size:11px;letter-spacing:.28em;text-transform:uppercase;color:#7d7d7d;margin:6px 0 28px}
.lg-f{display:grid;gap:16px}
.lg-f label{font-size:12px;color:#9a9a9a;margin-bottom:6px;display:block}
.lg-f input{width:100%;box-sizing:border-box;background:#111;color:#f0f0f0;border:1px solid #2e2e2e;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;outline:none;transition:border-color .15s,box-shadow .15s}
.lg-f input:focus{border-color:#00b4ff;box-shadow:0 0 0 3px rgba(0,180,255,.18)}
.lg-pw{position:relative}.lg-pw input{padding-right:58px}
.lg-pw button{position:absolute;right:6px;top:50%;transform:translateY(-50%);background:none;border:0;color:#8a8a8a;font:inherit;font-size:12px;padding:6px 8px;cursor:pointer}
.lg-pw button:hover{color:#ddd}
.lg-go{margin-top:6px;width:100%;background:#00b4ff;color:#001018;border:0;border-radius:9px;padding:12px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;transition:filter .15s}
.lg-go:hover{filter:brightness(1.1)}.lg-go:disabled{opacity:.55;cursor:default}
.lg-err{font-size:13px;color:#ff8a80;background:rgba(192,57,43,.14);border:1px solid rgba(192,57,43,.4);border-radius:8px;padding:9px 11px}
.lg-foot{text-align:center;margin-top:22px;font-size:12px;color:#5f5f5f}
`;

function Login() {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [b, setB] = useState(false), [show, setShow] = useState(false);
  return (
    <div className="lg">
      <style>{loginCss}</style>
      <div className="lg-card">
        <div className="lg-mark" aria-hidden="true">AD</div>
        <h1 className="lg-name">Aashish Deshpande</h1>
        <div className="lg-sub">Portfolio admin</div>
        <form className="lg-f" onSubmit={async (e) => { e.preventDefault(); setB(true); setErr('');
          const { error } = await sb.auth.signInWithPassword({ email, password: pw });
          if (error) setErr(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message); setB(false); }}>
          <div><label htmlFor="em">Email</label>
            <input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus required /></div>
          <div><label htmlFor="pw">Password</label>
            <div className="lg-pw">
              <input id="pw" type={show ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
              <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
            </div></div>
          {err && <div className="lg-err" role="alert">{err}</div>}
          <button className="lg-go" disabled={b}>{b ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <div className="lg-foot">Authorised access only</div>
      </div>
    </div>
  );
}

type RunFn = (fn: () => Promise<void>, ok?: string) => Promise<void>;
type MustFn = <T>(r: { error: { message: string } | null; data?: T }) => T | undefined;

function AlbumForm({ album, count, busy, run, must }: { album: Album; count: number; busy: boolean; run: RunFn; must: MustFn }) {
  const [f, setF] = useState({ title: album.title, label: album.label ?? '', description: album.description, intro: album.intro ?? '', sort_order: album.sort_order });
  const [secs, setSecs] = useState<[string, number, number][]>(album.sections ?? []);
  const bad = secs.some(([n, a, b]) => !n || !(a >= 1) || !(b >= a) || b > count);
  const set = (k: string, v: string | number) => setF({ ...f, [k]: v });
  return (
    <details className="box">
      <summary style={{ cursor: 'pointer' }}>Album settings · <code>/{album.slug}.html</code></summary>
      <div className="f" style={{ marginTop: 10 }}>
        <div><label>Title</label><input value={f.title} onChange={(e) => set('title', e.target.value)} /></div>
        <div><label>Nav label (optional)</label><input value={f.label} onChange={(e) => set('label', e.target.value)} /></div>
        <div className="w"><label>Description</label><textarea value={f.description} onChange={(e) => set('description', e.target.value)} /></div>
        <div className="w"><label>Intro paragraph (optional)</label><textarea value={f.intro} onChange={(e) => set('intro', e.target.value)} /></div>
        <div><label>Order on site</label><input type="number" value={f.sort_order} onChange={(e) => set('sort_order', +e.target.value)} /></div>
        <div className="w"><label>Sections: name, first photo #, last photo # (1-based, current album has {count} photos)</label>
          {secs.map((s, i) => (
            <div className="row" key={i} style={{ marginBottom: 6 }}>
              <input value={s[0]} onChange={(e) => setSecs(secs.map((x, j) => (j === i ? [e.target.value, x[1], x[2]] : x)))} />
              <input type="number" value={s[1]} onChange={(e) => setSecs(secs.map((x, j) => (j === i ? [x[0], +e.target.value, x[2]] : x)))} />
              <input type="number" value={s[2]} onChange={(e) => setSecs(secs.map((x, j) => (j === i ? [x[0], x[1], +e.target.value] : x)))} />
              <button className="d" style={{ flex: '0 0 40px' }} onClick={() => setSecs(secs.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <button className="g" onClick={() => setSecs([...secs, ['', 1, count]])}>Add section</button>
          {album.key === 'monochrome' && <div style={{ color: '#aaa', fontSize: 12, marginTop: 6 }}>Monochrome: the first section&apos;s last number is how many photos use the monochrome layout.</div>}
          {bad && <div className="msg err" style={{ marginTop: 6 }}>Each section needs a name, first ≥ 1, last ≥ first and last ≤ {count}.</div>}
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <button disabled={busy || bad} onClick={() => run(async () => {
          must(await sb.from('albums').update({ title: f.title, label: f.label || null, description: f.description, intro: f.intro || null,
            sort_order: f.sort_order, sections: secs.length ? secs : null }).eq('id', album.id));
        })}>Save album</button>
      </div>
    </details>
  );
}

function NewAlbum({ albums, busy, run, must, onDone }: { albums: Album[]; busy: boolean; run: RunFn; must: MustFn; onDone: (id: string) => void }) {
  const [open, setOpen] = useState(false), [slug, setSlug] = useState(''), [title, setTitle] = useState('');
  if (!open) return <button className="g" onClick={() => setOpen(true)}>+ New album</button>;
  const ok = /^[a-z0-9-]+$/.test(slug) && !RESERVED.includes(slug) && !albums.some((a) => a.slug === slug || a.key === slug) && title.trim();
  return (
    <span className="bar" style={{ margin: 0 }}>
      <input placeholder="url-slug (a-z, 0-9, -)" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} style={{ width: 190 }} />
      <input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} style={{ width: 180 }} />
      <button disabled={busy || !ok} onClick={() => run(async () => {
        const r = await sb.from('albums').insert({ slug, key: slug, title: title.trim(), description: '', sort_order: Math.max(0, ...albums.map((a) => a.sort_order)) + 1 }).select('id').single();
        if (r.error) throw new Error(r.error.message);
        onDone(r.data.id); setOpen(false); setSlug(''); setTitle('');
      }, 'Album created')}>Create</button>
      <button className="g" onClick={() => setOpen(false)}>Cancel</button>
    </span>
  );
}
