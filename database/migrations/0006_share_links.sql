-- Read-only share links for trips and collections.
-- The owner turns a link on or off; anyone holding the token can read that one trip or collection,
-- without an account. Turning a link off deletes its row, so the old token stops working at once;
-- turning it on again issues a new token.

create table public.share_links (
  token text primary key check (token ~ '^[A-Za-z0-9_-]{24,64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid references public.trips(id) on delete cascade,
  collection_id uuid references public.collections(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint share_links_one_target check (num_nonnulls(trip_id, collection_id) = 1)
);
create unique index share_links_trip_key on public.share_links(trip_id) where trip_id is not null;
create unique index share_links_collection_key on public.share_links(collection_id) where collection_id is not null;
create index share_links_user_idx on public.share_links(user_id);

alter table public.share_links enable row level security;
create policy share_links_select_own on public.share_links for select using (auth.uid() = user_id);
revoke all on public.share_links from public, anon, authenticated;
grant select on public.share_links to authenticated;

-- The caller's active link for one trip or collection (exactly one of the two ids), or null.
create function public.get_share_link(p_trip uuid, p_collection uuid) returns text
language sql stable set search_path = ''
as $$
  select token from public.share_links
  where user_id = auth.uid()
    and ((p_trip is not null and trip_id = p_trip) or (p_collection is not null and collection_id = p_collection))
  limit 1
$$;

-- Turns the caller's link for one trip or collection on (returns its token) or off (returns null).
create function public.set_share_link(p_trip uuid, p_collection uuid, p_enabled boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_token text;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if num_nonnulls(p_trip, p_collection) <> 1 or p_enabled is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  if p_trip is not null then
    perform 1 from public.trips where id = p_trip and user_id = uid for update;
  else
    perform 1 from public.collections where id = p_collection and user_id = uid for update;
  end if;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;

  if not p_enabled then
    delete from public.share_links where user_id = uid
      and (trip_id = p_trip or collection_id = p_collection);
    return null;
  end if;
  select token into v_token from public.share_links
    where trip_id = p_trip or collection_id = p_collection;
  if v_token is null then
    -- 144 random bits, URL-safe.
    v_token := translate(encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_');
    insert into public.share_links (token, user_id, trip_id, collection_id) values (v_token, uid, p_trip, p_collection);
  end if;
  return v_token;
end $$;

-- Strips a place to its public fields and adds the owner's stop note.
create function public.shared_place(p jsonb, p_note text) returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('name', p->'name', 'category', p->'category', 'address', p->'address',
    'city', p->'city', 'country', p->'country', 'latitude', p->'latitude', 'longitude', p->'longitude', 'note', p_note)
$$;

-- Public read of a shared trip or collection. Returns only what the page shows: no ids, no owner,
-- no trip notes, nothing from other rows. Unknown or turned-off tokens return null.
create function public.get_shared(p_token text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.share_links;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{24,64}$' then return null; end if;
  select * into l from public.share_links where token = p_token;
  if not found then return null; end if;

  if l.trip_id is not null then
    return (
      select jsonb_build_object('kind', 'trip', 'title', t.title, 'destination', t.destination_city,
        'startsOn', t.starts_on, 'endsOn', t.ends_on,
        'days', coalesce((
          select jsonb_agg(jsonb_build_object('number', d.day_number,
            'date', case when t.starts_on is null then null else t.starts_on + (d.day_number - 1) end,
            'places', coalesce((
              select jsonb_agg(public.shared_place(public.place_json(p), tp.note) order by tp.sort_order, tp.created_at)
              from public.trip_places tp join public.places p on p.id = tp.place_id where tp.trip_day_id = d.id), '[]')
          ) order by d.day_number)
          from public.trip_days d where d.trip_id = t.id), '[]'))
      from public.trips t where t.id = l.trip_id and t.user_id = l.user_id);
  end if;
  return (
    select jsonb_build_object('kind', 'collection', 'title', c.title, 'description', c.description,
      'places', coalesce((
        select jsonb_agg(public.shared_place(public.place_json(p), cp.note) order by cp.sort_order, cp.created_at)
        from public.collection_places cp join public.places p on p.id = cp.place_id
        where cp.collection_id = c.id), '[]'))
    from public.collections c where c.id = l.collection_id and c.user_id = l.user_id);
end $$;

revoke execute on function public.get_share_link(uuid, uuid) from public, anon;
grant execute on function public.get_share_link(uuid, uuid) to authenticated;
revoke execute on function public.set_share_link(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_share_link(uuid, uuid, boolean) to authenticated;
revoke execute on function public.shared_place(jsonb, text) from public, anon, authenticated;
revoke execute on function public.get_shared(text) from public;
grant execute on function public.get_shared(text) to anon, authenticated;
