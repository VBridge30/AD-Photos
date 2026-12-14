# vbridge.in: move to Next.js + Supabase (plan, progress, and your to-do list)

Written 2026-12-14. This file has no secrets and no email addresses in it. Keep it that way if the repo is public.

---

## 1. Where things stand

| Item | State |
|---|---|
| Old static site (GitHub Pages, `www.vbridge.in`) | Untouched and still live |
| Node.js | Installed with Homebrew (v26) |
| Next.js app in `next/` | Written. Builds and runs in dev with local data. **Not tested in a browser yet.** |
| Supabase schema (`next/supabase/migrations/0001_init.sql`) | Written. **You still have to run it.** |
| Migration script (`next/scripts/migrate.mjs`) | Dry run passes (9 albums, 200 photos). Live upload not run yet. |
| Supabase project | Created. Admin user created. |
| `next/.env.local` | Project URL and publishable key filled in. **Secret key still empty.** |
| Admin page (`/admin`) | Not built yet |
| Vercel deploy and DNS switch | Not done yet |

---

## 2. What YOU need to do (in order)

### A. Finish the Supabase setup
1. **Run the schema.** Supabase dashboard, then **SQL Editor**, then **New query**. Paste all of `next/supabase/migrations/0001_init.sql` and click **Run**. It should say "Success". It is safe to run again.
2. **Turn on the email provider.** Go to **Authentication, then Sign In / Providers, then Email**. Switch **Enable email provider** ON (it was off) and set **Minimum password length** to 8 or more. Save.
3. **Turn off public sign-ups.** On the same Sign In / Providers page, in **User Signups**, switch **Allow new users to sign up** OFF and save. This is required for security: the admin check trusts the logged-in email.
4. **Make the admin user.** Authentication, then Users, then Add user, then Create new user, with **Auto confirm user** ticked. Use an email you can reach and a new, strong password stored in a password manager. (Already done once.)
5. **Add that user to the admin list.** In the SQL Editor, run the line below. The email must be the same as in step 4.
   ```sql
   insert into public.admins values ('YOUR-ADMIN-EMAIL');
   ```

### B. Finish the local keys file
6. Open `next/.env.local` in VS Code:
   ```
   open -a "Visual Studio Code" /Users/vipulchaudhari/AD_website/next/.env.local
   ```
7. It must contain these three lines (no quotes, no spaces):
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key, starts sb_publishable_>
   SUPABASE_SERVICE_ROLE_KEY=<secret key, starts sb_secret_>
   ```
   - Get the keys from **Project Settings, then API Keys**.
   - The secret key is private. Paste it only into this file. Never put it in chat, in code, or on GitHub.
   - Save with **Cmd+S**. The dot on the tab means it is not saved yet.
8. Tell Claude: **"keys are in"**.

### C. Decisions you will need to make
- **Free tier pausing.** A free Supabase project pauses after about 7 days with no activity, and a paused project takes every image offline. Choose one:
  - Supabase Pro ($25/month), or
  - a free keep-alive ping that Claude sets up, or
  - serve images from somewhere else.
- **Hosting.** GitHub Pages cannot run this app. You will move to Vercel (or Netlify). Vercel's free plan is non-commercial only. If you sell prints or take paid work through the site, plan for the paid plan.
- **Photos in `photos/Air_Show` (15 files) and `photos/UK_Drift` (39 files).** `UK_Drift` looks like HEIC/JPEG originals of photos already in the UK Drift album, so it is probably not needed. Plan to upload Air_Show through the admin page once it exists.

---

## 3. What CLAUDE does next (after "keys are in")

1. Check `.env.local` has all three values without printing the secret.
2. Run `node scripts/migrate.mjs` to upload 200 photos and thumbnails and fill the tables. Re-running is safe.
3. Switch the site to read from Supabase and check that a logged-out visitor can read but not write.
4. Build `/admin`: login, drag-and-drop upload (resized in the browser, uploaded straight to Supabase), reorder, edit titles, move photos between albums, delete, mark favourites, create and edit albums. Every save refreshes the site cache (`revalidateTag('site')`).
5. Test in a real browser: intro animation, 3D gallery wall, lightbox, feed, theme switch, music, hash redirects, console errors.
6. Deploy to Vercel with the three environment variables.
7. Switch DNS at GoDaddy after checking the new site matches the old one. Lower the DNS TTL a day before, and keep GitHub Pages ready as a rollback.
8. Add a backup export (database to `data.js`/JSON) so edits made in the admin are never only in the database.

---

## 4. How the new site works

- `next/` is a Next.js 16 app (App Router, Cache Components). The original static site stays in the repo root until the switch.
- The original `style.css`, `script.js` and page markup are reused. `scripts/sync-static.mjs` generates the copies under `next/public` and `next/content`. It removes the in-browser data reshaping and routes every image URL through `IMG.full()` and `IMG.thumb()`.
- `lib/site.ts` (`getSite()`) loads albums and photos from Supabase, or from `manifest.json` when no keys exist (dev only). It is cached for hours and tagged `site`.
- Pages: `/` and `/<slug>.html` (the same URLs as before), with per-album title, description, canonical and share image. `/index.html` redirects to `/`. A sitemap is generated.
- Photos live in a public Supabase Storage bucket `photos` (`full/` and `thumb/`). Public can read. Only the admin can write.
- Production builds fail on purpose if the Supabase keys are missing, so a broken site cannot be deployed by mistake.

### Database
- `albums`: slug, key, title, label, description, intro, grid class, lead photo, sections, share image, order.
- `photos`: album, title, width, height, storage paths, order, `featured_order`, `legacy_id`.
- `admins`: list of emails allowed to write. `is_admin()` checks it. Row-level security enforces it.
- `reorder_photos()`: reorders an album in one transaction.

---

## 5. Things found along the way

- **Favourites bug on the old site.** "The Clock at St Pancras" was silently dropped because the UK/Street reshaping moved it into UK Drift, so Favourite Frames showed 5 photos under a heading that says six. The migration matches favourites by title across all albums, so the new site shows 6. Say so if you want the old behaviour.
- `fd-c` ("7 chapters") in the feed header is hard-coded and stale (there are 9 chapters).
- 4 files in `photos/` have no thumbnail on purpose: `about.jpg`, `hero.jpg`, `uk-cover.jpg`, `unforced-cover.jpg`.
- UK Drift section ranges are fixed index numbers. If the admin adds or removes photos in that album, the section headings can drift. Make sections data-driven in the admin later.
- Supabase returns at most 1000 rows per request by default. Fine for 200 photos, but raise the limit or paginate if the library grows.
- `migrate.mjs` reads lines 1 to 24 of the old `script.js` by line number. It breaks if those lines are edited before the migration runs.

---

## 6. Review notes (from the advisor reviews, all applied or tracked)

Applied: browser-side resize and direct uploads (not through Next.js), admin check as `SECURITY DEFINER`, sign-ups off, idempotent SQL, no listing policy on the public bucket, `script.js` wrapped to run once, hero preload restored, file tracing for runtime regeneration, production build guard, 1000-row note.

Still open (needs a real browser or real keys): hydration behaviour, every animation and feature, the live migration, row-level-security tests (anon read OK, anon write refused, admin write OK), Vercel build and cache refresh.

---

## 7. Conversation summary

1. **Stack question.** The site was a static site: hand-written HTML/CSS/vanilla JS, `data.js` for photo data, `build.py` to generate one page per album, hosted on GitHub Pages at `www.vbridge.in`.
2. **Going dynamic.** Options were a headless CMS (Sanity), Supabase, or a full rewrite. For the admin: Sanity Studio (least work) or a custom admin on Supabase.
3. **React question.** Converting to React is possible but costly (725 lines of animation code). Plain React has no server-side rendering for share cards, so Next.js (or Astro) is the right choice. You chose **Next.js + Supabase**.
4. **Advisor review (Fable) of the plan.** Key findings: free-tier pausing, thumbnails and egress limits, uploads must go direct to Supabase, admin security details, URL and SEO continuity, migration correctness, and a simpler route (reuse the existing frontend instead of rewriting it). The simpler route was adopted.
5. **Build, phase 1.** Installed Node. Scaffolded Next.js in `next/`. Wrote the schema, migration script, sync script, data layer, layout, pages, sitemap and redirect. Found the favourites bug. Build and dev server pass; no browser test (Chrome extension was not connected).
6. **Final advisor review.** Fixes applied (see section 6).
7. **Supabase setup, with your screenshots.** The Email provider was off and had to be turned on. Sign-ups must be turned off in User Signups. Your admin user was created. The admin email goes into the `admins` table. Use a new unique password. You sent your project reference, and Claude created `.env.local` with the project URL. You pasted the publishable key into it. The secret key and saving the file are the remaining steps.
8. **Using VS Code.** You do not need VS Code for commands. Claude works through the terminal. VS Code is only for pasting the secret key into `.env.local`.

---

## 8. Quick reference

```bash
# one-time: Node is installed. Run commands from the next/ folder.
cd /Users/vipulchaudhari/AD_website/next

node scripts/migrate.mjs --dry-run   # check files and data, no keys needed
node scripts/migrate.mjs             # upload photos + fill database (needs .env.local)
node scripts/sync-static.mjs         # regenerate next/public + next/content from the old site files
npm run dev                          # local site at http://localhost:3000
npm run build                        # production build (needs the Supabase env vars)
```

Never commit `.env.local`. It is already ignored by git.
