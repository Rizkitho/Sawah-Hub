-- ============ Sales daily sheet ============
-- One row per lead a sales agent handled that day. The lead's identity columns (mobile, country,
-- source, request details) come from respond.io and are read-only for agents; agents fill the
-- outcome columns. Any outcome left empty needs a reason before the sheet can be submitted, and a
-- sales agent cannot clock out until today's sheet is submitted.

create type lead_status as enum ('sold', 'not_sold', 'follow_up', 'no_reply');

create table daily_leads (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references profiles(id) on delete cascade,
  work_date date not null,
  -- imported from respond.io (agents cannot change these)
  mobile text,
  country text,
  source text check (source in ('respond_io', 'whatsapp', 'instagram', 'call_linkus')),
  request_details text,
  respond_contact_id text,
  -- filled by the agent
  status lead_status,
  guests int check (guests between 0 and 99),
  services_needed text[] not null default '{}',      -- visa, flight, transfer, hotel, package, other
  sold_services text[] not null default '{}',        -- what was actually sold
  sold_qty int check (sold_qty between 0 and 99),
  comments text not null default '',
  follow_up_on date,
  missing_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (services_needed <@ array['visa','flight','transfer','hotel','package','other']),
  check (sold_services <@ array['visa','flight','transfer','hotel','package','other'])
);
create index on daily_leads (work_date, agent_id);
create index on daily_leads (agent_id, follow_up_on) where follow_up_on is not null;

create table daily_sheets (
  agent_id uuid not null references profiles(id) on delete cascade,
  work_date date not null,
  submitted_at timestamptz,
  primary key (agent_id, work_date)
);

alter table daily_leads enable row level security;
alter table daily_sheets enable row level security;

-- Who may see or manage an agent's sheet: the agent, admin/management, and their department's team leader.
create function can_manage_sheet(p_agent uuid) returns boolean language sql stable security definer set search_path = public as
$$ select auth_role() in ('admin', 'management') or (auth_role() = 'team_leader' and auth_dept() = profile_dept(p_agent)) $$;

create policy dl_read on daily_leads for select to authenticated using (agent_id = auth.uid() or can_manage_sheet(agent_id) or auth_role() in ('operations', 'hr'));
create policy dl_agent_update on daily_leads for update to authenticated using (agent_id = auth.uid() or can_manage_sheet(agent_id)) with check (agent_id = auth.uid() or can_manage_sheet(agent_id));
-- New leads arrive through the respond.io import (admin/management/team leaders); agents never insert or delete.
create policy dl_manage_insert on daily_leads for insert to authenticated with check (can_manage_sheet(agent_id));
create policy dl_manage_delete on daily_leads for delete to authenticated using (can_manage_sheet(agent_id));
create policy dsh_read on daily_sheets for select to authenticated using (agent_id = auth.uid() or can_manage_sheet(agent_id) or auth_role() in ('operations', 'hr'));
-- daily_sheets is written only by submit_daily_sheet / reopen_daily_sheet

-- Agents cannot change imported columns, and cannot edit a sheet once it is submitted.
create function daily_leads_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if can_manage_sheet(old.agent_id) then new.updated_at := now(); return new; end if;
  if new.agent_id <> old.agent_id or new.work_date <> old.work_date or new.mobile is distinct from old.mobile
     or new.country is distinct from old.country or new.source is distinct from old.source
     or new.request_details is distinct from old.request_details or new.respond_contact_id is distinct from old.respond_contact_id then
    raise exception 'Mobile, country, source and request details come from respond.io and cannot be changed';
  end if;
  if exists (select 1 from daily_sheets s where s.agent_id = old.agent_id and s.work_date = old.work_date and s.submitted_at is not null) then
    raise exception 'This daily sheet is already submitted. Ask your team leader to reopen it.';
  end if;
  new.updated_at := now(); return new;
end $$;
create trigger daily_leads_guard before update on daily_leads for each row execute function daily_leads_guard();

-- A lead is complete when every outcome field is filled; otherwise it needs a reason.
create function lead_missing(l daily_leads) returns text[] language sql immutable as $$
  select array_remove(array[
    case when l.status is null then 'status' end,
    case when l.guests is null then 'guests' end,
    case when cardinality(l.services_needed) = 0 then 'services needed' end,
    case when l.status = 'sold' and cardinality(l.sold_services) = 0 then 'sold service' end,
    case when l.status = 'sold' and l.sold_qty is null then 'sold quantity' end,
    case when l.status = 'follow_up' and l.follow_up_on is null then 'follow-up date' end
  ], null)
$$;

create function submit_daily_sheet(p_date date) returns int language plpgsql security definer set search_path = public as $$
declare bad int; n int;
begin
  if auth.uid() is null then raise exception 'Please sign in again'; end if;
  select count(*) filter (where cardinality(lead_missing(l)) > 0 and length(trim(l.missing_reason)) = 0), count(*)
    into bad, n from daily_leads l where l.agent_id = auth.uid() and l.work_date = p_date;
  if bad > 0 then raise exception '% lead(s) have empty fields and no reason. Fill them in or write a reason for each.', bad; end if;
  insert into daily_sheets(agent_id, work_date, submitted_at) values (auth.uid(), p_date, now())
    on conflict (agent_id, work_date) do update set submitted_at = coalesce(daily_sheets.submitted_at, now());
  perform log_event('daily_sheet_submit', jsonb_build_object('date', p_date, 'leads', n));
  return n;
end $$;

create function reopen_daily_sheet(p_agent uuid, p_date date) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_sheet(p_agent) then raise exception 'Only the admin, management or the team leader can reopen a sheet'; end if;
  update daily_sheets set submitted_at = null where agent_id = p_agent and work_date = p_date;
  perform log_event('daily_sheet_reopen', jsonb_build_object('agent', p_agent, 'date', p_date));
end $$;

-- Day totals across all sales agents (the header of the sheet). Visible to anyone signed in.
create function daily_sheet_totals(p_date date) returns table(total_leads int, sold int, no_reply int, conversion numeric)
language sql stable security definer set search_path = public as $$
  select count(*)::int, count(*) filter (where status = 'sold')::int, count(*) filter (where status = 'no_reply')::int,
         case when count(*) = 0 then 0 else round(100.0 * count(*) filter (where status = 'sold') / count(*), 1) end
  from daily_leads where work_date = p_date and auth_role() is not null
$$;

-- Sales agents cannot clock out before submitting the sheet for that shift's date (Cairo time).
create or replace function clock_out() returns void language plpgsql security definer set search_path = public as $$
declare a attendance; d date;
begin
  select * into a from attendance where user_id = auth.uid() and clocked_out_at is null order by clocked_in_at desc limit 1;
  if not found then raise exception 'You are not clocked in'; end if;
  if auth_role() = 'agent' and auth_dept() = 'sales' then
    select (s.start_at at time zone 'Africa/Cairo')::date into d from shifts s where s.id = a.shift_id;
    if not exists (select 1 from daily_sheets where agent_id = auth.uid() and work_date = d and submitted_at is not null) then
      raise exception 'Submit your daily sheet for % before clocking out.', to_char(d, 'DD Mon YYYY');
    end if;
  end if;
  update attendance set clocked_out_at = now() where id = a.id;
  perform log_event('clock_out', jsonb_build_object('shift', a.shift_id));
end $$;

revoke all on function submit_daily_sheet(date), reopen_daily_sheet(uuid, date), daily_sheet_totals(date), can_manage_sheet(uuid) from public, anon;
grant execute on function submit_daily_sheet(date), reopen_daily_sheet(uuid, date), daily_sheet_totals(date), can_manage_sheet(uuid) to authenticated;
grant all on daily_leads, daily_sheets to anon, authenticated, service_role;
