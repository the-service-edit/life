// Emits a compact, equivalent form of the migration (loops for per-table boilerplate) and proves equivalence
// by building both in separate in-process Postgres instances and diffing the catalogs.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, writeFileSync } from 'node:fs';
const full = readFileSync('supabase/migrations/0001_life_2027.sql', 'utf8');
const min = (s) => s.split('\n').filter((l) => !l.trim().startsWith('--')).map((l) => l.replace(/\s--\s.*$/, '')).join('\n').replace(/\s+/g, ' ').trim();
const touch = min(full.slice(full.indexOf('create or replace function public.life_touch'), full.indexOf('end $$;') + 7));
const pull = min(full.slice(full.indexOf('create or replace function public.life_pull')));
const tables = [...full.matchAll(/create table if not exists public\.(life_\w+) \(\n([\s\S]*?)\n\);/g)].map((m) => [m[1], m[2]]);
const BASE_A = 'id uuid primary key, user_id uuid not null default auth.uid() references auth.users(id) on delete cascade', BASE_B = "extra jsonb not null default '{}'::jsonb, demo boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz, synced_at timestamptz not null default now()";
const spec = tables.filter(([t]) => t !== 'life_settings').map(([t, body]) => { const b = min(body); const a = b.indexOf('on delete cascade,') + 18, z = b.indexOf(', extra jsonb'); const cols = b.slice(a, z).trim(); const tail = b.slice(b.indexOf('synced_at timestamptz not null default now()') + 44).trim().replace(/^,\s*/, ''); return [t, cols, tail]; });
const idx = [...full.matchAll(/^create index if not exists (life_\w+) on public\.(life_\w+) \(([^)]+)\);$/gm)].filter((m) => !m[1].endsWith('_sync_idx')).map((m) => `${m[1]}:${m[2]}:${m[3]}`);
const q = (s) => "'" + s.replace(/'/g, "''") + "'";
const sql = `${touch}
create table if not exists public.life_settings (user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), synced_at timestamptz not null default now());
do $life$ declare r text[]; t text; x text; begin
foreach r slice 1 in array array[
${spec.map(([t, c, k]) => `[${q(t)},${q(c)},${q(k)}]`).join(',\n')}
] loop execute format('create table if not exists public.%I (${BASE_A.replace(/'/g, "''")}, %s, ${BASE_B.replace(/'/g, "''")}%s)', r[1], r[2], case when r[3] = '' then '' else ', ' || r[3] end);
execute format('create index if not exists %I on public.%I (user_id, synced_at)', r[1] || '_sync_idx', r[1]); end loop;
foreach x in array array[${idx.map(q).join(',')}] loop execute format('create index if not exists %I on public.%I (%s)', split_part(x, ':', 1), split_part(x, ':', 2), split_part(x, ':', 3)); end loop;
foreach t in array array['life_settings',${spec.map(([t]) => q(t)).join(',')}] loop
execute format('alter table public.%I enable row level security', t);
execute format('drop policy if exists %I on public.%I', t || '_owner', t);
execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_owner', t);
execute format('drop trigger if exists %I on public.%I', t || '_touch', t);
execute format('create trigger %I before insert or update on public.%I for each row execute function public.life_touch()', t || '_touch', t);
execute format('revoke all on table public.%I from anon', t);
execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
end loop; end $life$;
${pull}`;
writeFileSync('node_modules/.cache/apply.sql', sql);
const STUB = `create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$; create role anon nologin; create role authenticated nologin;`;
const CAT = `select string_agg(l, E'\\n' order by l) s from (
 select 'col ' || table_name || '.' || column_name || ' ' || ordinal_position || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') || ' ' || coalesce(numeric_precision::text, '') l from information_schema.columns where table_schema = 'public'
 union all select 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace = 'public'::regnamespace
 union all select 'idx ' || indexdef from pg_indexes where schemaname = 'public'
 union all select 'pol ' || tablename || ' ' || policyname || ' ' || cmd || ' ' || roles::text || ' ' || qual || ' ' || with_check from pg_policies where schemaname = 'public'
 union all select 'trg ' || tgrelid::regclass || ' ' || tgname || ' ' || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
 union all select 'rls ' || relname || ' ' || relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
 union all select 'grt ' || table_name || ' ' || grantee || ' ' || privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated')
 union all select 'fn ' || proname || ' ' || regexp_replace(prosrc, '\\s+', ' ', 'g') || ' ' || prosecdef || ' ' || coalesce(proconfig::text, '') || ' ' || coalesce(proacl::text, '') from pg_proc where pronamespace = 'public'::regnamespace) x`;
const cat = async (s) => { const db = new PGlite(); await db.exec(STUB); try { await db.exec(s); await db.exec(s); } catch (e) { console.log('SQL ERROR:', e.message, '| at', e.position, '|', e.where?.slice(0, 300)); process.exit(1); } return (await db.query(CAT)).rows[0].s; };
const [a, b] = [await cat(full), await cat(sql)];
const la = a.split('\n'), lb = new Set(b.split('\n')), diff = la.filter((l) => !lb.has(l)).concat(b.split('\n').filter((l) => !new Set(la).has(l)));
console.log(`full ${full.length} bytes, compact ${sql.length} bytes, catalog lines ${la.length}, differences ${diff.length}`); diff.slice(0, 6).forEach((d) => console.log('  ' + d.slice(0, 200)));
