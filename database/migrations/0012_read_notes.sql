-- What the phone saw while reading a shared link (steps, status codes and sizes, never the post's
-- content), so a link that couldn't be read on someone's phone can be traced afterwards.
alter table public.sources add column if not exists read_notes text
  check (read_notes is null or char_length(read_notes) <= 2000);

drop function if exists public.create_share(text, text, public.share_platform, text, text, text);

create function public.create_share(
  p_idempotency_key text,
  p_source_hash text,
  p_platform public.share_platform,
  p_source_url text,
  p_normalized_url text,
  p_shared_text text,
  p_read_notes text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_source uuid;
  v_job uuid;
  v_hash text;
  v_notes text := nullif(left(coalesce(p_read_notes, ''), 2000), '');
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if char_length(coalesce(p_idempotency_key, '')) not between 8 and 128
     or p_source_hash is null or p_source_hash !~ '^[0-9a-f]{64}$'
     or (p_source_url is null and p_shared_text is null)
     or (p_source_url is not null and (p_source_url !~ '^https://' or char_length(p_source_url) > 2048))
     or char_length(coalesce(p_normalized_url, '')) > 2048
     or char_length(coalesce(p_shared_text, '')) > 10000 then
    raise exception 'invalid share' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || p_idempotency_key, 0));

  select j.id, s.source_hash into v_job, v_hash
    from public.analysis_jobs j join public.sources s on s.id = j.source_id
    where j.user_id = uid and j.idempotency_key = p_idempotency_key;
  if found then
    if v_hash <> p_source_hash then
      return jsonb_build_object('kind', 'conflict');
    end if;
    return jsonb_build_object('kind', 'reused', 'id', v_job);
  end if;

  insert into public.sources (user_id, platform, source_url, normalized_url, shared_text, source_hash, read_notes)
    values (uid, p_platform, p_source_url, p_normalized_url, p_shared_text, p_source_hash, v_notes)
    on conflict (user_id, source_hash) do update
      set source_hash = excluded.source_hash, read_notes = coalesce(excluded.read_notes, public.sources.read_notes)
    returning id into v_source;
  insert into public.analysis_jobs (user_id, source_id, idempotency_key)
    values (uid, v_source, p_idempotency_key)
    returning id into v_job;
  return jsonb_build_object('kind', 'created', 'id', v_job);
end;
$$;

revoke execute on function public.create_share(text, text, public.share_platform, text, text, text, text) from public, anon;
grant execute on function public.create_share(text, text, public.share_platform, text, text, text, text) to authenticated;
