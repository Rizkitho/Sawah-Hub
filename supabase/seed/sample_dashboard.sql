-- Sample targets and tasks for the prototype dashboard. Safe to re-run.
delete from tasks where details like '%[sample]%';
insert into sales_targets(agent_id, month, target_sales, set_by)
select p.id, date_trunc('month', now() at time zone 'Africa/Cairo')::date, 40 + 5 * (row_number() over (order by p.full_name))::int,
       (select id from profiles where role = 'admin' order by created_at limit 1)
from profiles p where p.role = 'agent' and p.department = 'sales' and p.is_active
on conflict (agent_id, month) do update set target_sales = excluded.target_sales;

with t(title, details, who, due, st) as (values
  ('Call back all Follow up leads from yesterday', 'Check the follow-ups list on your dashboard. [sample]', 'sales.agent1@example.com', 0, 'open'),
  ('Send Maldives honeymoon offers to last week''s leads', 'Use the new December prices. [sample]', 'sales.agent2@example.com', 1, 'open'),
  ('Update the Kuwaiti Schengen checklist', 'France changed the bank statement rule. [sample]', 'visa.supervisor@example.com', 2, 'open'),
  ('Prepare the weekly sales summary', 'Use the daily sheet Excel export. [sample]', 'sales.lead@example.com', -1, 'open'),
  ('Confirm Umrah hotel booking for the Al-Saeed family', '3 rooms, 5 nights. [sample]', 'sales.agent1@example.com', -2, 'done'))
insert into tasks(title, details, assignee_id, created_by, due_on, status)
select t.title, t.details, p.id, (select id from profiles where role = 'admin' order by created_at limit 1),
       (now() at time zone 'Africa/Cairo')::date + t.due, t.st
from t join auth.users u on u.email = t.who join profiles p on p.id = u.id;

-- Older sample follow-ups were already handled, so the dashboard shows a realistic list.
update daily_leads set followup_done_at = (follow_up_on + time '12:00') at time zone 'Africa/Cairo'
where respond_contact_id like 'sample-%' and status = 'follow_up' and follow_up_on < (now() at time zone 'Africa/Cairo')::date - 1;
