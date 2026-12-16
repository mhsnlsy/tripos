-- 1) A cover image must belong to the same user as the collection/trip.
--    0001 used a plain FK on id, and FK checks bypass RLS.
alter table public.media_assets
  add constraint media_assets_id_user_key unique (id, user_id);

update public.collections c set cover_media_id = null
  where cover_media_id is not null
    and not exists (select 1 from public.media_assets m where m.id = c.cover_media_id and m.user_id = c.user_id);
update public.trips t set cover_media_id = null
  where cover_media_id is not null
    and not exists (select 1 from public.media_assets m where m.id = t.cover_media_id and m.user_id = t.user_id);

alter table public.collections
  drop constraint collections_cover_media_fk,
  add constraint collections_cover_media_fk foreign key (cover_media_id, user_id)
    references public.media_assets (id, user_id) on delete set null (cover_media_id);
alter table public.trips
  drop constraint trips_cover_media_fk,
  add constraint trips_cover_media_fk foreign key (cover_media_id, user_id)
    references public.media_assets (id, user_id) on delete set null (cover_media_id);

-- 2) timezone('utc', now()) returns a timestamp WITHOUT time zone; assigning it to a
--    timestamptz shifts it by the session offset. now() is already an absolute instant.
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare r record;
begin
  for r in
    select table_name, column_name from information_schema.columns
    where table_schema = 'public'
      and table_name in ('profiles','sources','analysis_jobs','places','analysis_candidates',
        'collections','collection_places','trips','trip_days','trip_places','media_assets','subscriptions')
      and column_name in ('created_at','updated_at','requested_at')
  loop
    execute format('alter table public.%I alter column %I set default now()', r.table_name, r.column_name);
  end loop;
end $$;
