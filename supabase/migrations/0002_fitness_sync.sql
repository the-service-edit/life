-- LIFE / 2027 — Fitness (STRONG) sync
-- Two owner-only tables. Additive: nothing existing is read, altered or dropped. Safe to run more than once.
--   life_fitness_db      one row per user: the STRONG database file (gzipped, base64) and a version counter
--   life_fitness_photos  one row per progress photo (base64), fetched on demand by your other devices

create table if not exists public.life_fitness_db (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  version    bigint not null default 1 check (version > 0),
  data       text not null,
  enc        text not null default 'gz' check (enc in ('gz', 'raw')),
  bytes      integer,
  device     text,
  updated_at timestamptz not null default now()
);
create table if not exists public.life_fitness_photos (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key        text not null,
  mime       text,
  data       text not null,
  bytes      integer,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.life_fitness_db enable row level security;
alter table public.life_fitness_photos enable row level security;

do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'life_fitness_db' and policyname = 'life_fitness_db_owner') then
    create policy life_fitness_db_owner on public.life_fitness_db for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'life_fitness_photos' and policyname = 'life_fitness_photos_owner') then
    create policy life_fitness_photos_owner on public.life_fitness_photos for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
end $p$;

revoke all on table public.life_fitness_db from anon;
revoke all on table public.life_fitness_photos from anon;
grant select, insert, update, delete on table public.life_fitness_db to authenticated;
grant select, insert, update, delete on table public.life_fitness_photos to authenticated;
