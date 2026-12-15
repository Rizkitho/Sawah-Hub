-- Sample data for the user manual screenshots (prototype only).
-- Past week of shifts with clock-ins, a tonight shift for Sara, respond.io metrics, an SLA audit,
-- a daily conversation report, inquiries, breaks and daily submissions.
-- Remove: rows whose text says "(sample)" or created by this file's dates, see the bottom.
do $$
declare
  p record; d date; i int := 0; sid uuid; late int;
  admin uuid := (select id from profiles where full_name = 'Mohamed Rizk');
  laila uuid := (select id from profiles where full_name = 'Laila Sales Lead');
  sara uuid := (select id from profiles where full_name = 'Sara Sales Agent');
  karim uuid := (select id from profiles where full_name = 'Karim Sales Agent');
  victor uuid := (select id from profiles where full_name = 'Victor Visa Agent');
  nour uuid := (select id from profiles where full_name = 'Nour Visa Agent');
  yasmin uuid := (select id from profiles where full_name = 'Yasmin Visa Supervisor');
  b uuid; q uuid;
begin
  -- 1. past 7 days: morning shifts for the sales and visa teams, with clock-ins
  for d in select generate_series(current_date - 7, current_date - 1, interval '1 day')::date loop
    for p in select id, department from profiles where full_name in ('Sara Sales Agent','Karim Sales Agent','Laila Sales Lead','Victor Visa Agent','Nour Visa Agent','Yasmin Visa Supervisor') loop
      if exists (select 1 from shifts where user_id = p.id and shift_date = d) then continue; end if;
      insert into shifts(user_id, department, shift_date, shift_label, start_time, end_time, created_by)
        values (p.id, p.department, d, 'Morning', '09:00', '17:00', admin) returning id into sid;
      i := i + 1;
      if i % 9 = 0 then continue; end if;                       -- some shifts with no clock-in
      late := case when i % 5 = 0 then 12 + (i % 20) else 0 end; -- some late arrivals
      insert into attendance(shift_id, user_id, clocked_in_at, clocked_out_at, late_minutes, punctuality)
        select sid, p.id, s.start_at + make_interval(mins => late - 3), s.end_at + interval '4 min', late, case when late > 5 then 'late' else 'on_time' end
        from shifts s where s.id = sid;
    end loop;
  end loop;

  -- 2. tonight: a shift for Sara and Victor that covers the current time (for the Clock In screenshots)
  if not exists (select 1 from shifts where user_id = sara and start_at <= now() and end_at > now()) then
    insert into shifts(user_id, department, shift_date, shift_label, start_time, end_time, created_by)
      values (sara, 'sales', (now() at time zone 'Africa/Cairo')::date - 1, 'Night', '23:00', '07:00', admin);
  end if;
  if not exists (select 1 from shifts where user_id = victor and start_at <= now() and end_at > now()) then
    insert into shifts(user_id, department, shift_date, shift_label, start_time, end_time, created_by)
      values (victor, 'visa', (now() at time zone 'Africa/Cairo')::date - 1, 'Night', '23:00', '07:00', admin);
  end if;

  -- 3. respond.io weekly reports: last week and the week before, so Performance can compare
  for d in select (date_trunc('week', current_date)::date - 7 * k) from generate_series(1, 2) k loop
    if exists (select 1 from import_batches where period_type = 'week' and period_start = d) then continue; end if;
    insert into import_batches(period_type, period_start, period_end, filename, uploaded_by, row_count)
      values ('week', d, d + 6, 'respond-week-sample.xlsx', admin, 3) returning id into b;
    insert into respond_metrics(batch_id, user_name, team, profile_id, conversations_assigned, conversations_closed, unique_contacts_closed, messages_sent, comments,
      avg_first_response_s, avg_first_assign_first_response_s, avg_response_s, avg_resolution_s, avg_first_assign_close_s, avg_last_assign_close_s, max_resolution_s, max_first_assign_close_s, max_last_assign_close_s)
    values
      (b, 'Sara Sales Agent',  'Sales', sara,  212 - (d - current_date) % 9, 190, 171, 1630, 12, 95 + (d - current_date) % 7, 110, 240, 5400, 6100, 4200, 86000, 90000, 70000),
      (b, 'Karim Sales Agent', 'Sales', karim, 188, 161, 150, 1390, 8, 140, 160, 300, 7200, 7900, 5100, 99000, 101000, 88000),
      (b, 'Laila Sales Lead',  'Sales', laila, 64, 60, 58, 520, 30, 70, 80, 180, 3600, 4000, 3000, 40000, 42000, 36000);
  end loop;

  -- 4. SLA audit and the daily conversation report for yesterday
  if not exists (select 1 from sla_audit where audit_date = current_date - 1) then
    insert into sla_audit(profile_id, audit_date, snoozed_chats, improper_chats, note, created_by) values
      (karim, current_date - 1, 3, 1, 'Two chats left snoozed overnight. Close or hand over before the shift ends. (sample)', admin),
      (sara,  current_date - 1, 0, 1, 'One price quoted without the embassy fee. Always quote both fees. (sample)', admin);
  end if;
  if not exists (select 1 from daily_conversation_reports where report_date = current_date - 1) then
    insert into daily_conversation_reports(report_date, user_name, profile_id, conversations_assigned, avg_first_assign_first_response_s, comment, filename, uploaded_by) values
      (current_date - 1, 'Sara Sales Agent', sara, 34, 85, 'Good pace (sample)', 'daily-sample.xlsx', admin),
      (current_date - 1, 'Karim Sales Agent', karim, 29, 150, 'Slow first replies after 3 pm (sample)', 'daily-sample.xlsx', admin),
      (current_date - 1, 'Laila Sales Lead', laila, 9, 60, null, 'daily-sample.xlsx', admin);
  end if;
  insert into daily_submissions(user_id, work_date, chats_handled, sales_added, notes)
    select u, current_date - k, 25 + (k * 3) % 11, 3 + k % 4, case when k = 1 then 'Busy afternoon, many Schengen questions (sample)' else '' end
    from unnest(array[sara, karim]) u, generate_series(1, 5) k
  on conflict do nothing;

  -- 5. inquiries with replies
  if not exists (select 1 from inquiries where subject like '%(sample)%') then
    insert into inquiries(author_id, kind, audience, department, subject, body, status)
      values (karim, 'problem', 'team_leader', 'sales', 'respond.io keeps logging me out (sample)', 'Since this morning respond.io logs me out every 20 minutes and I lose the chat I was typing.', 'in_progress') returning id into q;
    insert into inquiry_messages(inquiry_id, author_id, body) values (q, laila, 'Thanks Karim. I raised it with IT; use the desktop app until it is fixed.');
    insert into inquiries(author_id, kind, audience, department, subject, body, status)
      values (sara, 'question', 'management', 'sales', 'Can we offer a discount on full packages? (sample)', 'Three Kuwaiti families asked for a group price on a full Italy package. Is there an approved discount?', 'open');
    insert into inquiries(author_id, kind, audience, department, subject, body, status, resolved_at)
      values (victor, 'question', 'team_leader', 'visa', 'France: new photo size? (sample)', 'TLS says the photo rules changed. Should we update the template?', 'resolved', now() - interval '1 day') returning id into q;
    insert into inquiry_messages(inquiry_id, author_id, body) values (q, yasmin, 'Yes, I updated the France template this morning.');
  end if;

  -- 6. finished breaks
  if not exists (select 1 from break_requests where reason like '%(sample)%') then
    insert into break_requests(shift_id, requester_id, department, minutes, reason, status, decided_by, decided_at, started_at, ended_at, created_at)
      select s.id, s.user_id, s.department, 15, 'Prayer (sample)', 'ended', laila, s.start_at + interval '3 h', s.start_at + interval '3 h', s.start_at + interval '3 h 14 min', s.start_at + interval '3 h'
      from shifts s where s.user_id in (sara, karim) and s.shift_date = current_date - 1;
  end if;
end $$;

-- To remove later:
-- delete from attendance a using shifts s where a.shift_id = s.id and s.shift_date < '2026-12-15' and s.shift_label = 'Morning';
-- delete from shifts where shift_label in ('Morning','Night') and created_at::date = '2026-12-15' and shift_date < '2026-12-15';
-- delete from respond_metrics where batch_id in (select id from import_batches where filename = 'respond-week-sample.xlsx'); delete from import_batches where filename = 'respond-week-sample.xlsx';
-- delete from sla_audit where note like '%(sample)%'; delete from daily_conversation_reports where filename = 'daily-sample.xlsx';
-- delete from inquiries where subject like '%(sample)%'; delete from break_requests where reason like '%(sample)%';
