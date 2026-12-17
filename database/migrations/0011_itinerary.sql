-- Daily itinerary: a start time and a length for each stop, moving a stop to another day,
-- and saving a whole day's order at once (for "Best order").

create or replace function public.get_trip(p_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'destination', t.destination_city,
    'startsOn', t.starts_on, 'endsOn', t.ends_on, 'notes', t.notes,
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'number', d.day_number,
        'date', case when t.starts_on is null then null else t.starts_on + (d.day_number - 1) end,
        'places', coalesce((
          select jsonb_agg(public.place_json(p) || jsonb_build_object('itemId', tp.id, 'note', tp.note,
              'startTime', to_char(tp.planned_start_time, 'HH24:MI'), 'minutes', tp.planned_duration_minutes)
            order by tp.sort_order, tp.created_at)
          from public.trip_places tp join public.places p on p.id = tp.place_id where tp.trip_day_id = d.id), '[]')
      ) order by d.day_number)
      from public.trip_days d where d.trip_id = t.id), '[]'))
  from public.trips t where t.id = p_id and t.user_id = auth.uid()
$$;

-- Sets a stop's start time and length (null clears them) and, with p_day, moves it to the end
-- of another day of the same trip.
create function public.plan_trip_place(p_item uuid, p_start time, p_minutes integer, p_day uuid) returns void
language plpgsql set search_path = ''
as $$
declare v_id uuid; v_day uuid; v_place uuid; v_trip uuid;
begin
  select tp.id, tp.trip_day_id, tp.place_id, d.trip_id into v_id, v_day, v_place, v_trip
    from public.trip_places tp
    join public.trip_days d on d.id = tp.trip_day_id join public.trips t on t.id = d.trip_id
    where tp.id = p_item and t.user_id = auth.uid();
  if v_id is null then raise exception 'item not found' using errcode = 'P0002'; end if;
  if p_minutes is not null and p_minutes not between 5 and 1440 then raise exception 'invalid length' using errcode = '22023'; end if;
  if p_day is not null and p_day <> v_day then
    perform 1 from public.trip_days where id = p_day and trip_id = v_trip;
    if not found then raise exception 'day not found' using errcode = 'P0002'; end if;
    perform 1 from public.trip_places where trip_day_id = p_day and place_id = v_place;
    if found then raise exception 'already planned that day' using errcode = '23505'; end if;
    update public.trip_places set trip_day_id = p_day,
      sort_order = coalesce((select max(sort_order) + 1 from public.trip_places where trip_day_id = p_day), 0)
      where id = p_item;
  end if;
  update public.trip_places set planned_start_time = p_start, planned_duration_minutes = p_minutes where id = p_item;
end $$;

-- Saves a day's order. p_items must list every stop of the day exactly once.
create function public.order_trip_day(p_day uuid, p_items uuid[]) returns void
language plpgsql set search_path = ''
as $$
begin
  perform 1 from public.trip_days d join public.trips t on t.id = d.trip_id where d.id = p_day and t.user_id = auth.uid();
  if not found then raise exception 'day not found' using errcode = 'P0002'; end if;
  if cardinality(p_items) <> (select count(*) from public.trip_places where trip_day_id = p_day)
     or cardinality(p_items) <> (select count(distinct x) from unnest(p_items) x)
     or exists (select 1 from unnest(p_items) x where not exists (select 1 from public.trip_places where id = x and trip_day_id = p_day)) then
    raise exception 'order must list every stop of the day once' using errcode = '22023';
  end if;
  update public.trip_places set sort_order = array_position(p_items, id) where trip_day_id = p_day;
end $$;

revoke execute on function public.plan_trip_place(uuid, time, integer, uuid) from public, anon;
grant execute on function public.plan_trip_place(uuid, time, integer, uuid) to authenticated;
revoke execute on function public.order_trip_day(uuid, uuid[]) from public, anon;
grant execute on function public.order_trip_day(uuid, uuid[]) to authenticated;
