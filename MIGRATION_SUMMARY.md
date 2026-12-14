# From static site to dynamic site: what we did

Written 2026-12-14. No secrets or email addresses are in this file, so it is safe in a public repo.

**Result:** `www.vbridge.in` now runs on Next.js (hosted on Vercel), with photos and album data in Supabase. You manage content at `/admin` instead of editing code.

---

## 1. Starting point

- Hand-written HTML, CSS and vanilla JavaScript.
- Photo data in `data.js`. `build.py` generated one HTML page per album.
- Hosted free on GitHub Pages at `www.vbridge.in` (domain bought at GoDaddy).
- Every change needed a code edit and a git push.

## 2. Decisions

| Question | Choice | Why |
|---|---|---|
| How to make it editable | Custom admin on Supabase | Full control, no monthly CMS fee. Sanity was the lower-effort option. |
| Rewrite in React? | No. Next.js, reusing the old CSS, JS and markup | A rewrite means redoing 725 lines of animation code. Plain React cannot render per-album share cards on the server. |
| Where to store photos | Supabase Storage (public bucket) | Browser uploads go straight to it, not through the website server. |
| Hosting | Vercel | GitHub Pages cannot run a Next.js server. |

An advisor review of the plan pointed out the main risks: free-tier pausing, uploading directly to Supabase, admin security, keeping the same URLs, and the simpler route of reusing the frontend. All were applied.

## 3. Steps followed

1. **Installed Node.js** (Homebrew) and created the Next.js 16 app in `next/`. The old site stayed untouched in the repo root.
2. **Wrote the database schema** (`next/supabase/migrations/0001_init.sql`):
   - tables `albums`, `photos`, `admins`;
   - row-level security: everyone can read, only admins can write;
   - an `is_admin()` check, a `reorder_photos()` function, and a public `photos` bucket.
3. **Wrote the migration script** (`next/scripts/migrate.mjs`). It read the old data and uploaded 200 photos and thumbnails to Supabase and filled the tables. A dry run was checked first.
4. **Reused the old frontend.** `scripts/sync-static.mjs` copies the original `style.css`, `script.js` and page markup into `next/public` and `next/content`, and routes every image through Supabase URLs.
5. **Built the data layer** (`lib/site.ts`): loads albums and photos from Supabase, caches them for hours under the tag `site`, and falls back to local data in development only.
6. **Kept the same URLs.** `/` and `/<album>.html` work as before, with per-album titles, descriptions, canonical links and share images. A sitemap is generated.
7. **Supabase setup, done in the dashboard:**
   - created the project;
   - turned the email provider on;
   - turned public sign-ups **off** (required, because the admin check trusts the logged-in email);
   - created the admin user and added the email to the `admins` table;
   - ran the schema, then ran extra `GRANT` statements. New Supabase projects do not give the API roles table access by default, and without the grants every query failed with "permission denied". The grants are now in the schema file.
8. **Ran the live migration:** 9 albums, 200 photos. Checked that a logged-out visitor can read but cannot write, delete or upload.
9. **Fixed a React error** (raw `<script>` tags inside a component) by switching to `next/script`.
10. **Built `/admin`.** Login, album tabs, upload, reorder, edit titles, move photos between albums, delete, favourites, album settings (including section ranges), new album. Details:
    - it uses the browser Supabase client with the public key, and row-level security decides what is allowed, so no secret key is in the app;
    - photos are resized in the browser (2400 px full, 600 px thumbnail) and uploaded directly;
    - a server action checks the caller is an admin, then refreshes the site cache (`updateTag('site')`);
    - the admin sits in its own route group, so the site's CSS and scripts do not load there.
11. **Advisor review of the admin,** then fixes:
    - uploads into albums with sections were saved but never shown, so section ranges now adjust automatically on upload, delete and move;
    - a stale double-click guard and a page that could get stuck after a failed upload;
    - storage deletes needed an admin `SELECT` policy.
12. **Upload formats.** All image types accepted. HEIC files from an iPhone are converted in the browser (Chrome cannot read them natively). Transparent areas become white, not black.
13. **Pushed to GitHub,** and imported the repo into Vercel with two environment variables: the Supabase project URL and the publishable key. The secret key is not used by the site.
14. **Switched the domain:**
    - `www` CNAME at GoDaddy now points to Vercel;
    - the four GitHub Pages `A` records were replaced by one `A` record, `216.198.79.1`;
    - `vbridge.in` redirects to `www.vbridge.in`.
15. **Added safety nets** (GitHub Actions):
    - a daily keep-alive query so the free Supabase project does not pause;
    - a weekly backup of albums and photo records to `backups/site-backup.json`.

## 4. How it works now

```
Visitor → www.vbridge.in (Vercel, Next.js)
              │  reads albums and photos (cached for hours, tag "site")
              ▼
          Supabase database  +  Storage bucket "photos" (public images)
              ▲
Admin (/admin, signed in) writes directly to Supabase; a server action then expires the cache.
```

## 5. Your routine

- **Edit content:** go to `/admin`, sign in, make changes. The public site updates right after a save.
- **Change design or code:** edit the repo and push to `main`. Vercel redeploys automatically.
- **Roll back:** in the Vercel dashboard, redeploy an earlier deployment.
- **Backups:** weekly JSON in `backups/`. Images live in Supabase Storage.

## 6. Limits to know about

- **Vercel Hobby plan is non-commercial.** Move to a paid plan if the site sells prints or takes paid work.
- **Supabase free tier** pauses after about 7 days without activity. The daily keep-alive prevents this. Scheduled GitHub Actions pause after 60 days without repo activity.
- **Favourites are matched by title.** Two photos with the same title in one album can star the wrong one.
- **Section ranges** (UK Drift, Monochrome) are fixed index numbers. The admin adjusts the last range on upload, delete and move, but check them after large changes.
- **Row cap:** the database API returns at most 1000 rows per request. Fine for about 200 photos.
- **Not yet done:** drag-and-drop reordering, reordering favourites, and `music.mp3` returns 404 (the music toggle has no file to play). GitHub Pages can now be switched off in the repo settings.
- **Security habits:** keep sign-ups off, use a long unique admin password, enable two-factor on Vercel, GitHub and Supabase, and never put the Supabase secret key in code, chat or GitHub.

## 7. Files worth knowing

| Path | Purpose |
|---|---|
| `next/app/(site)/` | Public pages |
| `next/app/(admin)/admin/` | Admin page and its server action |
| `next/lib/site.ts` | Loads and caches site data |
| `next/lib/resize.ts` | Browser-side image resize and HEIC conversion |
| `next/supabase/migrations/0001_init.sql` | Database schema, security rules and grants |
| `next/scripts/migrate.mjs` | One-time import from the old site |
| `next/scripts/sync-static.mjs` | Regenerates `next/public` and `next/content` from the old site files |
| `.github/workflows/` | Keep-alive and backup jobs |
| `backups/site-backup.json` | Latest content backup |
| `NEXTJS_SUPABASE_PLAN.md` | The original plan and decision log |
