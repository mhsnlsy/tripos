-- Daily ceiling on speech-to-text per user. The API calls this with the user's own token before it
-- sends audio to the model; the user id always comes from auth.uid().
create table public.transcription_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  seconds integer not null default 0 check (seconds >= 0),
  requests integer not null default 0 check (requests >= 0),
  primary key (user_id, day)
);
alter table public.transcription_usage enable row level security;
create policy "read own transcription usage" on public.transcription_usage for select to authenticated using (user_id = auth.uid());

create function public.use_transcription(p_seconds integer) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'utc')::date;
  used public.transcription_usage;
begin
  if uid is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if p_seconds is null or p_seconds < 1 or p_seconds > 600 then raise exception 'invalid length' using errcode = '22023'; end if;
  insert into public.transcription_usage (user_id, day) values (uid, today) on conflict do nothing;
  select * into used from public.transcription_usage where user_id = uid and day = today for update;
  -- 30 minutes of audio and 60 videos a day is far more than one person shares, and keeps the free model allowance safe.
  if used.seconds + p_seconds > 1800 or used.requests >= 60 then return false; end if;
  update public.transcription_usage set seconds = seconds + p_seconds, requests = requests + 1 where user_id = uid and day = today;
  return true;
end $$;

revoke execute on function public.use_transcription(integer) from public, anon;
grant execute on function public.use_transcription(integer) to authenticated;
