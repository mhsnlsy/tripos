-- MVP: analysis results, place decisions, collections, trips, account deletion.
-- The API talks to the database as the signed-in user, through these functions.
-- SECURITY INVOKER functions are limited by RLS; SECURITY DEFINER ones check auth.uid() themselves.

-- Places resolved on behalf of a user stay private to that user. Rows with created_by null are
-- reserved for canonical places written by a trusted backend later.
alter table public.places add column created_by uuid references auth.users(id) on delete cascade;
alter table public.places drop constraint places_provider_identity;
alter table public.places add constraint places_provider_identity
  unique nulls not distinct (created_by, provider, provider_place_id);
drop policy places_read_all on public.places;
create policy places_read_visible on public.places for select
  using (created_by is null or created_by = auth.uid());
revoke select on public.places from anon;

create function public.place_json(p public.places) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'category', p.category, 'address', p.formatted_address,
    'city', p.locality, 'country', p.country,
    'latitude', extensions.st_y(p.location::extensions.geometry),
    'longitude', extensions.st_x(p.location::extensions.geometry))
$$;

-- Internal: upsert a place owned by the caller. Not callable through the Data API.
create function public.upsert_own_place(p_place jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
  lat double precision := (p_place->>'latitude')::double precision;
  lon double precision := (p_place->>'longitude')::double precision;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if char_length(coalesce(p_place->>'name', '')) not between 1 and 200
     or char_length(coalesce(p_place->>'provider', '')) not between 1 and 40
     or char_length(coalesce(p_place->>'providerPlaceId', '')) not between 1 and 200
     or (lat is not null and lat not between -90 and 90)
     or (lon is not null and lon not between -180 and 180) then
    raise exception 'invalid place' using errcode = '22023';
  end if;
  insert into public.places (created_by, provider, provider_place_id, name, category, formatted_address, locality, country, location)
  values (uid, p_place->>'provider', p_place->>'providerPlaceId', p_place->>'name',
    left(coalesce(p_place->>'category', 'other'), 40), left(p_place->>'address', 500),
    left(p_place->>'city', 200), left(p_place->>'country', 200),
    case when lat is null or lon is null then null
         else extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326)::extensions.geography end)
  on conflict (created_by, provider, provider_place_id) do update set updated_at = now()
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.upsert_own_place(jsonb) from public, anon, authenticated;

create function public.start_analysis(p_job uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  j public.analysis_jobs;
  s public.sources;
  used integer;
begin
  select * into j from public.analysis_jobs where id = p_job and user_id = uid for update;
  if not found then return jsonb_build_object('kind', 'not_found'); end if;
  if j.status in ('completed', 'partial') then return jsonb_build_object('kind', 'done'); end if;
  if j.status in ('resolving', 'extracting', 'matching') and j.started_at > now() - interval '90 seconds' then
    return jsonb_build_object('kind', 'running');
  end if;
  -- Daily ceiling on AI-backed runs per user, retries included.
  select coalesce(sum(attempts), 0) into used from public.analysis_jobs
    where user_id = uid and started_at > now() - interval '24 hours';
  if used >= 60 or j.attempts >= 8 then return jsonb_build_object('kind', 'rate_limited'); end if;
  update public.analysis_jobs set status = 'resolving', attempts = attempts + 1, started_at = now(),
    completed_at = null, error_code = null where id = p_job;
  select * into s from public.sources where id = j.source_id;
  return jsonb_build_object('kind', 'run', 'url', s.source_url, 'text', s.shared_text, 'platform', s.platform);
end $$;

create function public.complete_analysis(p_job uuid, p_status public.analysis_status, p_error text, p_source jsonb, p_candidates jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_source uuid;
begin
  select source_id into v_source from public.analysis_jobs
    where id = p_job and user_id = uid and status = 'resolving' for update;
  if not found then raise exception 'job not running' using errcode = '22023'; end if;
  if p_status not in ('completed', 'partial', 'needs_input', 'failed')
     or jsonb_array_length(coalesce(p_candidates, '[]')) > 30
     or octet_length(coalesce(p_candidates, '[]')::text) > 400000
     or octet_length(coalesce(p_source, '{}')::text) > 20000 then
    raise exception 'invalid result' using errcode = '22023';
  end if;
  delete from public.analysis_candidates where job_id = p_job and status in ('pending', 'needs_review');
  insert into public.analysis_candidates (job_id, user_id, name, category, city, country, confidence_level, evidence, candidate_metadata)
  select p_job, uid, left(c->>'name', 200), left(coalesce(c->>'category', 'other'), 40), c->>'city', c->>'country',
    (c->>'confidenceLevel')::public.confidence_level, coalesce(c->'evidence', '[]'), jsonb_build_object('matches', coalesce(c->'matches', '[]'))
  from jsonb_array_elements(coalesce(p_candidates, '[]')) c
  where not exists (select 1 from public.analysis_candidates x where x.job_id = p_job and lower(x.name) = lower(c->>'name'));
  update public.sources set metadata = coalesce(p_source, '{}') where id = v_source;
  update public.analysis_jobs set status = p_status, error_code = p_error, completed_at = now() where id = p_job;
end $$;

create function public.get_analysis(p_job uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', j.id, 'status', j.status, 'errorCode', j.error_code, 'requestedAt', j.requested_at,
    'source', jsonb_build_object('url', s.source_url, 'text', s.shared_text, 'platform', s.platform,
      'title', s.metadata->>'title', 'author', s.metadata->>'author', 'image', s.metadata->>'image'),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'category', c.category, 'city', c.city, 'country', c.country,
        'confidenceLevel', c.confidence_level, 'status', c.status, 'evidence', c.evidence,
        'matches', coalesce(c.candidate_metadata->'matches', '[]'),
        'place', (select public.place_json(p) from public.places p where p.id = c.matched_place_id)
      ) order by c.created_at, c.name)
      from public.analysis_candidates c where c.job_id = j.id), '[]'))
  from public.analysis_jobs j join public.sources s on s.id = j.source_id
  where j.id = p_job and j.user_id = auth.uid()
$$;

create function public.collection_add(p_place uuid, p_collection uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_col uuid := p_collection;
begin
  if v_col is null then
    select id into v_col from public.collections where user_id = uid and is_favorite order by created_at limit 1;
    if v_col is null then
      insert into public.collections (user_id, title, is_favorite) values (uid, 'Saved', true) returning id into v_col;
    end if;
  elsif not exists (select 1 from public.collections where id = v_col and user_id = uid) then
    raise exception 'collection not found' using errcode = 'P0002';
  end if;
  insert into public.collection_places (collection_id, place_id, sort_order)
    values (v_col, p_place, coalesce((select max(sort_order) + 1 from public.collection_places where collection_id = v_col), 0))
    on conflict (collection_id, place_id) do nothing;
  update public.collections set updated_at = now() where id = v_col;
  return v_col;
end $$;
revoke execute on function public.collection_add(uuid, uuid) from public, anon, authenticated;

create function public.save_place(p_place jsonb, p_collection uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_place uuid;
begin
  v_place := public.upsert_own_place(p_place);
  return jsonb_build_object('placeId', v_place, 'collectionId', public.collection_add(v_place, p_collection));
end $$;

create function public.decide_candidate(p_candidate uuid, p_decision text, p_place jsonb, p_collection uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_res jsonb := '{}';
begin
  perform 1 from public.analysis_candidates where id = p_candidate and user_id = uid for update;
  if not found then raise exception 'candidate not found' using errcode = 'P0002'; end if;
  if p_decision = 'save' then
    v_res := public.save_place(p_place, p_collection);
    update public.analysis_candidates set status = 'confirmed', matched_place_id = (v_res->>'placeId')::uuid where id = p_candidate;
  elsif p_decision = 'reject' then
    update public.analysis_candidates set status = 'rejected' where id = p_candidate;
  elsif p_decision = 'restore' then
    update public.analysis_candidates set status = 'pending' where id = p_candidate;
  else
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  return v_res;
end $$;

create function public.get_home() returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'analyses', coalesce((select jsonb_agg(x) from (
      select j.id, j.status, j.requested_at as "requestedAt", s.source_url as url, s.platform,
        coalesce(s.metadata->>'title', left(s.shared_text, 120)) as title, s.metadata->>'image' as image,
        (select count(*) from public.analysis_candidates c where c.job_id = j.id and c.status <> 'rejected') as "placeCount"
      from public.analysis_jobs j join public.sources s on s.id = j.source_id
      where j.user_id = auth.uid() order by j.requested_at desc limit 12) x), '[]'),
    'placeCount', (select count(distinct cp.place_id) from public.collection_places cp
      join public.collections c on c.id = cp.collection_id where c.user_id = auth.uid()))
$$;

create function public.list_collections() returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'title', c.title, 'description', c.description, 'updatedAt', c.updated_at,
    'placeCount', (select count(*) from public.collection_places cp where cp.collection_id = c.id)
  ) order by c.updated_at desc), '[]')
  from public.collections c where c.user_id = auth.uid()
$$;

create function public.get_collection(p_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', c.id, 'title', c.title, 'description', c.description,
    'places', coalesce((
      select jsonb_agg(public.place_json(p) || jsonb_build_object('note', cp.note) order by cp.sort_order, cp.created_at)
      from public.collection_places cp join public.places p on p.id = cp.place_id
      where cp.collection_id = c.id), '[]'))
  from public.collections c where c.id = p_id and c.user_id = auth.uid()
$$;

create function public.saved_places() returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(public.place_json(p) order by p.name), '[]')
  from public.places p
  where exists (select 1 from public.collection_places cp join public.collections c on c.id = cp.collection_id
                where cp.place_id = p.id and c.user_id = auth.uid())
$$;

create function public.save_collection(p_id uuid, p_title text, p_description text) returns uuid
language plpgsql set search_path = ''
as $$
declare v_id uuid;
begin
  if p_id is null then
    insert into public.collections (user_id, title, description) values (auth.uid(), p_title, p_description) returning id into v_id;
  else
    update public.collections set title = p_title, description = p_description where id = p_id and user_id = auth.uid() returning id into v_id;
    if v_id is null then raise exception 'collection not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create function public.delete_collection(p_id uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.collections where id = p_id and user_id = auth.uid();
  if not found then raise exception 'collection not found' using errcode = 'P0002'; end if;
end $$;

-- p_note null + p_remove false clears the note.
create function public.edit_collection_place(p_collection uuid, p_place uuid, p_note text, p_remove boolean) returns void
language plpgsql set search_path = ''
as $$
begin
  if p_remove then
    delete from public.collection_places where collection_id = p_collection and place_id = p_place;
  else
    update public.collection_places set note = p_note where collection_id = p_collection and place_id = p_place;
  end if;
  if not found then raise exception 'place not in collection' using errcode = 'P0002'; end if;
end $$;

create function public.list_trips() returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'title', t.title, 'destination', t.destination_city, 'startsOn', t.starts_on, 'endsOn', t.ends_on,
    'placeCount', (select count(*) from public.trip_places tp join public.trip_days d on d.id = tp.trip_day_id where d.trip_id = t.id)
  ) order by t.starts_on asc nulls last, t.created_at desc), '[]')
  from public.trips t where t.user_id = auth.uid()
$$;

create function public.get_trip(p_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'destination', t.destination_city,
    'startsOn', t.starts_on, 'endsOn', t.ends_on, 'notes', t.notes,
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'number', d.day_number,
        'date', case when t.starts_on is null then null else t.starts_on + (d.day_number - 1) end,
        'places', coalesce((
          select jsonb_agg(public.place_json(p) || jsonb_build_object('itemId', tp.id, 'note', tp.note) order by tp.sort_order, tp.created_at)
          from public.trip_places tp join public.places p on p.id = tp.place_id where tp.trip_day_id = d.id), '[]')
      ) order by d.day_number)
      from public.trip_days d where d.trip_id = t.id), '[]'))
  from public.trips t where t.id = p_id and t.user_id = auth.uid()
$$;

-- Creates or updates a trip. A date range guarantees at least one day row per date;
-- shortening the range never deletes days, so planned places are not lost.
create function public.save_trip(p_id uuid, p_title text, p_destination text, p_starts date, p_ends date, p_notes text) returns uuid
language plpgsql set search_path = ''
as $$
declare v_id uuid; n integer;
begin
  n := case when p_starts is not null and p_ends is not null then p_ends - p_starts + 1 else 1 end;
  if n > 120 then raise exception 'trip too long' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.trips (user_id, title, destination_city, starts_on, ends_on, notes)
      values (auth.uid(), p_title, p_destination, p_starts, p_ends, p_notes) returning id into v_id;
  else
    update public.trips set title = p_title, destination_city = p_destination, starts_on = p_starts, ends_on = p_ends, notes = p_notes
      where id = p_id and user_id = auth.uid() returning id into v_id;
    if v_id is null then raise exception 'trip not found' using errcode = 'P0002'; end if;
  end if;
  insert into public.trip_days (trip_id, day_number)
    select v_id, g from generate_series(1, greatest(n, 1)) g
    on conflict (trip_id, day_number) do nothing;
  return v_id;
end $$;

create function public.delete_trip(p_id uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.trips where id = p_id and user_id = auth.uid();
  if not found then raise exception 'trip not found' using errcode = 'P0002'; end if;
end $$;

create function public.add_trip_day(p_trip uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.trips where id = p_trip and user_id = auth.uid();
  if not found then raise exception 'trip not found' using errcode = 'P0002'; end if;
  insert into public.trip_days (trip_id, day_number)
    select p_trip, coalesce(max(day_number), 0) + 1 from public.trip_days where trip_id = p_trip;
end $$;

create function public.add_trip_place(p_day uuid, p_place uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.trip_days d join public.trips t on t.id = d.trip_id where d.id = p_day and t.user_id = auth.uid();
  if not found then raise exception 'day not found' using errcode = 'P0002'; end if;
  perform 1 from public.places where id = p_place;
  if not found then raise exception 'place not found' using errcode = 'P0002'; end if;
  insert into public.trip_places (trip_day_id, place_id, sort_order)
    values (p_day, p_place, coalesce((select max(sort_order) + 1 from public.trip_places where trip_day_id = p_day), 0))
    on conflict (trip_day_id, place_id) do nothing;
end $$;

-- p_action: up | down | remove | note
create function public.edit_trip_place(p_item uuid, p_action text, p_note text) returns void
language plpgsql set search_path = ''
as $$
declare
  me public.trip_places;
  ids uuid[];
  i integer; k integer;
begin
  select tp.* into me from public.trip_places tp
    join public.trip_days d on d.id = tp.trip_day_id join public.trips t on t.id = d.trip_id
    where tp.id = p_item and t.user_id = auth.uid();
  if not found then raise exception 'item not found' using errcode = 'P0002'; end if;
  if p_action = 'remove' then
    delete from public.trip_places where id = p_item;
  elsif p_action = 'note' then
    update public.trip_places set note = p_note where id = p_item;
  elsif p_action in ('up', 'down') then
    select array_agg(id order by sort_order, created_at, id) into ids from public.trip_places where trip_day_id = me.trip_day_id;
    i := array_position(ids, p_item);
    k := i + case p_action when 'up' then -1 else 1 end;
    if k between 1 and array_length(ids, 1) then
      ids[i] := ids[k]; ids[k] := p_item;
    end if;
    update public.trip_places set sort_order = array_position(ids, id) where trip_day_id = me.trip_day_id;
  else
    raise exception 'invalid action' using errcode = '22023';
  end if;
end $$;

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  -- Children that reference places with ON DELETE RESTRICT go first.
  delete from public.trips where user_id = uid;
  delete from public.collections where user_id = uid;
  delete from auth.users where id = uid;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'start_analysis(uuid)', 'complete_analysis(uuid, public.analysis_status, text, jsonb, jsonb)', 'get_analysis(uuid)',
    'save_place(jsonb, uuid)', 'decide_candidate(uuid, text, jsonb, uuid)', 'get_home()', 'list_collections()', 'get_collection(uuid)',
    'saved_places()', 'save_collection(uuid, text, text)', 'delete_collection(uuid)', 'edit_collection_place(uuid, uuid, text, boolean)',
    'list_trips()', 'get_trip(uuid)', 'save_trip(uuid, text, text, date, date, text)', 'delete_trip(uuid)', 'add_trip_day(uuid)',
    'add_trip_place(uuid, uuid)', 'edit_trip_place(uuid, text, text)', 'delete_my_account()', 'place_json(public.places)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
