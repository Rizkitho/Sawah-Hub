-- ============ Admin-only daily conversation report (compared with the sales team's daily submissions) ============
create table daily_conversation_reports (
  id uuid primary key default gen_random_uuid(),
  report_date date not null,
  user_name text not null,
  profile_id uuid references profiles(id) on delete set null,
  conversations_assigned int check (conversations_assigned >= 0),
  avg_first_assign_first_response_s numeric check (avg_first_assign_first_response_s >= 0),
  comment text,
  filename text,
  uploaded_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index dcr_unique on daily_conversation_reports (report_date, lower(trim(user_name)));
create index on daily_conversation_reports (report_date);
alter table daily_conversation_reports enable row level security;
-- Private to the admin: nobody else can read or write it
create policy dcr_admin on daily_conversation_reports for all to authenticated using (is_admin()) with check (is_admin());

-- Importing the same date again replaces that day's report
create function commit_daily_report(p_date date, p_filename text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int; saved int;
begin
  if not is_admin() then raise exception 'Only the admin can add the daily conversation report'; end if;
  n := coalesce(jsonb_array_length(p_rows), 0);
  if n = 0 or n > 500 then raise exception 'A report must contain 1 to 500 rows'; end if;
  delete from daily_conversation_reports where report_date = p_date;
  insert into daily_conversation_reports(report_date, user_name, profile_id, conversations_assigned, avg_first_assign_first_response_s, comment, filename)
  select distinct on (lower(trim(r.user_name))) p_date, trim(r.user_name),
    coalesce((select p.id from profiles p where lower(trim(p.respond_agent_name)) = lower(trim(r.user_name)) limit 1),
             (select p.id from profiles p where lower(trim(p.full_name)) = lower(trim(r.user_name)) limit 1)),
    r.conversations_assigned, r.avg_first_assign_first_response_s, nullif(trim(coalesce(r.comment, '')), ''), p_filename
  from jsonb_to_recordset(p_rows) as r(user_name text, conversations_assigned int, avg_first_assign_first_response_s numeric, comment text)
  where length(trim(coalesce(r.user_name, ''))) > 0
  order by lower(trim(r.user_name));
  get diagnostics saved = row_count;
  perform log_event('daily_report_import', jsonb_build_object('date', p_date, 'file', p_filename, 'rows', saved));
  return saved;
end $$;
revoke all on function commit_daily_report(date,text,jsonb) from public, anon; grant execute on function commit_daily_report(date,text,jsonb) to authenticated;
