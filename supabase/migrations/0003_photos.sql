-- LIFE / 2027 — dated photos (one per day per kind; first use: the alcohol-free tracker's daily photo)
-- One owner-only table. Additive: nothing existing is read, altered or dropped. Safe to run more than once.
-- Needs 0001 (uses its life_touch() trigger function: newest edit wins, server stamps synced_at).

create table if not exists public.life_photos (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null,
  date       date not null,
  mime       text,
  w          integer,
  h          integer,
  bytes      integer,
  thumb      text,            -- small JPEG as a data URL, sent to every device
  data       text,            -- full JPEG, base64; fetched only when a photo is opened
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  synced_at  timestamptz not null default now(),
  primary key (user_id, kind, date)
);
create index if not exists life_photos_sync_idx on public.life_photos (user_id, synced_at);
alter table public.life_photos enable row level security;

do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'life_photos' and policyname = 'life_photos_owner') then
    create policy life_photos_owner on public.life_photos for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'life_photos_touch' and tgrelid = 'public.life_photos'::regclass) then
    create trigger life_photos_touch before insert or update on public.life_photos for each row execute function public.life_touch();
  end if;
end $p$;

revoke all on table public.life_photos from anon;
grant select, insert, update, delete on table public.life_photos to authenticated;
