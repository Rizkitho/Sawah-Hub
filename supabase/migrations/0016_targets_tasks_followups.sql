-- ============ Dashboard: sales targets (plans), tasks and client follow-ups ============

-- Monthly sales target per sales agent (month = first day of the month).
create table sales_targets (
  agent_id uuid not null references profiles(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  target_sales int not null check (target_sales between 0 and 9999),
  target_leads int check (target_leads between 0 and 99999),
  set_by uuid default auth.uid() references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (agent_id, month)
);
alter table sales_targets enable row level security;
create policy st_read on sales_targets for select to authenticated using (agent_id = auth.uid() or can_manage_sheet(agent_id) or auth_role() in ('operations', 'hr'));
create policy st_write on sales_targets for all to authenticated using (can_manage_sheet(agent_id)) with check (can_manage_sheet(agent_id));

-- Tasks assigned by the admin, management or a team leader (to their own department).
create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 200),
  details text not null default '',
  assignee_id uuid not null references profiles(id) on delete cascade,
  created_by uuid not null default auth.uid() references profiles(id) on delete set null,
  due_on date,
  status text not null default 'open' check (status in ('open', 'done')),
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index on tasks (assignee_id, status, due_on);
alter table tasks enable row level security;
create function can_assign_to(p_user uuid) returns boolean language sql stable security definer set search_path = public as
$$ select auth_role() in ('admin', 'management') or (auth_role() = 'team_leader' and auth_dept() = profile_dept(p_user)) $$;
create policy tasks_read on tasks for select to authenticated using (assignee_id = auth.uid() or created_by = auth.uid() or can_assign_to(assignee_id));
create policy tasks_insert on tasks for insert to authenticated with check (can_assign_to(assignee_id) and created_by = auth.uid());
create policy tasks_manage on tasks for update to authenticated using (assignee_id = auth.uid() or can_assign_to(assignee_id)) with check (assignee_id = auth.uid() or can_assign_to(assignee_id));
create policy tasks_delete on tasks for delete to authenticated using (can_assign_to(assignee_id));
-- The assignee may only tick the task done or open again; everything else is for whoever assigns.
create function tasks_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not can_assign_to(old.assignee_id) and (new.title <> old.title or new.details <> old.details or new.assignee_id <> old.assignee_id
     or new.due_on is distinct from old.due_on or new.created_by is distinct from old.created_by) then
    raise exception 'Only the person who assigns tasks can change them';
  end if;
  new.done_at := case when new.status = 'done' then coalesce(old.done_at, now()) else null end;
  return new;
end $$;
create trigger tasks_guard before update on tasks for each row execute function tasks_guard();

-- Client follow-ups come from the daily sheet (status "Follow up" + a date). Ticking one done is
-- allowed even after the sheet is submitted.
alter table daily_leads add column followup_done_at timestamptz;
create or replace function daily_leads_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if can_manage_sheet(old.agent_id) then new.updated_at := now(); return new; end if;
  if new.agent_id <> old.agent_id or new.work_date <> old.work_date or new.mobile is distinct from old.mobile
     or new.country is distinct from old.country or new.source is distinct from old.source
     or new.request_details is distinct from old.request_details or new.respond_contact_id is distinct from old.respond_contact_id then
    raise exception 'Mobile, country, source and request details come from respond.io and cannot be changed';
  end if;
  if exists (select 1 from daily_sheets s where s.agent_id = old.agent_id and s.work_date = old.work_date and s.submitted_at is not null)
     and (row(new.status, new.guests, new.services_needed, new.sold_services, new.sold_qty, new.comments, new.follow_up_on, new.missing_reason)
          is distinct from row(old.status, old.guests, old.services_needed, old.sold_services, old.sold_qty, old.comments, old.follow_up_on, old.missing_reason)) then
    raise exception 'This daily sheet is already submitted. Ask your team leader to reopen it.';
  end if;
  new.updated_at := now(); return new;
end $$;

grant all on sales_targets, tasks to anon, authenticated, service_role;
revoke all on function can_assign_to(uuid) from public, anon; grant execute on function can_assign_to(uuid) to authenticated;
