-- Shared maps: two people put the places they send each other on one map.
--
-- A place on a shared map is a copy of its public facts (name, address, position) made when someone adds it on purpose.
-- It never points at the adder's own library row, so nothing private (notes, collections, trips, other places) can be
-- reached from a shared map, and the existing tables, policies and functions stay exactly as they are.
--
-- Nobody gets direct access to these tables. Every read and write goes through the functions below, and each one
-- checks that the caller is a member first. Someone who isn't gets the same "not found" as for a map that doesn't exist.

create table public.shared_maps (
  id uuid primary key default extensions.gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shared_map_members (
  id uuid primary key default extensions.gen_random_uuid(),
  map_id uuid not null references public.shared_maps(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  -- What the other person sees. Chosen by the member; an email address is never shown.
  name text not null check (char_length(name) between 1 and 40),
  is_owner boolean not null default false,
  joined_at timestamptz not null default clock_timestamp(),
  constraint shared_map_members_once unique (map_id, user_id)
);
create index shared_map_members_user_idx on public.shared_map_members(user_id);
create unique index shared_map_members_one_owner on public.shared_map_members(map_id) where is_owner;

-- At most one open invite per map. It works once, for two weeks.
create table public.shared_map_invites (
  map_id uuid primary key references public.shared_maps(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{24,64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);

create table public.shared_map_places (
  id uuid primary key default extensions.gen_random_uuid(),
  map_id uuid not null references public.shared_maps(id) on delete cascade,
  provider text not null,
  provider_place_id text not null,
  name text not null,
  category text not null default 'other',
  address text,
  city text,
  country text,
  location extensions.geography(Point, 4326),
  -- The video or post it was found in, so the other person can watch it too.
  source_url text check (source_url is null or (source_url ~ '^https://' and char_length(source_url) <= 2048)),
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default clock_timestamp(),
  visited_by uuid references auth.users(id) on delete set null,
  visited_at timestamptz,
  constraint shared_map_places_once unique (map_id, provider, provider_place_id)
);
create index shared_map_places_added_by_idx on public.shared_map_places(added_by) where added_by is not null;
create index shared_map_places_visited_by_idx on public.shared_map_places(visited_by) where visited_by is not null;

alter table public.shared_maps enable row level security;
alter table public.shared_map_members enable row level security;
alter table public.shared_map_invites enable row level security;
alter table public.shared_map_places enable row level security;
revoke all on public.shared_maps, public.shared_map_members, public.shared_map_invites, public.shared_map_places
  from public, anon, authenticated;

-- However a member goes (leaving, being removed, deleting their account), the map stays with whoever is left,
-- who becomes its owner if need be. A map with nobody left is deleted.
create function public.shared_map_member_gone() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.shared_map_members where map_id = old.map_id) then
    delete from public.shared_maps where id = old.map_id;
  elsif old.is_owner then
    update public.shared_map_members set is_owner = true
      where id = (select id from public.shared_map_members where map_id = old.map_id order by joined_at, id limit 1);
  end if;
  -- An invite belongs to the map as it was; whoever is left makes a new one.
  delete from public.shared_map_invites where map_id = old.map_id;
  return null;
end $$;
create trigger shared_map_member_gone after delete on public.shared_map_members
  for each row execute function public.shared_map_member_gone();

-- Internal: stops anyone who isn't a member of the map. p_lock also holds the map while its members change.
create function public.require_map_member(p_map uuid, p_lock boolean default false) returns public.shared_map_members
language plpgsql security definer set search_path = ''
as $$
declare me public.shared_map_members;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_lock then perform 1 from public.shared_maps where id = p_map for update; end if;
  select * into me from public.shared_map_members where map_id = p_map and user_id = auth.uid();
  if not found then raise exception 'map not found' using errcode = 'P0002'; end if;
  return me;
end $$;

-- Internal: a name as it is kept, or an error when nothing is left of it.
create function public.shared_map_text(p_value text, p_max integer) returns text
language plpgsql immutable set search_path = ''
as $$
declare v text := btrim(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) not between 1 and p_max then raise exception 'invalid text' using errcode = '22023'; end if;
  return v;
end $$;

create function public.list_shared_maps() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'title', m.title,
    'placeCount', (select count(*) from public.shared_map_places p where p.map_id = m.id),
    'members', (select jsonb_agg(jsonb_build_object('name', x.name, 'me', x.user_id = auth.uid()) order by x.joined_at, x.id)
                from public.shared_map_members x where x.map_id = m.id)
  ) order by m.updated_at desc, m.id), '[]')
  from public.shared_maps m join public.shared_map_members me on me.map_id = m.id
  where me.user_id = auth.uid()
$$;

create function public.get_shared_map(p_map uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare me public.shared_map_members := public.require_map_member(p_map);
begin
  return (select jsonb_build_object(
    'id', m.id, 'title', m.title, 'owner', me.is_owner,
    'members', (select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'me', x.user_id = me.user_id, 'owner', x.is_owner) order by x.joined_at, x.id)
                from public.shared_map_members x where x.map_id = m.id),
    'invite', case when me.is_owner then
      (select i.token from public.shared_map_invites i where i.map_id = m.id and i.expires_at > now()) end,
    'places', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'category', p.category, 'address', p.address, 'city', p.city, 'country', p.country,
        'latitude', extensions.st_y(p.location::extensions.geometry), 'longitude', extensions.st_x(p.location::extensions.geometry),
        'sourceUrl', p.source_url, 'addedAt', p.added_at, 'visitedAt', p.visited_at,
        'addedBy', (select x.id from public.shared_map_members x where x.map_id = m.id and x.user_id = p.added_by),
        'visitedBy', (select x.id from public.shared_map_members x where x.map_id = m.id and x.user_id = p.visited_by)
      ) order by p.added_at desc, p.id)
      from public.shared_map_places p where p.map_id = m.id), '[]'))
    from public.shared_maps m where m.id = p_map);
end $$;

create function public.create_shared_map(p_title text, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_id uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('shared_map:' || uid::text, 0));
  if (select count(*) from public.shared_map_members where user_id = uid) >= 20 then
    raise exception 'too many maps' using errcode = '22023';
  end if;
  insert into public.shared_maps (title) values (public.shared_map_text(p_title, 80)) returning id into v_id;
  insert into public.shared_map_members (map_id, user_id, name, is_owner) values (v_id, uid, public.shared_map_text(p_name, 40), true);
  return v_id;
end $$;

create function public.rename_shared_map(p_map uuid, p_title text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.require_map_member(p_map);
  update public.shared_maps set title = public.shared_map_text(p_title, 80), updated_at = now() where id = p_map;
end $$;

-- The owner's invite link: on returns its token (the same one while it is open), off cancels it at once.
create function public.set_map_invite(p_map uuid, p_enabled boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me public.shared_map_members := public.require_map_member(p_map, true);
  v_token text;
begin
  if p_enabled is null then raise exception 'invalid request' using errcode = '22023'; end if;
  if not me.is_owner then raise exception 'map not found' using errcode = 'P0002'; end if;
  if not p_enabled then
    delete from public.shared_map_invites where map_id = p_map;
    return null;
  end if;
  if (select count(*) from public.shared_map_members where map_id = p_map) >= 2 then
    raise exception 'map is full' using errcode = '22023';
  end if;
  delete from public.shared_map_invites where map_id = p_map and expires_at <= now();
  select token into v_token from public.shared_map_invites where map_id = p_map;
  if v_token is null then
    -- 144 random bits, URL-safe.
    v_token := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_');
    insert into public.shared_map_invites (map_id, token) values (p_map, v_token);
  end if;
  return v_token;
end $$;

-- What the invite page shows before anyone signs in: who asks, and to which map. No places, no ids.
create function public.peek_map_invite(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('title', m.title, 'from', x.name)
  from public.shared_map_invites i
    join public.shared_maps m on m.id = i.map_id
    join public.shared_map_members x on x.map_id = m.id and x.is_owner
  where i.token = p_token and i.expires_at > now()
$$;

create function public.join_shared_map(p_token text, p_name text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_map uuid;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select map_id into v_map from public.shared_map_invites where token = p_token and expires_at > now();
  if not found then raise exception 'invite not found' using errcode = 'P0002'; end if;
  -- Two people opening the same link at once: the map's lock decides, and the second finds the invite used.
  perform 1 from public.shared_maps where id = v_map for update;
  perform 1 from public.shared_map_invites where token = p_token and map_id = v_map and expires_at > now();
  if not found then raise exception 'invite not found' using errcode = 'P0002'; end if;
  -- The owner opening their own link: the invite stays open for the other person.
  if exists (select 1 from public.shared_map_members where map_id = v_map and user_id = uid) then return v_map; end if;
  if (select count(*) from public.shared_map_members where map_id = v_map) >= 2 then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  insert into public.shared_map_members (map_id, user_id, name) values (v_map, uid, public.shared_map_text(p_name, 40));
  delete from public.shared_map_invites where map_id = v_map;
  update public.shared_maps set updated_at = now() where id = v_map;
  return v_map;
end $$;

-- p_member null: the caller leaves. Otherwise the owner removes the other person.
-- The places stay on the map for whoever is left.
create function public.leave_shared_map(p_map uuid, p_member uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare me public.shared_map_members := public.require_map_member(p_map, true);
begin
  if p_member is null or p_member = me.id then
    delete from public.shared_map_members where id = me.id;
    return;
  end if;
  if not me.is_owner then raise exception 'map not found' using errcode = 'P0002'; end if;
  delete from public.shared_map_members where id = p_member and map_id = p_map;
  if not found then raise exception 'member not found' using errcode = 'P0002'; end if;
end $$;

-- Copies places from the caller's own library onto the map. The link of the post each was found in comes along;
-- the caller's notes don't. A place already on the map stays as it is. Returns how many were new.
create function public.add_to_shared_map(p_map uuid, p_places uuid[]) returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  me public.shared_map_members := public.require_map_member(p_map, true);
  n integer;
begin
  if coalesce(cardinality(p_places), 0) not between 1 and 500 then raise exception 'invalid places' using errcode = '22023'; end if;
  if exists (select 1 from unnest(p_places) t(id) where not exists (select 1 from public.places p where p.id = t.id and p.created_by = me.user_id)) then
    raise exception 'place not found' using errcode = 'P0002';
  end if;
  insert into public.shared_map_places (map_id, provider, provider_place_id, name, category, address, city, country, location, source_url, added_by)
    select p_map, p.provider, p.provider_place_id, p.name, p.category, p.formatted_address, p.locality, p.country, p.location,
      (select s.source_url from public.analysis_candidates c
         join public.analysis_jobs j on j.id = c.job_id join public.sources s on s.id = j.source_id
         where c.matched_place_id = p.id and c.user_id = me.user_id and c.status = 'confirmed'
           and s.source_url ~ '^https://' and char_length(s.source_url) <= 2048
         order by c.updated_at desc limit 1),
      me.user_id
    from public.places p where p.id = any(p_places)
    on conflict (map_id, provider, provider_place_id) do nothing;
  get diagnostics n = row_count;
  if (select count(*) from public.shared_map_places where map_id = p_map) > 2000 then
    raise exception 'map is full' using errcode = '22023';
  end if;
  update public.shared_maps set updated_at = now() where id = p_map;
  return n;
end $$;

-- p_action: visited | unvisited | remove. Either member can do each.
create function public.edit_shared_map_place(p_map uuid, p_place uuid, p_action text) returns void
language plpgsql security definer set search_path = ''
as $$
declare me public.shared_map_members := public.require_map_member(p_map);
begin
  if p_action = 'visited' then
    update public.shared_map_places set visited_at = coalesce(visited_at, now()), visited_by = case when visited_at is null then me.user_id else visited_by end
      where id = p_place and map_id = p_map;
  elsif p_action = 'unvisited' then
    update public.shared_map_places set visited_at = null, visited_by = null where id = p_place and map_id = p_map;
  elsif p_action = 'remove' then
    delete from public.shared_map_places where id = p_place and map_id = p_map;
  else
    raise exception 'invalid action' using errcode = '22023';
  end if;
  if not found then raise exception 'place not on map' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.shared_map_member_gone() from public, anon, authenticated;
revoke execute on function public.require_map_member(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.shared_map_text(text, integer) from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'list_shared_maps()', 'get_shared_map(uuid)', 'create_shared_map(text, text)', 'rename_shared_map(uuid, text)',
    'set_map_invite(uuid, boolean)', 'join_shared_map(text, text)', 'leave_shared_map(uuid, uuid)',
    'add_to_shared_map(uuid, uuid[])', 'edit_shared_map_place(uuid, uuid, text)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.peek_map_invite(text) from public;
grant execute on function public.peek_map_invite(text) to anon, authenticated;
