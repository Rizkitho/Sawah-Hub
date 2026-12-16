-- Visa team daily sheet: one row per piece of work a visa officer did for a client.
create table visa_daily_entries (
  id uuid primary key default gen_random_uuid(),
  work_date date not null default (now() at time zone 'Africa/Cairo')::date,
  officer_id uuid not null references profiles(id) on delete restrict,
  sales_agent_id uuid references profiles(id) on delete set null,
  client_name text not null check (length(trim(client_name)) between 1 and 200),
  destination text not null check (length(trim(destination)) between 1 and 120),
  service_type text not null check (service_type in ('e_visa','travel_insurance','appointment_booking','visa_application','arrival_card','payment_slip')),
  selling_rate numeric(12,3) check (selling_rate >= 0),
  currency text not null default 'KWD' check (currency ~ '^[A-Z]{3}$'),
  net_rate numeric(12,3) check (net_rate >= 0),
  gross_profit_kwd numeric(12,3),
  payment_method text not null check (payment_method in ('card_1780','sia_insurance','card_9514','flydubai','client_direct','cash','free')),
  appointment_date date,
  voucher_no text check (voucher_no is null or length(voucher_no) <= 60),
  submitted_on date,
  outcome text check (outcome in ('approved','waiting')),
  notes text not null default '' check (length(notes) <= 1000),
  created_by uuid not null default auth.uid() references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on visa_daily_entries (work_date, officer_id);
alter table visa_daily_entries enable row level security;

create function can_run_visa_sheet() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() in ('admin','visa_manager') or (auth_role() = 'team_leader' and auth_dept() = 'visa'), false) $$;

create policy vde_read on visa_daily_entries for select to authenticated
  using (is_visa_team() or auth_role() in ('admin','management','operations'));
create policy vde_insert on visa_daily_entries for insert to authenticated
  with check ((is_visa_team() or auth_role() = 'admin') and created_by = auth.uid() and (officer_id = auth.uid() or can_run_visa_sheet()));
create policy vde_update on visa_daily_entries for update to authenticated
  using (officer_id = auth.uid() or can_run_visa_sheet()) with check (officer_id = auth.uid() or can_run_visa_sheet());
create policy vde_delete on visa_daily_entries for delete to authenticated using (officer_id = auth.uid() or can_run_visa_sheet());

create function visa_daily_guard() returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at; end if;
  if new.currency = 'KWD' and new.gross_profit_kwd is null and new.selling_rate is not null and new.net_rate is not null then
    new.gross_profit_kwd := new.selling_rate - new.net_rate; end if;
  if new.payment_method = 'free' and new.gross_profit_kwd is null then new.gross_profit_kwd := 0; end if;
  return new;
end $$;
create trigger visa_daily_guard before insert or update on visa_daily_entries for each row execute function visa_daily_guard();
grant select, insert, update, delete on visa_daily_entries to authenticated;
