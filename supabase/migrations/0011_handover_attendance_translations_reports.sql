-- ============ Final update: visa handover with appointments, visa role cleanup, clock-in, translations cache, reporting ============
-- Run AFTER 0010_visa_handover_statuses.sql has finished.

-- ---------- 1. Visa team = Visa agents + Visa manager only (no visa team leader) ----------
-- Any existing visa-department team leader becomes a visa agent. The admin can promote them to visa_manager.
do $$ declare r record; begin
  for r in select id, full_name from profiles where role = 'team_leader' and department = 'visa' loop
    update profiles set role = 'agent' where id = r.id;
    insert into audit_log(actor_id, action, details) values (null, 'visa_team_leader_removed', jsonb_build_object('profile', r.id, 'name', r.full_name, 'new_role', 'agent'));
  end loop;
end $$;
alter table profiles add constraint profiles_no_visa_team_leader check (not (role = 'team_leader' and department = 'visa'));

-- The Visa manager leads the visa department for shifts, breaks and swaps (in place of a team leader)
create or replace function leads_dept(d department) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((auth_role() = 'team_leader' and auth_dept() = d and d <> 'visa') or (auth_role() = 'visa_manager' and d = 'visa'), false) $$;
create or replace function can_manage_shift(d department) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() in ('admin','operations') or leads_dept(d), false) $$;

drop policy br_read on break_requests;
create policy br_read on break_requests for select to authenticated using (
  requester_id = auth.uid() or auth_role() in ('admin','management','operations','hr') or leads_dept(department));
drop policy swap_read on shift_swaps;
create policy swap_read on shift_swaps for select to authenticated using (
  requester_id = auth.uid() or target_id = auth.uid() or auth_role() in ('admin','operations')
  or leads_dept((select department from shifts where id = requester_shift_id)));

create or replace function decide_break(p_id uuid, p_approve boolean, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare r break_requests; s shifts;
begin
  select * into r from break_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'This request is no longer pending'; end if;
  if not (auth_role() = 'admin' or (leads_dept(r.department) and is_on_shift(auth.uid()))) then
    raise exception 'Only the team leader (or Visa manager for visa) currently in shift for this department can decide'; end if;
  if r.requester_id = auth.uid() then raise exception 'You cannot approve your own break'; end if;
  select * into s from shifts where id = r.shift_id;
  if p_approve then
    if now() >= s.end_at then raise exception 'The agent''s shift has already ended'; end if;
    update break_requests set status = 'approved', decided_by = auth.uid(), decided_at = now(), started_at = now(), decision_note = p_note where id = p_id;
  else
    update break_requests set status = 'denied', decided_by = auth.uid(), decided_at = now(), decision_note = p_note where id = p_id;
  end if;
  perform log_event(case when p_approve then 'break_approved' else 'break_denied' end, jsonb_build_object('break', p_id, 'requester', r.requester_id));
end $$;

create or replace function leader_swap_decision(p_id uuid, p_approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare w shift_swaps; d department;
begin
  select * into w from shift_swaps where id = p_id for update;
  if not found or w.status <> 'awaiting_leader' then raise exception 'This swap is not waiting for sign-off'; end if;
  select department into d from shifts where id = w.requester_shift_id;
  if not (auth_role() = 'admin' or leads_dept(d)) then raise exception 'Only a team leader of this department can sign off'; end if;
  if p_approve then update shift_swaps set decided_by = auth.uid() where id = p_id; perform _swap_execute(p_id);
  else update shift_swaps set status = 'rejected', decided_by = auth.uid(), updated_at = now() where id = p_id;
    perform log_event('shift_swap_rejected', jsonb_build_object('swap', p_id)); end if;
end $$;

-- ---------- 2. Visa handover: appointment booking, return to the submitting Sales agent, Client Notified ----------
alter table visa_cases
  add column submitted_by uuid references profiles(id),
  add column claimed_at timestamptz,
  add column appointment_at timestamptz,
  add column appointment_ref text,
  add column appointment_notes text,
  add column booked_by uuid references profiles(id),
  add column booked_at timestamptz,
  add column client_notified_at timestamptz,
  add column client_notified_by uuid references profiles(id);
update visa_cases set submitted_by = created_by where submitted_at is not null and submitted_by is null;
create index on visa_cases(status); create index on visa_cases(submitted_by);

-- SLA thresholds for the highlights (hours / days). Editable by the admin.
insert into app_settings(key, value) values ('visa_sla', '{"unbooked_amber_hours":24,"unbooked_red_hours":48,"travel_red_days":7,"notify_amber_hours":4,"notify_red_appointment_hours":48}')
on conflict (key) do nothing;
insert into app_settings(key, value) values ('late_grace_minutes', '5') on conflict (key) do nothing;

create or replace function submit_to_visa(p_case uuid, p_missing_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c visa_cases; m int;
begin
  select * into c from visa_cases where id = p_case;
  if not found or not _sales_can_edit(c) then raise exception 'You cannot submit this case'; end if;
  select count(*) into m from visa_case_items where case_id = p_case and mandatory and not sales_done;
  if m > 0 and length(trim(coalesce(p_missing_note,''))) < 5 then raise exception '% required item(s) not collected: add a note to flag them', m; end if;
  update visa_cases set status = 'submitted', returned_to = null, submitted_at = now(), updated_at = now(),
    submitted_by = auth.uid(), missing_note = nullif(trim(coalesce(p_missing_note,'')), '') where id = p_case;
  perform _case_log(p_case, 'submitted_to_visa', case when m > 0 then 'Missing items flagged: ' || trim(p_missing_note) else 'All required items collected' end);
end $$;

create or replace function claim_case(p_case uuid) returns void language plpgsql security definer set search_path = public as $$
declare c visa_cases;
begin
  select * into c from visa_cases where id = p_case;
  if not found or c.status <> 'submitted' or not (is_visa_team() or auth_role() = 'admin') then raise exception 'You cannot start this case'; end if;
  update visa_cases set status = 'processing', assigned_visa = auth.uid(), claimed_at = coalesce(claimed_at, now()), updated_at = now() where id = p_case;
  perform _case_log(p_case, 'visa_processing_started', '');
end $$;

-- Finishing now books the appointment. The completion lock still lives here: every mandatory item must be verified.
-- Appointment date and time are entered in Kuwait time (the client attends in Kuwait).
drop function finish_visa_application(uuid);
create function finish_visa_application(p_case uuid, p_date date, p_time time, p_ref text default null, p_notes text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c visa_cases; m int; appt timestamptz;
begin
  select * into c from visa_cases where id = p_case;
  if not found or not _visa_can_edit(c) then raise exception 'You cannot finish this case'; end if;
  select count(*) into m from visa_case_items where case_id = p_case and mandatory and not visa_done;
  if m > 0 then raise exception '% mandatory item(s) are not verified yet', m; end if;
  if p_date is null or p_time is null then raise exception 'Enter the booked appointment date and time'; end if;
  appt := (p_date + p_time) at time zone 'Asia/Kuwait';
  update visa_cases set status = 'booked', returned_to = null, appointment_at = appt,
    appointment_ref = nullif(trim(coalesce(p_ref,'')), ''), appointment_notes = nullif(trim(coalesce(p_notes,'')), ''),
    booked_by = auth.uid(), booked_at = now(), client_notified_at = null, client_notified_by = null,
    reviewed_by = null, reviewed_at = null, updated_at = now() where id = p_case;
  perform _case_log(p_case, 'appointment_booked', to_char(p_date + p_time, 'DD Mon YYYY HH24:MI') || ' (Kuwait time)'
    || coalesce(', ref ' || nullif(trim(p_ref), ''), '') || coalesce('. ' || nullif(trim(p_notes), ''), ''));
  perform _case_log(p_case, 'returned_to_sales_agent', coalesce((select full_name from profiles where id = coalesce(c.submitted_by, c.created_by)), ''));
end $$;

-- Only the Sales agent who submitted the request (or an admin) confirms the client was told
create function mark_client_notified(p_case uuid) returns void language plpgsql security definer set search_path = public as $$
declare c visa_cases;
begin
  select * into c from visa_cases where id = p_case;
  if not found or c.status <> 'booked' then raise exception 'This case has no booked appointment waiting for notification'; end if;
  if not (coalesce(c.submitted_by, c.created_by) = auth.uid() or is_admin()) then raise exception 'Only the Sales agent who submitted this request can confirm'; end if;
  update visa_cases set status = 'client_notified', client_notified_at = now(), client_notified_by = auth.uid(), updated_at = now() where id = p_case;
  perform _case_log(p_case, 'client_notified', 'Client informed of the appointment');
end $$;

-- Visa manager quality check: verify (sign off) or send back. Works on booked/notified cases and on legacy pending_review ones.
create or replace function review_case(p_case uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c visa_cases;
begin
  select * into c from visa_cases where id = p_case;
  if not found or c.status not in ('pending_review','booked','client_notified') or auth_role() not in ('visa_manager','admin') then raise exception 'You cannot review this case'; end if;
  if p_decision = 'approve' then
    update visa_cases set status = case when c.status = 'pending_review' then 'approved'::case_status else c.status end,
      reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(trim(coalesce(p_note,'')), ''), updated_at = now() where id = p_case;
    perform _case_log(p_case, 'approved_signed_off', coalesce(p_note,''));
  elsif p_decision in ('return_visa','return_sales') then
    if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Add correction notes when returning a case'; end if;
    update visa_cases set status = 'returned', returned_to = case when p_decision = 'return_visa' then 'visa' else 'sales' end,
      review_note = trim(p_note), updated_at = now() where id = p_case;
    perform _case_log(p_case, p_decision, trim(p_note));
  else raise exception 'Invalid decision'; end if;
end $$;

revoke all on function finish_visa_application(uuid,date,time,text,text), mark_client_notified(uuid) from public, anon;
grant execute on function finish_visa_application(uuid,date,time,text,text), mark_client_notified(uuid) to authenticated;
alter publication supabase_realtime add table visa_cases;

-- ---------- 3. Templates: Kuwaiti visa sheet fields ----------
alter table visa_requirements
  add column region text not null default 'other' check (region in ('schengen','gulf','other')),
  add column availability text not null default 'available' check (availability in ('available','visa_free','embassy_only','suspended')),
  add column appointment_fee text not null default '',
  add column embassy_fee text not null default '',
  add column submission_centre text not null default '';

-- ---------- 4. Clock-in, punctuality and live "running late" ----------
create table attendance (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null unique references shifts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  clocked_in_at timestamptz not null default now(),
  clocked_out_at timestamptz,
  late_minutes int not null default 0,
  punctuality text not null check (punctuality in ('on_time','late')),
  created_at timestamptz not null default now()
);
create index on attendance(user_id, clocked_in_at);
alter table attendance enable row level security;
create policy att_read on attendance for select to authenticated using (
  user_id = auth.uid() or auth_role() in ('admin','management','operations','hr') or leads_dept(profile_dept(user_id)));
-- no direct writes: clock_in() / clock_out()

-- Clock in for the shift that is running now, or starts within the next 60 minutes
create function clock_in() returns uuid language plpgsql security definer set search_path = public as $$
declare s shifts; aid uuid; late int; grace int;
begin
  if auth_role() is null then raise exception 'No access'; end if;
  select * into s from shifts where user_id = auth.uid() and now() >= start_at - interval '60 minutes' and now() < end_at order by start_at limit 1;
  if not found then raise exception 'You have no shift right now to clock in to'; end if;
  if exists (select 1 from attendance where shift_id = s.id) then raise exception 'You already clocked in for this shift'; end if;
  grace := coalesce((select (value #>> '{}')::int from app_settings where key = 'late_grace_minutes'), 5);
  late := greatest(0, floor(extract(epoch from (now() - s.start_at)) / 60))::int;
  insert into attendance(shift_id, user_id, late_minutes, punctuality) values (s.id, auth.uid(), late, case when late > grace then 'late' else 'on_time' end) returning id into aid;
  perform log_event('clock_in', jsonb_build_object('shift', s.id, 'late_minutes', late));
  return aid;
end $$;
create function clock_out() returns void language plpgsql security definer set search_path = public as $$
declare a attendance;
begin
  select * into a from attendance where user_id = auth.uid() and clocked_out_at is null order by clocked_in_at desc limit 1;
  if not found then raise exception 'You are not clocked in'; end if;
  update attendance set clocked_out_at = now() where id = a.id;
  perform log_event('clock_out', jsonb_build_object('shift', a.shift_id));
end $$;
-- Live roster: clock-in state for shifts around now, visible to everyone who can see the roster
-- (only these fields, only shifts from the last 12 hours to the next 24).
create function live_attendance() returns table(shift_id uuid, user_id uuid, clocked_in_at timestamptz, clocked_out_at timestamptz, late_minutes int, punctuality text)
language sql stable security definer set search_path = public as $$
  select a.shift_id, a.user_id, a.clocked_in_at, a.clocked_out_at, a.late_minutes, a.punctuality
  from attendance a join shifts s on s.id = a.shift_id
  where auth_role() is not null and s.end_at > now() - interval '12 hours' and s.start_at < now() + interval '24 hours'
$$;
revoke all on function clock_in(), clock_out(), leads_dept(department), live_attendance() from public, anon;
grant execute on function clock_in(), clock_out(), leads_dept(department), live_attendance() to authenticated;
alter publication supabase_realtime add table attendance;

-- ---------- 5. Egyptian Arabic translation cache (written and read only by the server with the service role) ----------
create table ai_translations (
  cache_key text primary key,              -- sha256 of source type + id + content
  source_type text not null, source_id text not null,
  translated text not null, model text not null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table ai_translations enable row level security;
-- no policies: only the server route reads and writes, after checking the user can read the source

-- ---------- 6. respond.io activity log (for the admin's clock-in cross-check) ----------
create table respond_activity (
  id uuid primary key default gen_random_uuid(),
  activity_date date not null,
  user_name text not null,
  profile_id uuid references profiles(id) on delete set null,
  first_activity_at timestamptz, last_activity_at timestamptz,
  filename text, uploaded_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index respond_activity_uniq on respond_activity (activity_date, lower(trim(user_name)));
alter table respond_activity enable row level security;
create policy ra_admin on respond_activity for all to authenticated using (is_admin()) with check (is_admin());

-- Importing the same date again replaces that day
create function commit_respond_activity(p_date date, p_filename text, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'Only admins can import'; end if;
  n := coalesce(jsonb_array_length(p_rows), 0);
  if n = 0 or n > 1000 then raise exception 'An import must contain 1 to 1000 rows'; end if;
  delete from respond_activity where activity_date = p_date;
  insert into respond_activity(activity_date, user_name, profile_id, first_activity_at, last_activity_at, filename)
  select p_date, trim(r.user_name),
    coalesce((select p.id from profiles p where lower(trim(p.respond_agent_name)) = lower(trim(r.user_name)) limit 1),
             (select p.id from profiles p where lower(trim(p.full_name)) = lower(trim(r.user_name)) limit 1)),
    r.first_activity_at, r.last_activity_at, p_filename
  from jsonb_to_recordset(p_rows) as r(user_name text, first_activity_at timestamptz, last_activity_at timestamptz)
  where length(trim(coalesce(r.user_name,''))) > 0
  on conflict (activity_date, lower(trim(user_name))) do update set first_activity_at = excluded.first_activity_at, last_activity_at = excluded.last_activity_at;
  get diagnostics n = row_count;
  perform log_event('respond_activity_import', jsonb_build_object('date', p_date, 'file', p_filename, 'rows', n));
  return n;
end $$;
revoke all on function commit_respond_activity(date,text,jsonb) from public, anon; grant execute on function commit_respond_activity(date,text,jsonb) to authenticated;

-- Admin report exports are audit-logged through log_event('admin_report_export', ...)
