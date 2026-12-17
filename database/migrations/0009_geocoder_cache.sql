-- Place search at scale: a shared cache of geocoder answers and one request gap for every user together.
-- The public OpenStreetMap Nominatim service allows at most one request per second per application,
-- summed across all of its users, and asks apps to cache answers. A per-request pause can't enforce that
-- once two people search at once, so the API reserves a slot here before each call.
--
-- Only the API may use these functions: each one takes a secret that is held as a Cloudflare secret
-- (GEOCODER_SECRET) and checked against the hash in geocoder.settings. A wrong or missing secret is
-- refused (42501); the API then searches without the cache, as it did before.
create schema if not exists geocoder;
revoke all on schema geocoder from public, anon, authenticated;

create table geocoder.settings (
  id boolean primary key default true check (id),
  secret_sha256 text not null
);

create table geocoder.cache (
  query text primary key check (length(query) between 1 and 300),
  results jsonb not null check (jsonb_typeof(results) = 'array'),
  fetched_at timestamptz not null default now(),
  hits integer not null default 0
);

create table geocoder.providers (
  provider text primary key,
  next_at timestamptz not null default now(),
  blocked_until timestamptz,
  calls bigint not null default 0
);
insert into geocoder.providers (provider) values ('nominatim'), ('photon');
alter table geocoder.settings enable row level security;
alter table geocoder.cache enable row level security;
alter table geocoder.providers enable row level security;

create function geocoder.check_secret(p_secret text) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_secret is null or length(p_secret) < 32 or not exists (
    select 1 from geocoder.settings s where s.secret_sha256 = encode(extensions.digest(p_secret, 'sha256'), 'hex')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;
revoke execute on function geocoder.check_secret(text) from public;

-- A cached answer, or null. Answers with places stay for 30 days, empty answers for one day.
create function public.geocoder_cache_get(p_secret text, p_query text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare found jsonb;
begin
  perform geocoder.check_secret(p_secret);
  update geocoder.cache c set hits = c.hits + 1
  where c.query = p_query
    and c.fetched_at > now() - case when jsonb_array_length(c.results) = 0 then interval '1 day' else interval '30 days' end
  returning c.results into found;
  return found;
end $$;

create function public.geocoder_cache_put(p_secret text, p_query text, p_results jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform geocoder.check_secret(p_secret);
  if p_query is null or length(p_query) not between 1 and 300 or jsonb_typeof(p_results) is distinct from 'array'
     or jsonb_array_length(p_results) > 10 or length(p_results::text) > 20000 then
    raise exception 'invalid cache entry' using errcode = '22023';
  end if;
  insert into geocoder.cache (query, results) values (p_query, p_results)
  on conflict (query) do update set results = excluded.results, fetched_at = now();
  -- Now and then drop answers nobody can use any more.
  if random() < 0.01 then delete from geocoder.cache where fetched_at < now() - interval '60 days'; end if;
end $$;

-- Reserves the next free moment to call a provider, at least p_gap_ms after the one before.
-- Returns how many milliseconds to wait first, or -1 when the provider is paused after refusing us
-- or the wait would be longer than p_max_wait_ms (then nothing is reserved).
create function public.geocoder_take_slot(p_secret text, p_provider text, p_gap_ms integer, p_max_wait_ms integer) returns integer
language plpgsql security definer set search_path = ''
as $$
declare slot timestamptz;
begin
  perform geocoder.check_secret(p_secret);
  if p_gap_ms not between 0 and 60000 or p_max_wait_ms not between 0 and 60000 then
    raise exception 'invalid gap' using errcode = '22023';
  end if;
  update geocoder.providers p
  set next_at = greatest(now(), p.next_at) + make_interval(secs => p_gap_ms / 1000.0), calls = p.calls + 1
  where p.provider = p_provider
    and (p.blocked_until is null or p.blocked_until < now())
    and greatest(now(), p.next_at) <= now() + make_interval(secs => p_max_wait_ms / 1000.0)
  returning p.next_at - make_interval(secs => p_gap_ms / 1000.0) into slot;
  if slot is null then return -1; end if;
  return greatest(0, ceil(extract(epoch from (slot - now())) * 1000))::integer;
end $$;

-- Pauses a provider for everyone after it refused a request (HTTP 403 or 429), at most for an hour.
create function public.geocoder_pause(p_secret text, p_provider text, p_seconds integer) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform geocoder.check_secret(p_secret);
  update geocoder.providers set blocked_until = now() + make_interval(secs => least(greatest(p_seconds, 1), 3600))
  where provider = p_provider;
end $$;

revoke execute on function public.geocoder_cache_get(text, text), public.geocoder_cache_put(text, text, jsonb),
  public.geocoder_take_slot(text, text, integer, integer), public.geocoder_pause(text, text, integer) from public;
grant execute on function public.geocoder_cache_get(text, text), public.geocoder_cache_put(text, text, jsonb),
  public.geocoder_take_slot(text, text, integer, integer), public.geocoder_pause(text, text, integer) to anon, authenticated;
