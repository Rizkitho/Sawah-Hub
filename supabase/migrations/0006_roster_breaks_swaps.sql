-- ============ Phase 4: roster, break approvals, peer shift swaps ============
create extension if not exists btree_gist;
create type break_status as enum ('pending','approved','denied','cancelled','ended');
create type swap_status as enum ('pending','declined','cancelled','awaiting_leader','rejected','completed');

create table app_settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
insert into app_settings(key, value) values ('swap_requires_leader', 'false');
alter table app_settings enable row level security;
create policy set_read on app_settings for select to authenticated using (auth_role() is not null);
create policy set_write on app_settings for update to authenticated using (is_admin()) with check (is_admin());

create table shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  original_user_id uuid references profiles(id) on delete set null,
  department department not null,
  shift_date date not null,
  shift_label text not null,
  start_time time not null,
  end_time time not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on shifts(start_at); create index on shifts(user_id, start_at);
-- Times are entered in Cairo time; an end time at or before the start time means the shift ends the next day
create function shifts_times() returns trigger language plpgsql as $$
begin
  new.start_at := (new.shift_date + new.start_time) at time zone 'Africa/Cairo';
  new.end_at := (new.shift_date + new.end_time) at time zone 'Africa/Cairo';
  if new.end_time <= new.start_time then new.end_at := new.end_at + interval '1 day'; end if;
  return new;
end $$;
create trigger shifts_times_bi before insert or update on shifts for each row execute function shifts_times();
alter table shifts add constraint shifts_no_overlap exclude using gist (user_id with =, tstzrange(start_at, end_at) with &&);

create function can_manage_shift(d department) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() in ('admin','operations') or (auth_role() = 'team_leader' and auth_dept() = d), false) $$;
create function is_on_shift(uid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from shifts where user_id = uid and now() >= start_at and now() < end_at) $$;

alter table shifts enable row level security;
create policy shifts_read on shifts for select to authenticated using (auth_role() is not null);
create policy shifts_insert on shifts for insert to authenticated with check (can_manage_shift(department));
create policy shifts_update on shifts for update to authenticated using (can_manage_shift(department)) with check (can_manage_shift(department));
create policy shifts_delete on shifts for delete to authenticated using (can_manage_shift(department));

create table break_requests (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references shifts(id) on delete cascade,
  requester_id uuid not null references profiles(id) on delete cascade,
  department department not null,
  minutes int not null check (minutes between 5 and 120),
  reason text not null default '',
  status break_status not null default 'pending',
  decided_by uuid references profiles(id), decided_at timestamptz, decision_note text,
  started_at timestamptz, ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index on break_requests(requester_id, created_at); create index on break_requests(department, status);
alter table break_requests enable row level security;
create policy br_read on break_requests for select to authenticated using (
  requester_id = auth.uid() or auth_role() in ('admin','management','operations','hr') or (auth_role() = 'team_leader' and auth_dept() = department));
-- no direct writes: request_break / decide_break / end_break / cancel_break below

create function request_break(p_minutes int, p_reason text default '') returns uuid language plpgsql security definer set search_path = public as $$
declare s shifts; bid uuid;
begin
  select * into s from shifts where user_id = auth.uid() and now() >= start_at and now() < end_at order by start_at limit 1;
  if not found then raise exception 'You can only request a break while you are in shift'; end if;
  if exists (select 1 from break_requests where requester_id = auth.uid() and (status = 'pending' or (status = 'approved' and ended_at is null))) then
    raise exception 'You already have a pending or active break'; end if;
  insert into break_requests(shift_id, requester_id, department, minutes, reason) values (s.id, auth.uid(), s.department, p_minutes, coalesce(trim(p_reason), '')) returning id into bid;
  return bid;
end $$;

-- Only a team leader of that department who is currently in shift (or an admin) can decide
create function decide_break(p_id uuid, p_approve boolean, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare r break_requests; s shifts;
begin
  select * into r from break_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'This request is no longer pending'; end if;
  if not (auth_role() = 'admin' or (auth_role() = 'team_leader' and auth_dept() = r.department and is_on_shift(auth.uid()))) then
    raise exception 'Only the team leader currently in shift for this department can decide'; end if;
  if r.requester_id = auth.uid() then raise exception 'You cannot approve your own break'; end if;
  select * into s from shifts where id = r.shift_id;
  if p_approve then
    if now() >= s.end_at then raise exception 'The agent''s shift has already ended'; end if;
    update break_requests set status = 'approved', decided_by = auth.uid(), decided_at = now(), started_at = now(), decision_note = p_note where id = p_id;
  else
    update break_requests set status = 'denied', decided_by = auth.uid(), decided_at = now(), decision_note = p_note where id = p_id;
  end if;
end $$;
create function end_break(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update break_requests set status = 'ended', ended_at = now() where id = p_id and status = 'approved' and ended_at is null and (requester_id = auth.uid() or is_admin());
  if not found then raise exception 'No active break to end'; end if;
end $$;
create function cancel_break(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update break_requests set status = 'cancelled' where id = p_id and status = 'pending' and requester_id = auth.uid();
  if not found then raise exception 'Nothing to cancel'; end if;
end $$;
create function active_breaks() returns table(user_id uuid, shift_id uuid, started_at timestamptz, minutes int) language sql stable security definer set search_path = public as $$
  select b.requester_id, b.shift_id, b.started_at, b.minutes from break_requests b join shifts s on s.id = b.shift_id
  where b.status = 'approved' and b.ended_at is null and s.end_at > now() and auth_role() is not null
$$;
-- "Who worked at this time, and on which shift?" Input is Cairo local time.
create function roster_at(p_local timestamp) returns table(shift_id uuid, user_id uuid, full_name text, department department, shift_label text, start_at timestamptz, end_at timestamptz, original_name text, was_on_break boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.user_id, p.full_name, s.department, s.shift_label, s.start_at, s.end_at, o.full_name,
    exists (select 1 from break_requests b where b.shift_id = s.id and b.status in ('approved','ended') and b.started_at <= (p_local at time zone 'Africa/Cairo')
      and coalesce(b.ended_at, b.started_at + b.minutes * interval '1 minute') > (p_local at time zone 'Africa/Cairo'))
  from shifts s join profiles p on p.id = s.user_id left join profiles o on o.id = s.original_user_id
  where auth_role() is not null and (p_local at time zone 'Africa/Cairo') >= s.start_at and (p_local at time zone 'Africa/Cairo') < s.end_at
  order by s.department, p.full_name
$$;

create table shift_swaps (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references profiles(id) on delete cascade,
  target_id uuid not null references profiles(id) on delete cascade,
  requester_shift_id uuid not null references shifts(id) on delete cascade,
  target_shift_id uuid not null references shifts(id) on delete cascade,
  status swap_status not null default 'pending',
  requires_leader boolean not null default false,
  note text, decided_by uuid references profiles(id),
  completed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table shift_swaps enable row level security;
create policy swap_read on shift_swaps for select to authenticated using (
  requester_id = auth.uid() or target_id = auth.uid() or auth_role() in ('admin','operations')
  or (auth_role() = 'team_leader' and auth_dept() = (select department from shifts where id = requester_shift_id)));

create function _swap_execute(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare w shift_swaps; a shifts; b shifts;
begin
  select * into w from shift_swaps where id = p_id for update;
  select * into a from shifts where id = w.requester_shift_id for update;
  select * into b from shifts where id = w.target_shift_id for update;
  if a.user_id <> w.requester_id or b.user_id <> w.target_id then raise exception 'One of the shifts changed. Ask for a new swap.'; end if;
  if a.start_at <= now() or b.start_at <= now() then raise exception 'A shift has already started'; end if;
  update shifts set user_id = w.target_id, original_user_id = coalesce(original_user_id, w.requester_id) where id = a.id;
  update shifts set user_id = w.requester_id, original_user_id = coalesce(original_user_id, w.target_id) where id = b.id;
  update shift_swaps set status = 'completed', completed_at = now(), updated_at = now() where id = p_id;
  perform log_event('shift_swap_completed', jsonb_build_object('swap', p_id, 'a_user', w.requester_id, 'b_user', w.target_id, 'a_shift', a.id, 'b_shift', b.id, 'a_start', a.start_at, 'b_start', b.start_at));
end $$;
revoke all on function _swap_execute(uuid) from public, anon, authenticated;

create function request_swap(p_my_shift uuid, p_target_shift uuid, p_note text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare a shifts; b shifts; sid uuid; req boolean;
begin
  select * into a from shifts where id = p_my_shift; select * into b from shifts where id = p_target_shift;
  if a.id is null or b.id is null then raise exception 'Shift not found'; end if;
  if a.user_id <> auth.uid() then raise exception 'That is not your shift'; end if;
  if b.user_id = auth.uid() then raise exception 'Choose a colleague''s shift'; end if;
  if a.start_at <= now() or b.start_at <= now() then raise exception 'Only upcoming shifts can be swapped'; end if;
  if a.department <> b.department then raise exception 'Shifts must be in the same department'; end if;
  if not exists (select 1 from profiles where id = b.user_id and is_active) then raise exception 'That colleague is not available'; end if;
  if exists (select 1 from shift_swaps where status in ('pending','awaiting_leader') and (requester_shift_id in (a.id, b.id) or target_shift_id in (a.id, b.id)))
    then raise exception 'A swap involving one of these shifts is already open'; end if;
  req := coalesce((select value::text = 'true' from app_settings where key = 'swap_requires_leader'), false);
  insert into shift_swaps(requester_id, target_id, requester_shift_id, target_shift_id, note, requires_leader) values (auth.uid(), b.user_id, a.id, b.id, p_note, req) returning id into sid;
  perform log_event('shift_swap_requested', jsonb_build_object('swap', sid, 'to', b.user_id));
  return sid;
end $$;

create function respond_swap(p_id uuid, p_accept boolean) returns void language plpgsql security definer set search_path = public as $$
declare w shift_swaps; req boolean;
begin
  select * into w from shift_swaps where id = p_id for update;
  if not found or w.status <> 'pending' or w.target_id <> auth.uid() then raise exception 'You cannot respond to this swap'; end if;
  if not p_accept then
    update shift_swaps set status = 'declined', updated_at = now() where id = p_id;
    perform log_event('shift_swap_declined', jsonb_build_object('swap', p_id)); return;
  end if;
  req := coalesce((select value::text = 'true' from app_settings where key = 'swap_requires_leader'), false);
  if req then
    update shift_swaps set status = 'awaiting_leader', requires_leader = true, updated_at = now() where id = p_id;
    perform log_event('shift_swap_accepted_awaiting_leader', jsonb_build_object('swap', p_id));
  else perform _swap_execute(p_id); end if;
end $$;
create function leader_swap_decision(p_id uuid, p_approve boolean) returns void language plpgsql security definer set search_path = public as $$
declare w shift_swaps; d department;
begin
  select * into w from shift_swaps where id = p_id for update;
  if not found or w.status <> 'awaiting_leader' then raise exception 'This swap is not waiting for sign-off'; end if;
  select department into d from shifts where id = w.requester_shift_id;
  if not (auth_role() = 'admin' or (auth_role() = 'team_leader' and auth_dept() = d)) then raise exception 'Only a team leader of this department can sign off'; end if;
  if p_approve then update shift_swaps set decided_by = auth.uid() where id = p_id; perform _swap_execute(p_id);
  else update shift_swaps set status = 'rejected', decided_by = auth.uid(), updated_at = now() where id = p_id;
    perform log_event('shift_swap_rejected', jsonb_build_object('swap', p_id)); end if;
end $$;
create function cancel_swap(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update shift_swaps set status = 'cancelled', updated_at = now() where id = p_id and requester_id = auth.uid() and status in ('pending','awaiting_leader');
  if not found then raise exception 'Nothing to cancel'; end if;
end $$;

revoke all on function request_break(int,text), decide_break(uuid,boolean,text), end_break(uuid), cancel_break(uuid), active_breaks(), roster_at(timestamp),
  request_swap(uuid,uuid,text), respond_swap(uuid,boolean), leader_swap_decision(uuid,boolean), cancel_swap(uuid) from public, anon;
grant execute on function request_break(int,text), decide_break(uuid,boolean,text), end_break(uuid), cancel_break(uuid), active_breaks(), roster_at(timestamp),
  request_swap(uuid,uuid,text), respond_swap(uuid,boolean), leader_swap_decision(uuid,boolean), cancel_swap(uuid) to authenticated;
alter publication supabase_realtime add table shifts, break_requests, shift_swaps;
