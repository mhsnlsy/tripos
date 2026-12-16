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
select 'all database assertions passed' as result;
