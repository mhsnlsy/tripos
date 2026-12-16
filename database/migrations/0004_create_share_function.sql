-- Share intake for the deployed Worker, which calls this with the signed-in user's own token.
-- The user id always comes from auth.uid(); callers get no direct INSERT on sources or jobs,
-- and no privileged database credential has to live in Cloudflare.
create function public.create_share(
  p_idempotency_key text,
  p_source_hash text,
  p_platform public.share_platform,
  p_source_url text,
  p_normalized_url text,
  p_shared_text text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_source uuid;
  v_job uuid;
  v_hash text;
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

  insert into public.sources (user_id, platform, source_url, normalized_url, shared_text, source_hash)
    values (uid, p_platform, p_source_url, p_normalized_url, p_shared_text, p_source_hash)
    on conflict (user_id, source_hash) do update set source_hash = excluded.source_hash
    returning id into v_source;
  insert into public.analysis_jobs (user_id, source_id, idempotency_key)
    values (uid, v_source, p_idempotency_key)
    returning id into v_job;
  return jsonb_build_object('kind', 'created', 'id', v_job);
end;
$$;

revoke execute on function public.create_share(text, text, public.share_platform, text, text, text) from public, anon;
grant execute on function public.create_share(text, text, public.share_platform, text, text, text) to authenticated;
