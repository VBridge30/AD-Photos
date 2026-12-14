-- Schema for the vbridge.in portfolio. Run in the Supabase SQL editor (or `supabase db push`).

create table if not exists public.admins (
  email text primary key
);
alter table public.admins enable row level security;
-- no policies on admins: only the service role and the SECURITY DEFINER function below can read it.

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,            -- page URL: /<slug>.html (kept identical to the old site)
  key text unique not null,             -- key used by script.js (monochrome, sky, uk, ...)
  title text not null,
  description text not null default '',
  og_image_path text,                   -- e.g. og/ukdrift.jpg, null = site default
  label text,                           -- short nav label, null = use title
  intro text,                           -- optional intro paragraph (UK Drift)
  grid_class text,                      -- optional layout class, e.g. c2
  lead jsonb,                           -- optional lead photo {id,title,w,h} (UK Drift cover)
  sections jsonb,                       -- optional [[name, firstIndex, lastIndex], ...] 1-based, in final photo order
  sort_order int not null default 0
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,                -- e.g. monochrome-01; null for new uploads
  album_id uuid not null references public.albums(id) on delete cascade,
  title text not null default '',
  width int not null,
  height int not null,
  full_path text not null,              -- path in the `photos` bucket, e.g. full/monochrome-01.jpg
  thumb_path text not null,             -- e.g. thumb/monochrome-01.jpg
  sort_order int not null default 0,
  featured_order int                    -- null = not featured
);
create index if not exists photos_album_order on public.photos (album_id, sort_order);

alter table public.albums enable row level security;
alter table public.photos enable row level security;

drop policy if exists "albums public read" on public.albums;
create policy "albums public read" on public.albums for select using (true);
drop policy if exists "albums admin write" on public.albums;
create policy "albums admin write" on public.albums for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "photos public read" on public.photos;
create policy "photos public read" on public.photos for select using (true);
drop policy if exists "photos admin write" on public.photos;
create policy "photos admin write" on public.photos for all using (public.is_admin()) with check (public.is_admin());

-- Storage: public bucket, only admins may write.
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;
-- (no select policy on storage.objects: a public bucket serves files by URL without one, and omitting it stops anonymous listing)
drop policy if exists "photos bucket admin insert" on storage.objects;
create policy "photos bucket admin insert" on storage.objects for insert with check (bucket_id = 'photos' and public.is_admin());
drop policy if exists "photos bucket admin update" on storage.objects;
create policy "photos bucket admin update" on storage.objects for update using (bucket_id = 'photos' and public.is_admin());
drop policy if exists "photos bucket admin delete" on storage.objects;
create policy "photos bucket admin delete" on storage.objects for delete using (bucket_id = 'photos' and public.is_admin());

-- Reorder in one transaction: pass photo ids in the desired order.
create or replace function public.reorder_photos(p_album uuid, p_ids uuid[]) returns void
language plpgsql security invoker as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.photos p set sort_order = o.ord
  from unnest(p_ids) with ordinality as o(id, ord)
  where p.id = o.id and p.album_id = p_album;
end $$;

-- SETUP CHECKLIST (required: is_admin() trusts the JWT email, so sign-ups MUST be off):
--  1. Auth > Providers > Email: disable "Allow new users to sign up". Then invite the admin from Auth > Users.
--  2. add the admin:  insert into public.admins values ('owner@example.com');

-- API role privileges (new Supabase projects do not grant these by default).
-- Row-level security still decides who can read or write what.
grant usage on schema public to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to service_role;

-- Storage remove() needs to see the object rows, so admins get SELECT (anonymous users still cannot list the bucket).
drop policy if exists "photos bucket admin select" on storage.objects;
create policy "photos bucket admin select" on storage.objects for select using (bucket_id = 'photos' and public.is_admin());
