\set ON_ERROR_STOP on
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from profiles) = 2, 'signup trigger must create profiles';
  assert (select count(*) from subscriptions where plan = 'free') = 2, 'signup trigger must create free subscriptions';
  assert (select bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> 'spatial_ref_sys'), 'RLS must be on for every table';
  assert exists (select from pg_extension where extname = 'postgis'), 'postgis must be enabled';
end $$;
insert into media_assets(id,user_id,object_key,mime_type) values
  ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-00000000000a','a/own.jpg','image/jpeg'),
  ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-00000000000b','b/secret.jpg','image/jpeg');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$
declare a uuid := '00000000-0000-0000-0000-00000000000a';
        b uuid := '00000000-0000-0000-0000-00000000000b';
begin
  assert (select count(*) from media_assets) = 1, 'user sees only own media';
  assert (select count(*) from profiles) = 1, 'user sees only own profile';
  insert into collections(user_id,title,cover_media_id) values (a,'ok','00000000-0000-0000-0000-0000000000a1');
  begin
    insert into collections(user_id,title,cover_media_id) values (a,'bad','00000000-0000-0000-0000-0000000000b1');
    raise 'foreign cover accepted on collections';
  exception when foreign_key_violation then null; end;
  begin
    insert into trips(user_id,title,cover_media_id) values (a,'bad','00000000-0000-0000-0000-0000000000b1');
    raise 'foreign cover accepted on trips';
  exception when foreign_key_violation then null; end;
  begin
    insert into collections(user_id,title) values (b,'spoof');
    raise 'insert as another user accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set timezone = 'Europe/Istanbul';
update collections set title = 'touched';
insert into trips(user_id,title) values ('00000000-0000-0000-0000-00000000000a','tz');
do $$ begin
  assert (select updated_at = now() from collections limit 1) is not null;
  assert (select bool_and(abs(extract(epoch from now() - updated_at)) < 60) from collections), 'updated_at must not be shifted';
  assert (select bool_and(abs(extract(epoch from now() - created_at)) < 60) from trips), 'created_at default must not be shifted';
end $$;
delete from media_assets where object_key = 'a/own.jpg';
do $$ begin
  assert (select count(*) from collections where cover_media_id is null) = 1, 'deleting a cover nulls only cover_media_id';
end $$;
reset role;
do $$
declare t text;
begin
  assert not has_function_privilege('anon', 'public.handle_new_user()', 'execute'), 'anon must not execute handle_new_user';
  assert not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'), 'authenticated must not execute handle_new_user';
  foreach t in array array['profiles','sources','analysis_jobs','analysis_candidates','places','collections','collection_places','trips','trip_days','trip_places','media_assets','subscriptions'] loop
    assert not has_table_privilege('anon', 'public.'||t, 'insert,update,delete,truncate'), 'anon must not write '||t;
    assert not has_table_privilege('authenticated', 'public.'||t, 'truncate'), 'authenticated must not truncate '||t;
  end loop;
  assert not has_table_privilege('authenticated', 'public.analysis_jobs', 'insert,update,delete'), 'jobs are written by the API only';
  assert has_table_privilege('authenticated', 'public.trips', 'insert'), 'users can create their own trips';
end $$;
do $$
begin
  assert not has_function_privilege('anon', 'public.create_share(text,text,public.share_platform,text,text,text)', 'execute'), 'anon must not call create_share';
end $$;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$
declare r1 jsonb; r2 jsonb; h text := repeat('a', 64);
begin
  r1 := create_share('key-12345', h, 'youtube', 'https://youtu.be/x', 'https://youtu.be/x', null);
  assert r1->>'kind' = 'created';
  r2 := create_share('key-12345', h, 'youtube', 'https://youtu.be/x', 'https://youtu.be/x', null);
  assert r2->>'kind' = 'reused' and r2->>'id' = r1->>'id', 'retry must return the same job';
  assert create_share('key-12345', repeat('b', 64), 'other', null, null, 'different')->>'kind' = 'conflict';
  assert (select count(*) from analysis_jobs) = 1;
  begin
    perform create_share('key-67890', h, 'other', 'http://insecure.test', null, null);
    raise 'non-https accepted';
  exception when invalid_parameter_value then null; end;
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from analysis_jobs) = 0, 'B must not see jobs created by A';
end $$;
reset role;

-- ---- 0005: MVP functions ----
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$
declare job uuid; cand uuid; res jsonb; col uuid; trip uuid; day uuid; place uuid; items jsonb;
  pj jsonb := '{"provider":"osm","providerPlaceId":"N1","name":"Kariye","category":"historic","city":"Istanbul","country":"Turkey","latitude":41.0312,"longitude":28.9390}';
begin
  select id into job from analysis_jobs limit 1;
  assert (start_analysis(job))->>'kind' = 'run';
  assert (start_analysis(job))->>'kind' = 'running', 'a second run must not start in parallel';
  perform complete_analysis(job, 'completed', null, '{"title":"A day"}', '[{"name":"Kariye","category":"historic","confidenceLevel":"high","evidence":[],"matches":[]},{"name":"Nope","confidenceLevel":"low"}]');
  assert (start_analysis(job))->>'kind' = 'done';
  res := get_analysis(job);
  assert jsonb_array_length(res->'candidates') = 2 and res->'source'->>'title' = 'A day';
  select id into cand from analysis_candidates where name = 'Kariye';
  res := decide_candidate(cand, 'save', pj, null);
  col := (res->>'collectionId')::uuid; place := (res->>'placeId')::uuid;
  assert (select status from analysis_candidates where id = cand) = 'confirmed';
  assert (get_collection(col))->>'title' = 'Saved';
  assert round(((get_collection(col))->'places'->0->>'latitude')::numeric, 4) = 41.0312;
  assert jsonb_array_length(saved_places()) = 1;
  perform save_place(pj, col);
  assert jsonb_array_length(saved_places()) = 1, 'saving the same place twice must not duplicate it';
  perform edit_collection_place(col, place, 'go early', false);
  assert (get_collection(col))->'places'->0->>'note' = 'go early';
  select id into cand from analysis_candidates where name = 'Nope';
  perform decide_candidate(cand, 'reject', null, null);
  assert ((get_home())->'analyses'->0->>'placeCount')::int = 1;

  trip := save_trip(null, 'Istanbul', 'Istanbul', '2027-05-01', '2027-05-03', null);
  assert jsonb_array_length((get_trip(trip))->'days') = 3;
  day := ((get_trip(trip))->'days'->0->>'id')::uuid;
  perform add_trip_place(day, place);
  res := save_place(pj || '{"providerPlaceId":"N2","name":"Pierre Loti"}', col);
  perform add_trip_place(day, (res->>'placeId')::uuid);
  items := (get_trip(trip))->'days'->0->'places';
  assert items->0->>'name' = 'Kariye' and items->1->>'name' = 'Pierre Loti';
  perform edit_trip_place((items->1->>'itemId')::uuid, 'up', null);
  assert (get_trip(trip))->'days'->0->'places'->0->>'name' = 'Pierre Loti';
  perform add_trip_day(trip);
  assert jsonb_array_length((get_trip(trip))->'days') = 4;
  begin
    perform upsert_own_place(pj);
    raise exception 'internal helper is callable';
  exception when insufficient_privilege then null; end;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$
declare t uuid; c uuid; cand uuid; job uuid;
begin
  assert jsonb_array_length(saved_places()) = 0, 'B must not see A''s places';
  assert not exists (select 1 from places), 'B must not read A''s place rows';
  assert jsonb_array_length(list_collections()) = 0 and jsonb_array_length(list_trips()) = 0;
  assert ((get_home())->>'placeCount')::int = 0;
end $$;
reset role;
-- ---- 0006: share links ----
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$
declare trip uuid; col uuid; tok text; tok2 text;
begin
  select id into trip from trips where title = 'Istanbul';
  select id into col from collections where is_favorite;
  update trips set notes = 'private plan' where id = trip;
  assert get_share_link(trip, null) is null;
  tok := set_share_link(trip, null, true);
  assert tok ~ '^[A-Za-z0-9_-]{24}$', 'token must be 24 URL-safe characters';
  assert set_share_link(trip, null, true) = tok, 'turning a link on twice keeps it';
  assert get_share_link(trip, null) = tok;
  tok2 := set_share_link(null, col, true);
  assert tok2 <> tok and get_share_link(null, col) = tok2;
  begin perform set_share_link(trip, col, true); raise 'two targets accepted'; exception when invalid_parameter_value then null; end;
  begin perform set_share_link(null, null, true); raise 'no target accepted'; exception when invalid_parameter_value then null; end;
  perform set_config('test.a_share_trip', trip::text, false), set_config('test.trip_token', tok, false), set_config('test.col_token', tok2, false);
end $$;

-- A visitor without an account sees the shared trip and nothing else.
set role anon;
set request.jwt.claim.sub = '';
do $$
declare res jsonb; p jsonb;
begin
  res := get_shared(current_setting('test.trip_token'));
  assert res->>'kind' = 'trip' and res->>'title' = 'Istanbul' and res->>'startsOn' = '2027-05-01';
  assert jsonb_array_length(res->'days') = 4 and res->'days'->1->>'date' = '2027-05-02';
  p := res->'days'->0->'places'->0;
  assert p->>'name' = 'Pierre Loti' and (p->>'latitude') is not null;
  assert not (res ? 'id' or res ? 'notes' or res->'days'->0 ? 'id' or p ? 'id' or p ? 'itemId'), 'no ids or trip notes in a shared trip';
  assert res::text not like '%private plan%' and res::text not like '%00000000000a%';
  res := get_shared(current_setting('test.col_token'));
  assert res->>'kind' = 'collection' and res->>'title' = 'Saved' and res->'places'->0->>'note' = 'go early';
  assert get_shared('nope') is null and get_shared(repeat('a', 24)) is null and get_shared(null) is null
    and get_shared(current_setting('test.trip_token') || ''' or ''1''=''1') is null;
  begin perform 1 from share_links; raise 'anon read share_links'; exception when insufficient_privilege then null; end;
  begin perform set_share_link(current_setting('test.a_share_trip')::uuid, null, true); raise 'anon changed a link'; exception when insufficient_privilege then null; end;
  begin perform get_share_link(current_setting('test.a_share_trip')::uuid, null); raise 'anon read a link'; exception when insufficient_privilege then null; end;
  begin perform shared_place('{}', null); raise 'internal helper is callable'; exception when insufficient_privilege then null; end;
end $$;

-- Another user can't see, turn on or turn off A's link.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$
declare trip uuid := current_setting('test.a_share_trip')::uuid; ok int := 0;
begin
  assert get_share_link(trip, null) is null;
  assert not exists (select 1 from share_links);
  begin perform set_share_link(trip, null, false); exception when no_data_found then ok := ok + 1; end;
  begin perform set_share_link(trip, null, true); exception when no_data_found then ok := ok + 1; end;
  assert ok = 2, 'B changed A''s link';
  assert get_shared(current_setting('test.trip_token')) is not null, 'B''s attempt must not turn A''s link off';
end $$;

-- Turning a link off ends access at once; turning it on again issues a new token.
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$
declare trip uuid := current_setting('test.a_share_trip')::uuid; tok text;
begin
  assert set_share_link(trip, null, false) is null;
  assert get_share_link(trip, null) is null and get_shared(current_setting('test.trip_token')) is null;
  tok := set_share_link(trip, null, true);
  assert tok <> current_setting('test.trip_token') and get_shared(tok)->>'title' = 'Istanbul';
end $$;
reset role;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select id as a_trip from trips limit 1 \gset
select id as a_col from collections where is_favorite limit 1 \gset
select id as a_cand from analysis_candidates limit 1 \gset
select id as a_job from analysis_jobs limit 1 \gset
set role authenticated;
select set_config('test.trip', :'a_trip', false), set_config('test.col', :'a_col', false), set_config('test.cand', :'a_cand', false), set_config('test.job', :'a_job', false);
do $$
declare ok int := 0;
  pj jsonb := '{"provider":"osm","providerPlaceId":"N9","name":"x"}';
begin
  assert get_trip(current_setting('test.trip')::uuid) is null;
  assert get_collection(current_setting('test.col')::uuid) is null;
  assert get_analysis(current_setting('test.job')::uuid) is null;
  assert (start_analysis(current_setting('test.job')::uuid))->>'kind' = 'not_found';
  begin perform delete_trip(current_setting('test.trip')::uuid); exception when no_data_found then ok := ok + 1; end;
  begin perform delete_collection(current_setting('test.col')::uuid); exception when no_data_found then ok := ok + 1; end;
  begin perform save_place(pj, current_setting('test.col')::uuid); exception when no_data_found then ok := ok + 1; end;
  begin perform decide_candidate(current_setting('test.cand')::uuid, 'reject', null, null); exception when no_data_found then ok := ok + 1; end;
  begin perform add_trip_day(current_setting('test.trip')::uuid); exception when no_data_found then ok := ok + 1; end;
  assert ok = 5, 'B reached one of A''s rows';
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select delete_my_account();
reset role;
do $$ begin
  assert not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000a');
  assert not exists (select 1 from places) and not exists (select 1 from trips where user_id = '00000000-0000-0000-0000-00000000000a');
  assert not exists (select 1 from share_links where user_id = '00000000-0000-0000-0000-00000000000a'), 'account deletion must remove share links';
end $$;
select 'all database assertions passed' as result;
