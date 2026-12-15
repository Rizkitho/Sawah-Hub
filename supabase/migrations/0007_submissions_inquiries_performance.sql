-- ============ Phase 5: daily submissions, inquiries, respond.io performance ============
alter table profiles rename column respond_io_name to respond_agent_name;
create or replace function protect_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() and (
     new.role <> old.role or new.department <> old.department or new.is_active <> old.is_active
     or new.respond_agent_name is distinct from old.respond_agent_name or new.id <> old.id) then
    raise exception 'Only admins can change role, department, status or mapping';
  end if;
  return new;
end $$;
create function profile_dept(uid uuid) returns department language sql stable security definer set search_path = public as $$ select department from profiles where id = uid $$;

create table daily_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  work_date date not null,
  chats_handled int not null default 0 check (chats_handled >= 0),
  sales_added int not null default 0 check (sales_added >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, work_date)
);
alter table daily_submissions enable row level security;
create policy ds_read on daily_submissions for select to authenticated using (
  user_id = auth.uid() or auth_role() in ('admin','management','operations','hr')
  or (auth_role() = 'team_leader' and auth_dept() = profile_dept(user_id)));
create policy ds_insert on daily_submissions for insert to authenticated with check (
  user_id = auth.uid() and auth_role() is not null and work_date between (now() at time zone 'Africa/Cairo')::date - 7 and (now() at time zone 'Africa/Cairo')::date);
create policy ds_update on daily_submissions for update to authenticated using (user_id = auth.uid()) with check (
  user_id = auth.uid() and work_date between (now() at time zone 'Africa/Cairo')::date - 7 and (now() at time zone 'Africa/Cairo')::date);

create table inquiries (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  kind text not null check (kind in ('problem','question')),
  audience text not null check (audience in ('team_leader','management')),
  department department,
  subject text not null check (length(trim(subject)) between 3 and 200),
  body text not null check (length(trim(body)) > 0),
  status text not null default 'open' check (status in ('open','in_progress','resolved')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), resolved_at timestamptz
);
create table inquiry_messages (
  id uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references inquiries(id) on delete cascade,
  author_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  body text not null check (length(trim(body)) > 0), created_at timestamptz not null default now()
);
create index on inquiry_messages(inquiry_id, created_at);
create function can_see_inquiry(iid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from inquiries i where i.id = iid and auth_role() is not null and (
    i.author_id = auth.uid() or auth_role() = 'admin'
    or (i.audience = 'team_leader' and auth_role() = 'team_leader' and auth_dept() = i.department)
    or (i.audience = 'management' and auth_role() = 'management')))
$$;
create function inquiry_before_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin new.department := profile_dept(new.author_id); new.status := 'open'; return new; end $$;
create trigger inquiry_bi before insert on inquiries for each row execute function inquiry_before_insert();
create function inquiry_msg_after_insert() returns trigger language plpgsql security definer set search_path = public as $$
declare i inquiries;
begin
  select * into i from inquiries where id = new.inquiry_id;
  update inquiries set updated_at = now(), status = case when status = 'open' and new.author_id <> i.author_id then 'in_progress' else status end where id = new.inquiry_id;
  return new;
end $$;
create trigger inquiry_msg_ai after insert on inquiry_messages for each row execute function inquiry_msg_after_insert();
alter table inquiries enable row level security; alter table inquiry_messages enable row level security;
create policy inq_read on inquiries for select to authenticated using (author_id = auth.uid() or can_see_inquiry(id));
create policy inq_insert on inquiries for insert to authenticated with check (author_id = auth.uid() and auth_role() is not null);
create policy iqm_read on inquiry_messages for select to authenticated using (author_id = auth.uid() or can_see_inquiry(inquiry_id));
create policy iqm_insert on inquiry_messages for insert to authenticated with check (author_id = auth.uid() and can_see_inquiry(inquiry_id));
-- Responders (the audience) and admins may set any status; the author may only mark resolved or reopen
create function set_inquiry_status(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare i inquiries; responder boolean;
begin
  select * into i from inquiries where id = p_id;
  if not found or not can_see_inquiry(p_id) then raise exception 'Inquiry not found'; end if;
  if p_status not in ('open','in_progress','resolved') then raise exception 'Invalid status'; end if;
  responder := auth_role() = 'admin' or (i.audience = 'team_leader' and auth_role() = 'team_leader') or (i.audience = 'management' and auth_role() = 'management');
  if not responder and not (i.author_id = auth.uid() and p_status in ('resolved','open')) then raise exception 'You cannot set that status'; end if;
  update inquiries set status = p_status, updated_at = now(), resolved_at = case when p_status = 'resolved' then now() end where id = p_id;
end $$;
grant execute on function set_inquiry_status(uuid,text) to authenticated;

create table import_batches (
  id uuid primary key default gen_random_uuid(),
  period_type text not null check (period_type in ('day','week','month','year')),
  period_start date not null, period_end date not null,
  filename text, uploaded_by uuid default auth.uid() references profiles(id) on delete set null,
  row_count int not null default 0, created_at timestamptz not null default now(),
  unique (period_type, period_start)
);
-- The 16 respond.io columns. All durations are stored as seconds; raw keeps the original cell text.
create table respond_metrics (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references import_batches(id) on delete cascade,
  user_name text not null, team text,
  profile_id uuid references profiles(id) on delete set null,
  conversations_assigned int, conversations_closed int, unique_contacts_closed int, messages_sent int, comments int,
  avg_first_response_s numeric, avg_first_assign_first_response_s numeric, avg_response_s numeric, avg_resolution_s numeric,
  avg_first_assign_close_s numeric, avg_last_assign_close_s numeric,
  max_resolution_s numeric, max_first_assign_close_s numeric, max_last_assign_close_s numeric,
  raw jsonb not null default '{}'
);
create index on respond_metrics(batch_id); create index on respond_metrics(profile_id);
create table sla_audit (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  audit_date date not null,
  snoozed_chats int not null default 0 check (snoozed_chats >= 0), improper_chats int not null default 0 check (improper_chats >= 0),
  note text, created_by uuid default auth.uid() references profiles(id) on delete set null, created_at timestamptz not null default now(),
  unique (profile_id, audit_date)
);
alter table import_batches enable row level security; alter table respond_metrics enable row level security; alter table sla_audit enable row level security;
create policy ib_read on import_batches for select to authenticated using (auth_role() is not null);
create policy rm_read on respond_metrics for select to authenticated using (
  auth_role() in ('admin','management','operations','hr') or profile_id = auth.uid()
  or (auth_role() = 'team_leader' and profile_id is not null and auth_dept() = profile_dept(profile_id)));
create policy sla_read on sla_audit for select to authenticated using (
  auth_role() in ('admin','management') or profile_id = auth.uid() or (auth_role() = 'team_leader' and auth_dept() = profile_dept(profile_id)));
create policy sla_write on sla_audit for all to authenticated using (is_admin()) with check (is_admin());

create function commit_respond_import(p_type text, p_start date, p_filename text, p_rows jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare bid uuid; endd date; n int;
begin
  if not is_admin() then raise exception 'Only admins can import'; end if;
  if p_type not in ('day','week','month','year') then raise exception 'Invalid period type'; end if;
  n := coalesce(jsonb_array_length(p_rows), 0);
  if n = 0 or n > 500 then raise exception 'An import must contain 1 to 500 rows'; end if;
  endd := case p_type when 'day' then p_start when 'week' then p_start + 6
          when 'month' then (p_start + interval '1 month' - interval '1 day')::date else (p_start + interval '1 year' - interval '1 day')::date end;
  delete from import_batches where period_type = p_type and period_start = p_start;   -- re-importing a period replaces it
  insert into import_batches(period_type, period_start, period_end, filename, uploaded_by, row_count) values (p_type, p_start, endd, p_filename, auth.uid(), n) returning id into bid;
  insert into respond_metrics(batch_id, user_name, team, profile_id, conversations_assigned, conversations_closed, unique_contacts_closed, messages_sent, comments,
      avg_first_response_s, avg_first_assign_first_response_s, avg_response_s, avg_resolution_s, avg_first_assign_close_s, avg_last_assign_close_s,
      max_resolution_s, max_first_assign_close_s, max_last_assign_close_s, raw)
  select bid, r.user_name, r.team,
    coalesce((select p.id from profiles p where lower(trim(p.respond_agent_name)) = lower(trim(r.user_name)) limit 1),
             (select p.id from profiles p where lower(trim(p.full_name)) = lower(trim(r.user_name)) limit 1)),
    r.conversations_assigned, r.conversations_closed, r.unique_contacts_closed, r.messages_sent, r.comments,
    r.avg_first_response_s, r.avg_first_assign_first_response_s, r.avg_response_s, r.avg_resolution_s, r.avg_first_assign_close_s, r.avg_last_assign_close_s,
    r.max_resolution_s, r.max_first_assign_close_s, r.max_last_assign_close_s, coalesce(r.raw, '{}')
  from jsonb_to_recordset(p_rows) as r(user_name text, team text, conversations_assigned int, conversations_closed int, unique_contacts_closed int, messages_sent int, comments int,
      avg_first_response_s numeric, avg_first_assign_first_response_s numeric, avg_response_s numeric, avg_resolution_s numeric, avg_first_assign_close_s numeric,
      avg_last_assign_close_s numeric, max_resolution_s numeric, max_first_assign_close_s numeric, max_last_assign_close_s numeric, raw jsonb)
  where length(trim(coalesce(r.user_name, ''))) > 0;
  -- optional mentor SLA columns in the same file
  insert into sla_audit(profile_id, audit_date, snoozed_chats, improper_chats, note)
  select m.profile_id, p_start, coalesce(r.snoozed, 0), coalesce(r.improper, 0), r.mentor_note
  from jsonb_to_recordset(p_rows) as r(user_name text, snoozed int, improper int, mentor_note text)
  join respond_metrics m on m.batch_id = bid and lower(trim(m.user_name)) = lower(trim(r.user_name))
  where m.profile_id is not null and (r.snoozed is not null or r.improper is not null or r.mentor_note is not null)
  on conflict (profile_id, audit_date) do update set snoozed_chats = excluded.snoozed_chats, improper_chats = excluded.improper_chats, note = coalesce(excluded.note, sla_audit.note);
  perform log_event('respond_import', jsonb_build_object('period', p_type, 'start', p_start, 'file', p_filename, 'rows', n));
  return bid;
end $$;
revoke all on function commit_respond_import(text,date,text,jsonb) from public, anon; grant execute on function commit_respond_import(text,date,text,jsonb) to authenticated;
alter publication supabase_realtime add table inquiries, inquiry_messages;
