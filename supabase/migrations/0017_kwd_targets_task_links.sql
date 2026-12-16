-- ============ Sales value in KWD, monthly KWD targets, tasks that link to a page and close themselves ============

-- What a sold lead was worth, in Kuwaiti dinars (3 decimals). Required when the lead is Sold.
alter table daily_leads add column sale_amount_kwd numeric(10,3) check (sale_amount_kwd >= 0 and sale_amount_kwd < 1000000);

create or replace function lead_missing(l daily_leads) returns text[] language sql immutable as $$
  select array_remove(array[
    case when l.status is null then 'status' end,
    case when l.guests is null then 'guests' end,
    case when cardinality(l.services_needed) = 0 then 'services needed' end,
    case when l.status = 'sold' and cardinality(l.sold_services) = 0 then 'sold service' end,
    case when l.status = 'sold' and l.sold_qty is null then 'sold quantity' end,
    case when l.status = 'sold' and l.sale_amount_kwd is null then 'sale amount (KWD)' end,
    case when l.status = 'follow_up' and l.follow_up_on is null then 'follow-up date' end
  ], null)
$$;

create or replace function daily_leads_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if can_manage_sheet(old.agent_id) then new.updated_at := now(); return new; end if;
  if new.agent_id <> old.agent_id or new.work_date <> old.work_date or new.mobile is distinct from old.mobile
     or new.country is distinct from old.country or new.source is distinct from old.source
     or new.request_details is distinct from old.request_details or new.respond_contact_id is distinct from old.respond_contact_id then
    raise exception 'Mobile, country, source and request details come from respond.io and cannot be changed';
  end if;
  if exists (select 1 from daily_sheets s where s.agent_id = old.agent_id and s.work_date = old.work_date and s.submitted_at is not null)
     and (row(new.status, new.guests, new.services_needed, new.sold_services, new.sold_qty, new.sale_amount_kwd, new.comments, new.follow_up_on, new.missing_reason)
          is distinct from row(old.status, old.guests, old.services_needed, old.sold_services, old.sold_qty, old.sale_amount_kwd, old.comments, old.follow_up_on, old.missing_reason)) then
    raise exception 'This daily sheet is already submitted. Ask your team leader to reopen it.';
  end if;
  new.updated_at := now(); return new;
end $$;

-- Monthly target is money now: every sales agent aims for 1,500 KWD a month unless a different amount is set.
alter table sales_targets alter column target_sales drop not null;
alter table sales_targets add column target_kwd numeric(10,3) check (target_kwd >= 0 and target_kwd < 10000000);
insert into app_settings(key, value) values ('sales_target_kwd', '1500'::jsonb) on conflict (key) do nothing;

-- Tasks: an optional page to open, and an optional rule that ticks the task done by itself.
alter table tasks add column link text check (link is null or link ~ '^/[A-Za-z0-9/_?=&.-]*$'),
                  add column auto_kind text check (auto_kind in ('daily_sheet', 'daily_submission', 'follow_ups'));

create or replace function tasks_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not can_assign_to(old.assignee_id) and (new.title <> old.title or new.details <> old.details or new.assignee_id <> old.assignee_id
     or new.due_on is distinct from old.due_on or new.created_by is distinct from old.created_by
     or new.link is distinct from old.link or new.auto_kind is distinct from old.auto_kind) then
    raise exception 'Only the person who assigns tasks can change them';
  end if;
  new.done_at := case when new.status = 'done' then coalesce(old.done_at, now()) else null end;
  return new;
end $$;

-- Close automatic tasks when the work is actually done (runs as owner, so the assignee needs no extra rights).
create function auto_close_tasks(p_user uuid, p_kind text, p_date date) returns void language sql security definer set search_path = public as $$
  update tasks set status = 'done' where assignee_id = p_user and auto_kind = p_kind and status = 'open'
    and (p_date is null or due_on is null or due_on = p_date)
$$;
create function tasks_after_sheet() returns trigger language plpgsql security definer set search_path = public as $$
begin if new.submitted_at is not null then perform auto_close_tasks(new.agent_id, 'daily_sheet', new.work_date); end if; return new; end $$;
create trigger tasks_after_sheet after insert or update of submitted_at on daily_sheets for each row execute function tasks_after_sheet();
create function tasks_after_submission() returns trigger language plpgsql security definer set search_path = public as $$
begin perform auto_close_tasks(new.user_id, 'daily_submission', new.work_date); return new; end $$;
create trigger tasks_after_submission after insert on daily_submissions for each row execute function tasks_after_submission();
create function tasks_after_followup() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.followup_done_at is not null and not exists (select 1 from daily_leads l where l.agent_id = new.agent_id and l.status = 'follow_up'
       and l.followup_done_at is null and l.follow_up_on <= (now() at time zone 'Africa/Cairo')::date) then
    perform auto_close_tasks(new.agent_id, 'follow_ups', null);
  end if; return new;
end $$;
create trigger tasks_after_followup after update of followup_done_at on daily_leads for each row execute function tasks_after_followup();
revoke all on function auto_close_tasks(uuid, text, date) from public, anon, authenticated;

-- Dashboards refresh live when a task is ticked.
alter publication supabase_realtime add table tasks;
