-- What the phone saw while reading a shared link (steps, status codes and sizes, never the post's
-- content), so a link that couldn't be read on someone's phone can be traced afterwards.
-- Additive only: create_share is left as it is, and the notes are added just after it.
alter table public.sources add column if not exists read_notes text
  check (read_notes is null or char_length(read_notes) <= 2000);

create or replace function public.note_share_read(p_analysis uuid, p_notes text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_notes text := nullif(left(coalesce(p_notes, ''), 2000), '');
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if v_notes is null then
    return;
  end if;
  update public.sources s set read_notes = v_notes
    from public.analysis_jobs j
    where j.id = p_analysis and j.user_id = uid and s.id = j.source_id and s.user_id = uid;
end;
$$;

revoke execute on function public.note_share_read(uuid, text) from public, anon;
grant execute on function public.note_share_read(uuid, text) to authenticated;
