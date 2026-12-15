-- ============ Phase 0: core schema, helpers, RLS ============
create type user_role as enum ('admin','team_leader','agent','management','operations','hr');
create type department as enum ('sales','visa','operations','hr','management');
create type channel_type as enum ('company','sales','sales_visa','dm');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role user_role not null default 'agent',
  department department not null default 'sales',
  avatar_url text,
  is_active boolean not null default true,
  respond_io_name text,
  theme_preference text not null default 'system' check (theme_preference in ('light','dark','system')),
  created_at timestamptz not null default now()
);

create table brand_settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'Sawah',
  logo_path text,
  primary_color text not null default '#F2A900',
  deep_color text not null default '#B97A00',
  updated_at timestamptz not null default now()
);
insert into brand_settings default values;

create table audit_log (
  id bigserial primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Helpers (SECURITY DEFINER avoids RLS recursion)
create function auth_role() returns user_role language sql stable security definer set search_path = public as
$$ select role from profiles where id = auth.uid() and is_active $$;
create function auth_dept() returns department language sql stable security definer set search_path = public as
$$ select department from profiles where id = auth.uid() and is_active $$;
create function is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() = 'admin', false) $$;

create function log_event(p_action text, p_details jsonb default '{}') returns void
language sql security definer set search_path = public as
$$ insert into audit_log(actor_id, action, details) values (auth.uid(), p_action, p_details) $$;

-- Auto-create profile when admin creates an auth user (sign-up is disabled in Supabase settings)
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name, role, department)
  values (new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce((new.raw_user_meta_data->>'role')::user_role,'agent'),
    coalesce((new.raw_user_meta_data->>'department')::department,'sales'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Non-admins may not change privileged profile columns
create function protect_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() and (
     new.role <> old.role or new.department <> old.department or new.is_active <> old.is_active
     or new.respond_io_name is distinct from old.respond_io_name or new.id <> old.id) then
    raise exception 'Only admins can change role, department, status or mapping';
  end if;
  return new;
end $$;
create trigger protect_profile_cols before update on profiles for each row execute function protect_profile();

alter table profiles enable row level security;
alter table brand_settings enable row level security;
alter table audit_log enable row level security;

create policy profiles_read on profiles for select to authenticated using (auth_role() is not null or id = auth.uid());
create policy profiles_update_self on profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_admin on profiles for update to authenticated using (is_admin()) with check (is_admin());
create policy brand_read on brand_settings for select to anon, authenticated using (true);
create policy brand_write on brand_settings for update to authenticated using (is_admin()) with check (is_admin());
create policy audit_read on audit_log for select to authenticated using (is_admin());
-- no insert policy: writes go through log_event()

-- Storage: public 'branding' bucket, admin-only writes
insert into storage.buckets(id, name, public) values ('branding','branding',true) on conflict do nothing;
create policy branding_read on storage.objects for select using (bucket_id = 'branding');
create policy branding_admin_write on storage.objects for insert to authenticated with check (bucket_id='branding' and is_admin());
create policy branding_admin_update on storage.objects for update to authenticated using (bucket_id='branding' and is_admin());
create policy branding_admin_delete on storage.objects for delete to authenticated using (bucket_id='branding' and is_admin());

-- ============ Channels + messages (UI arrives in Phase 3; DM policy decided now) ============
create table channels (
  id uuid primary key default gen_random_uuid(),
  type channel_type not null,
  name text,
  dm_user_a uuid references profiles(id) on delete cascade,
  dm_user_b uuid references profiles(id) on delete cascade,
  dm_pair_key text unique,
  created_at timestamptz not null default now(),
  check ((type = 'dm') = (dm_user_a is not null and dm_user_b is not null))
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references channels(id) on delete cascade,
  sender_id uuid not null references profiles(id),
  body text not null default '',
  created_at timestamptz not null default now()
);
create index on messages(channel_id, created_at);
insert into channels(type, name) values ('company','Company'),('sales','Sales'),('sales_visa','Sales & Visa');

create function can_read_channel(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from channels c where c.id = cid and (
    (c.type = 'company' and auth_role() is not null)
    or (c.type = 'sales' and (auth_role() in ('admin','team_leader','management','operations','hr') or auth_dept() = 'sales'))
    or (c.type = 'sales_visa' and (auth_role() in ('admin','team_leader','management','operations','hr') or auth_dept() in ('sales','visa')))
    or (c.type = 'dm' and auth.uid() in (c.dm_user_a, c.dm_user_b) and auth_role() is not null)))
$$;
create function can_post_channel(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from channels c where c.id = cid and (
    (c.type = 'company' and auth_role() is not null)
    or (c.type = 'sales' and (auth_role() in ('admin','team_leader') or (auth_role()='agent' and auth_dept() = 'sales')))
    or (c.type = 'sales_visa' and (auth_role() in ('admin','team_leader') or (auth_role()='agent' and auth_dept() in ('sales','visa'))))
    or (c.type = 'dm' and auth.uid() in (c.dm_user_a, c.dm_user_b) and auth_role() is not null)))
$$;

alter table channels enable row level security;
alter table messages enable row level security;
create policy ch_read on channels for select to authenticated using (can_read_channel(id));
create policy msg_read on messages for select to authenticated using (can_read_channel(channel_id));
create policy msg_insert on messages for insert to authenticated with check (sender_id = auth.uid() and can_post_channel(channel_id));
-- NOTE: no blanket admin SELECT on DMs. Admin access is the audited "break-glass" RPCs below.

-- Admin DM override: explicit, reason required, every use is logged
create function admin_list_dms(p_reason text) returns table(channel_id uuid, user_a uuid, user_b uuid, last_message_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if length(trim(coalesce(p_reason,''))) < 5 then raise exception 'a reason is required'; end if;
  perform log_event('admin_dm_list', jsonb_build_object('reason', p_reason));
  return query select c.id, c.dm_user_a, c.dm_user_b, (select max(m.created_at) from messages m where m.channel_id = c.id)
    from channels c where c.type = 'dm';
end $$;
create function admin_read_dm(p_channel uuid, p_reason text) returns setof messages
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if length(trim(coalesce(p_reason,''))) < 5 then raise exception 'a reason is required'; end if;
  if not exists (select 1 from channels where id = p_channel and type = 'dm') then raise exception 'not a DM'; end if;
  perform log_event('admin_dm_read', jsonb_build_object('channel_id', p_channel, 'reason', p_reason));
  return query select * from messages where channel_id = p_channel order by created_at;
end $$;
revoke all on function admin_list_dms(text), admin_read_dm(uuid, text) from public, anon;
grant execute on function admin_list_dms(text), admin_read_dm(uuid, text) to authenticated;

alter publication supabase_realtime add table messages;
