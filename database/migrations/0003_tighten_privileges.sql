-- Trigger functions do not need to be callable over the Data API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Supabase's default grants are broader than this app needs. RLS stays the row-level
-- guard; this removes privileges no client should hold at all (TRUNCATE ignores RLS).
revoke all on public.profiles, public.sources, public.analysis_jobs, public.analysis_candidates,
  public.places, public.collections, public.collection_places, public.trips, public.trip_days,
  public.trip_places, public.media_assets, public.subscriptions
  from anon, authenticated;

grant select on public.places to anon, authenticated;
grant select on public.profiles, public.sources, public.analysis_jobs, public.analysis_candidates,
  public.media_assets, public.subscriptions to authenticated;
grant update (display_name, avatar_url, locale, timezone) on public.profiles to authenticated;
grant select, insert, update, delete on public.collections, public.collection_places,
  public.trips, public.trip_days, public.trip_places to authenticated;
