create schema auth; create schema extensions;
create table auth.users(id uuid primary key, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
do $$ begin
 if not exists (select from pg_roles where rolname='authenticated') then create role authenticated; end if;
 if not exists (select from pg_roles where rolname='anon') then create role anon; end if;
end $$;
grant usage on schema public, auth, extensions to authenticated, anon;
alter default privileges in schema public grant all on tables to authenticated, anon;
create schema if not exists storage;
create table if not exists storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
