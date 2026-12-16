-- The admin's respond.io report keeps every column respond.io exports, not only the 3 required ones.
alter table daily_conversation_reports
  add column if not exists team text,
  add column if not exists conversations_closed int,
  add column if not exists unique_contacts_closed int,
  add column if not exists messages_sent int,
  add column if not exists avg_first_response_s numeric,
  add column if not exists avg_response_s numeric,
  add column if not exists avg_resolution_s numeric,
  add column if not exists avg_first_assign_close_s numeric,
  add column if not exists avg_last_assign_close_s numeric,
  add column if not exists max_resolution_s numeric,
  add column if not exists max_first_assign_close_s numeric,
  add column if not exists max_last_assign_close_s numeric,
  add column if not exists source text not null default 'file' check (source in ('file','google_sheet','pasted'));

create or replace function commit_daily_report(p_date date, p_filename text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int; saved int;
begin
  if not is_admin() then raise exception 'Only the admin can add the daily conversation report'; end if;
  n := coalesce(jsonb_array_length(p_rows), 0);
  if n = 0 or n > 500 then raise exception 'A report must contain 1 to 500 rows'; end if;
  delete from daily_conversation_reports where report_date = p_date;
  insert into daily_conversation_reports(report_date, user_name, profile_id, conversations_assigned, avg_first_assign_first_response_s, comment, filename,
    team, conversations_closed, unique_contacts_closed, messages_sent, avg_first_response_s, avg_response_s, avg_resolution_s,
    avg_first_assign_close_s, avg_last_assign_close_s, max_resolution_s, max_first_assign_close_s, max_last_assign_close_s, source)
  select distinct on (lower(trim(r.user_name))) p_date, trim(r.user_name),
    coalesce((select p.id from profiles p where lower(trim(p.respond_agent_name)) = lower(trim(r.user_name)) limit 1),
             (select p.id from profiles p where lower(trim(p.full_name)) = lower(trim(r.user_name)) limit 1)),
    r.conversations_assigned, r.avg_first_assign_first_response_s, nullif(trim(coalesce(r.comment, '')), ''), left(p_filename, 200),
    nullif(trim(coalesce(r.team, '')), ''), r.conversations_closed, r.unique_contacts_closed, r.messages_sent, r.avg_first_response_s,
    r.avg_response_s, r.avg_resolution_s, r.avg_first_assign_close_s, r.avg_last_assign_close_s, r.max_resolution_s,
    r.max_first_assign_close_s, r.max_last_assign_close_s,
    case when p_filename like 'Google Sheet%' then 'google_sheet' when p_filename = 'Pasted text' then 'pasted' else 'file' end
  from jsonb_to_recordset(p_rows) as r(user_name text, conversations_assigned int, avg_first_assign_first_response_s numeric, comment text,
    team text, conversations_closed int, unique_contacts_closed int, messages_sent int, avg_first_response_s numeric, avg_response_s numeric,
    avg_resolution_s numeric, avg_first_assign_close_s numeric, avg_last_assign_close_s numeric, max_resolution_s numeric,
    max_first_assign_close_s numeric, max_last_assign_close_s numeric)
  where length(trim(coalesce(r.user_name, ''))) > 0
  order by lower(trim(r.user_name));
  get diagnostics saved = row_count;
  perform log_event('daily_report_import', jsonb_build_object('date', p_date, 'file', p_filename, 'rows', saved));
  return saved;
end $$;
revoke all on function commit_daily_report(date,text,jsonb) from public, anon; grant execute on function commit_daily_report(date,text,jsonb) to authenticated;
