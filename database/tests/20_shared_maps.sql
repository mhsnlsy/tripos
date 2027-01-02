-- 0013: shared maps. A makes a map and invites B; C is a stranger with an account.
\set ON_ERROR_STOP on
reset role;
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000c1'),('00000000-0000-0000-0000-0000000000c2'),('00000000-0000-0000-0000-0000000000c3'),('00000000-0000-0000-0000-0000000000c4');
create temp table t(k text primary key, v text);
grant all on t to authenticated, anon;
create function pg_temp.be(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', case when u = '' then '' else '00000000-0000-0000-0000-0000000000' || u end, false) $$;
create function pg_temp.get(text) returns text language sql as $$ select v from t where k = $1 $$;
-- Runs a statement that must be refused with "not found" (or the given state); anything else fails the test.
create function pg_temp.refused(q text, state text default 'P0002') returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlstate = state then return; end if;
    raise 'wrong refusal % (%) for %', sqlstate, sqlerrm, q;
  end;
  raise 'not refused: %', q;
end $$;

set role authenticated;
-- A: a library with a private note, a private place, and a place found in a video.
select pg_temp.be('c1');
insert into t select 'a_shared', save_place('{"provider":"osm","providerPlaceId":"n/1","name":"Paylasilan","latitude":41.02,"longitude":28.97,"city":"Istanbul"}', null)->>'placeId';
insert into t select 'a_secret', save_place('{"provider":"osm","providerPlaceId":"n/2","name":"GIZLI YER","latitude":41.03,"longitude":28.98}', null)->>'placeId';
select edit_place_note(pg_temp.get('a_shared')::uuid, 'GIZLI NOT');
insert into t select 'job', create_share('shared-map-1', repeat('d', 64), 'tiktok', 'https://tiktok.com/v/1', 'https://tiktok.com/v/1', 'GIZLI METIN')->>'id';
select start_analysis(pg_temp.get('job')::uuid);
select complete_analysis(pg_temp.get('job')::uuid, 'completed', null, '{}', '[{"name":"Videodaki","category":"cafe","confidenceLevel":"high"}]');
insert into t select 'a_video', decide_candidate((get_analysis(pg_temp.get('job')::uuid)->'candidates'->0->>'id')::uuid, 'save', '{"provider":"osm","providerPlaceId":"n/3","name":"Videodaki","latitude":41.04,"longitude":28.99}', null)->>'placeId';
insert into t select 'map', create_shared_map('  Bizim   harita ', 'Ayse');
insert into t select 'other_map', create_shared_map('Baska harita', 'Ayse');
do $$ declare m uuid := pg_temp.get('map'); g jsonb; begin
  assert add_to_shared_map(m, array[pg_temp.get('a_shared'), pg_temp.get('a_video')]::uuid[]) = 2;
  assert add_to_shared_map(m, array[pg_temp.get('a_shared')]::uuid[]) = 0, 'the same place twice is one pin';
  g := get_shared_map(m);
  assert g->>'title' = 'Bizim harita' and (g->>'owner')::boolean and jsonb_array_length(g->'places') = 2;
  assert exists (select 1 from jsonb_array_elements(g->'places') p where p->>'name' = 'Videodaki' and p->>'sourceUrl' = 'https://tiktok.com/v/1'), 'the video comes along';
  assert g->>'invite' is null;
end $$;
insert into t select 'token', set_map_invite(pg_temp.get('map')::uuid, true);
insert into t select 'other_token', set_map_invite(pg_temp.get('other_map')::uuid, true);
do $$ begin assert set_map_invite(pg_temp.get('map')::uuid, true) = pg_temp.get('token'), 'asking again gives the same open link'; end $$;
-- The owner opening their own link neither joins twice nor uses it up.
do $$ begin
  assert join_shared_map(pg_temp.get('token'), 'x') = pg_temp.get('map')::uuid;
  assert get_shared_map(pg_temp.get('map')::uuid)->>'invite' = pg_temp.get('token');
  assert jsonb_array_length(get_shared_map(pg_temp.get('map')::uuid)->'members') = 1;
end $$;
select pg_temp.refused($q$select create_shared_map('  ', 'A')$q$, '22023');
select pg_temp.refused($q$select create_shared_map('x', null)$q$, '22023');

-- Before joining, B has nothing: no reading, writing, inviting, leaving, and no way at the tables.
create function pg_temp.shut_out(who text) returns void language plpgsql as $$
declare m text := pg_temp.get('map'); tab text; act text;
begin
  perform pg_temp.be(who);
  assert not exists (select 1 from jsonb_array_elements(list_shared_maps()) x where x->>'id' = m), who || ' lists the map';
  perform pg_temp.refused(format('select get_shared_map(%L)', m));
  perform pg_temp.refused(format('select rename_shared_map(%L, %L)', m, 'ele gecti'));
  perform pg_temp.refused(format('select set_map_invite(%L, true)', m));
  perform pg_temp.refused(format('select set_map_invite(%L, false)', m));
  perform pg_temp.refused(format('select leave_shared_map(%L, null)', m));
  perform pg_temp.refused(format('select add_to_shared_map(%L, array[%L]::uuid[])', m, pg_temp.get('a_shared')));
  foreach act in array array['visited', 'unvisited', 'remove'] loop
    perform pg_temp.refused(format('select edit_shared_map_place(%L, %L, %L)', m, pg_temp.get('pin'), act));
  end loop;
  foreach tab in array array['shared_maps', 'shared_map_members', 'shared_map_invites', 'shared_map_places'] loop
    perform pg_temp.refused('select * from public.' || tab, '42501');
    perform pg_temp.refused('delete from public.' || tab, '42501');
  end loop;
  perform pg_temp.refused('insert into public.shared_map_members(map_id, user_id, name) values (' || quote_literal(m) || ', auth.uid(), ''x'')', '42501');
  perform pg_temp.refused(format('select public.require_map_member(%L)', m), '42501');
end $$;
insert into t select 'pin', p->>'id' from jsonb_array_elements(get_shared_map(pg_temp.get('map')::uuid)->'places') p where p->>'name' = 'Paylasilan';
select pg_temp.shut_out('c2');
select pg_temp.shut_out('c3');

-- Without an account: the invite says who asks and for which map, nothing else, and nothing else can be called.
reset role; set role anon;
select pg_temp.be('');
do $$ begin
  assert peek_map_invite(pg_temp.get('token')) = '{"title":"Bizim harita","from":"Ayse"}'::jsonb;
  assert peek_map_invite(repeat('x', 24)) is null and peek_map_invite(null) is null;
end $$;
select pg_temp.refused(format('select get_shared_map(%L)', pg_temp.get('map')), '42501');
select pg_temp.refused('select list_shared_maps()', '42501');
select pg_temp.refused(format('select join_shared_map(%L, %L)', pg_temp.get('token'), 'x'), '42501');
select pg_temp.refused('select * from public.shared_map_places', '42501');
reset role; set role authenticated;

-- B joins; the link is used up, so C can't follow.
select pg_temp.be('c2');
do $$ begin assert join_shared_map(pg_temp.get('token'), 'Mehmet') = pg_temp.get('map')::uuid; end $$;
select pg_temp.be('c3');
select pg_temp.refused(format('select join_shared_map(%L, %L)', pg_temp.get('token'), 'Can'));
do $$ begin assert peek_map_invite(pg_temp.get('token')) is null, 'a used link shows nothing'; end $$;
select pg_temp.shut_out('c3');

-- B sees the map and only the map: not A's note, other places, library rows, other map, or account id.
select pg_temp.be('c2');
do $$ declare m uuid := pg_temp.get('map'); g jsonb := get_shared_map(m); s text := g::text; begin
  assert jsonb_array_length(g->'places') = 2 and jsonb_array_length(g->'members') = 2 and not (g->>'owner')::boolean;
  assert s not like '%GIZLI%', 'something private is on the map';
  assert s not like '%0000000000c%', 'an account id is on the map';
  assert s not like '%' || pg_temp.get('a_shared') || '%', 'a library row id is on the map';
  assert jsonb_array_length(list_shared_maps()) = 1, 'B sees only the map B joined';
  assert jsonb_array_length(saved_places()) = 0 and (select count(*) from places) = 0, 'B sees none of A''s library';
  assert get_place(pg_temp.get('a_shared')::uuid) is null and get_analysis(pg_temp.get('job')::uuid) is null;
  assert g->>'invite' is null;
end $$;
select pg_temp.refused(format('select get_shared_map(%L)', pg_temp.get('other_map')));
-- B can't put A's private place on the map by its id, nor touch invites or other members.
select pg_temp.refused(format('select add_to_shared_map(%L, array[%L]::uuid[])', pg_temp.get('map'), pg_temp.get('a_secret')));
select pg_temp.refused(format('select set_map_invite(%L, true)', pg_temp.get('map')));
do $$ declare a text; begin
  select x->>'id' into a from jsonb_array_elements(get_shared_map(pg_temp.get('map')::uuid)->'members') x where x->>'name' = 'Ayse';
  perform pg_temp.refused(format('select leave_shared_map(%L, %L)', pg_temp.get('map'), a));
end $$;
-- B adds a place and marks one visited.
insert into t select 'b_place', save_place('{"provider":"osm","providerPlaceId":"n/9","name":"B yeri","latitude":41.0,"longitude":29.0}', null)->>'placeId';
insert into t select 'b_secret', save_place('{"provider":"osm","providerPlaceId":"n/10","name":"B GIZLI","latitude":41.0,"longitude":29.1}', null)->>'placeId';
do $$ begin assert add_to_shared_map(pg_temp.get('map')::uuid, array[pg_temp.get('b_place')]::uuid[]) = 1; end $$;
select edit_shared_map_place(pg_temp.get('map')::uuid, pg_temp.get('pin')::uuid, 'visited');

select pg_temp.be('c1');
do $$ declare m uuid := pg_temp.get('map'); g jsonb := get_shared_map(m); b text; begin
  select x->>'id' into b from jsonb_array_elements(g->'members') x where x->>'name' = 'Mehmet';
  assert exists (select 1 from jsonb_array_elements(g->'places') p where p->>'name' = 'B yeri' and p->>'addedBy' = b), 'A sees who added it';
  assert exists (select 1 from jsonb_array_elements(g->'places') p where p->>'name' = 'Paylasilan' and p->>'visitedBy' = b and p->>'visitedAt' is not null);
  assert g::text not like '%B GIZLI%';
  perform pg_temp.refused(format('select set_map_invite(%L, true)', m), '22023'); -- two people: full
end $$;
-- Pins belong to their map: another map's id doesn't reach them.
select pg_temp.refused(format('select edit_shared_map_place(%L, %L, %L)', pg_temp.get('other_map'), pg_temp.get('pin'), 'remove'));
select pg_temp.refused(format('select edit_shared_map_place(%L, %L, %L)', pg_temp.get('map'), pg_temp.get('pin'), 'x'), '22023');
select edit_shared_map_place(pg_temp.get('map')::uuid, pg_temp.get('pin')::uuid, 'unvisited');
-- Taking a place off the map leaves the library alone, and the other way round.
select edit_shared_map_place(pg_temp.get('map')::uuid, pg_temp.get('pin')::uuid, 'remove');
do $$ begin
  assert exists (select 1 from places where id = pg_temp.get('a_shared')::uuid and note = 'GIZLI NOT');
  assert add_to_shared_map(pg_temp.get('map')::uuid, array[pg_temp.get('a_shared')]::uuid[]) = 1;
end $$;
delete from t where k = 'pin';
insert into t select 'pin', p->>'id' from jsonb_array_elements(get_shared_map(pg_temp.get('map')::uuid)->'places') p where p->>'name' = 'Paylasilan';

-- A removes B: B is shut out again, B's place stays, and the old link is no way back.
do $$ declare m uuid := pg_temp.get('map'); b uuid; begin
  select (x->>'id')::uuid into b from jsonb_array_elements(get_shared_map(m)->'members') x where x->>'name' = 'Mehmet';
  perform leave_shared_map(m, b);
  assert jsonb_array_length(get_shared_map(m)->'places') = 3;
end $$;
select pg_temp.shut_out('c2');
select pg_temp.refused(format('select join_shared_map(%L, %L)', pg_temp.get('token'), 'Mehmet'));

-- A cancelled invite stops at once, a new one differs, and an expired one is no good.
select pg_temp.be('c1');
insert into t select 'token2', set_map_invite(pg_temp.get('map')::uuid, true);
select set_map_invite(pg_temp.get('map')::uuid, false);
select pg_temp.be('c2');
select pg_temp.refused(format('select join_shared_map(%L, %L)', pg_temp.get('token2'), 'Mehmet'));
select pg_temp.be('c1');
insert into t select 'token3', set_map_invite(pg_temp.get('map')::uuid, true);
reset role;
update shared_map_invites set expires_at = now() - interval '1 second' where token = pg_temp.get('token3');
set role authenticated;
select pg_temp.be('c2');
select pg_temp.refused(format('select join_shared_map(%L, %L)', pg_temp.get('token3'), 'Mehmet'));
select pg_temp.be('c1');
insert into t select 'token4', set_map_invite(pg_temp.get('map')::uuid, true);
select pg_temp.be('c2');
do $$ begin
  assert pg_temp.get('token3') <> pg_temp.get('token4') and pg_temp.get('token2') <> pg_temp.get('token4');
  perform join_shared_map(pg_temp.get('token4'), 'Mehmet');
end $$;

-- The owner leaves: the map goes on with B as its owner, who can invite; A is shut out.
select pg_temp.be('c1');
select leave_shared_map(pg_temp.get('map')::uuid, null);
select pg_temp.shut_out('c1');
select pg_temp.be('c2');
do $$ declare m uuid := pg_temp.get('map'); g jsonb := get_shared_map(m); begin
  assert (g->>'owner')::boolean and jsonb_array_length(g->'places') = 3 and jsonb_array_length(g->'members') = 1;
  assert exists (select 1 from jsonb_array_elements(g->'places') p where p->>'name' = 'Videodaki' and p->>'addedBy' is null), 'places of someone gone stay, without a name';
end $$;
insert into t select 'token5', set_map_invite(pg_temp.get('map')::uuid, true);
select pg_temp.be('c4');
select join_shared_map(pg_temp.get('token5'), 'Deniz');
-- Deleting an account behaves like leaving, and the last one out takes the map along.
select pg_temp.be('c2');
select delete_my_account();
select pg_temp.be('c4');
do $$ declare g jsonb := get_shared_map(pg_temp.get('map')::uuid); begin
  assert (g->>'owner')::boolean and jsonb_array_length(g->'places') = 3;
  perform leave_shared_map(pg_temp.get('map')::uuid, null);
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from shared_maps where id = pg_temp.get('map')::uuid) and not exists (select 1 from shared_map_places where map_id = pg_temp.get('map')::uuid), 'an empty map is deleted';
  assert (select count(*) from shared_maps) = 1, 'the other map is untouched';
end $$;
set role authenticated;
select pg_temp.be('c1');
select delete_my_account();
reset role;
do $$ begin
  assert not exists (select 1 from shared_maps) and not exists (select 1 from shared_map_members) and not exists (select 1 from shared_map_invites);
end $$;
select 'all shared map assertions passed' as result;
