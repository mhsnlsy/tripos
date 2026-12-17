-- Place details: one page per saved place with the user's own note, where it was found
-- (the shared posts it came from, with their picture and the words that named it), and the
-- collections and trips it is in.
--
-- Places are private to the user who saved them (created_by), so the note lives on the place row.
alter table public.places add column note text check (note is null or char_length(note) <= 2000);

-- Runs as the caller: RLS limits every table read here to the caller's own rows.
create function public.get_place(p_id uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select public.place_json(p) || jsonb_build_object(
    'note', p.note,
    'website', p.website_url,
    'collections', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'note', cp.note) order by c.is_favorite desc, c.updated_at desc)
      from public.collection_places cp join public.collections c on c.id = cp.collection_id
      where cp.place_id = p.id and c.user_id = auth.uid()), '[]'),
    'trips', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'days', t.days) order by t.starts_on nulls last, t.title)
      from (select t.id, t.title, t.starts_on, jsonb_agg(distinct d.day_number) as days
            from public.trip_places tp join public.trip_days d on d.id = tp.trip_day_id join public.trips t on t.id = d.trip_id
            where tp.place_id = p.id and t.user_id = auth.uid()
            group by t.id, t.title, t.starts_on) t), '[]'),
    'sources', coalesce((
      select jsonb_agg(s.item order by s.shared_at desc)
      from (select distinct on (src.id) src.created_at as shared_at, jsonb_build_object(
              'id', src.id, 'analysisId', j.id, 'platform', src.platform, 'url', src.source_url,
              'title', src.metadata->>'title', 'author', src.metadata->>'author', 'image', src.metadata->>'image',
              'sharedAt', src.created_at, 'evidence', ac.evidence->0->>'description') as item
            from public.analysis_candidates ac
            join public.analysis_jobs j on j.id = ac.job_id
            join public.sources src on src.id = j.source_id
            where ac.matched_place_id = p.id and ac.user_id = auth.uid() and ac.status = 'confirmed'
            order by src.id, ac.updated_at desc) s), '[]'))
  from public.places p
  where p.id = p_id and p.created_by = auth.uid()
$$;

create function public.edit_place_note(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_note is not null and char_length(p_note) > 2000 then raise exception 'note too long' using errcode = '22023'; end if;
  update public.places set note = nullif(btrim(p_note), ''), updated_at = now()
    where id = p_id and created_by = auth.uid();
  if not found then raise exception 'place not found' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.get_place(uuid) from public, anon;
grant execute on function public.get_place(uuid) to authenticated;
revoke execute on function public.edit_place_note(uuid, text) from public, anon;
grant execute on function public.edit_place_note(uuid, text) to authenticated;
