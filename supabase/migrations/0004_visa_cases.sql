-- ============ Phase 2 upgrade: Kuwaiti visa templates + client visa case workflow ============
-- Run AFTER 0003_visa_manager_role.sql has finished.
create or replace function can_edit_visa() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() in ('admin','team_leader','management','operations','visa_manager') or auth_dept() = 'visa', false) $$;
create function is_visa_team() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_dept() = 'visa' or auth_role() = 'visa_manager', false) $$;
create function can_start_case() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_dept() = 'sales' or auth_role() in ('admin','team_leader','visa_manager'), false) $$;

-- Templates: every entry is for Kuwaiti nationals. checklist = [{"kind":"document|photo|info","label":"...","mandatory":true}]
alter table visa_requirements
  add column nationality text not null default 'Kuwaiti' check (nationality = 'Kuwaiti'),
  add column photo_specs text not null default '',
  add column processing_notes text not null default '',
  add column checklist jsonb not null default '[]';

create type case_status as enum ('collecting','submitted','processing','pending_review','returned','approved');

create table visa_cases (
  id uuid primary key default gen_random_uuid(),
  case_no bigint generated always as identity (start with 1001),
  template_id uuid references visa_requirements(id) on delete set null,
  country text not null, visa_type text not null, nationality text not null default 'Kuwaiti',
  client_name text not null, client_phone text not null, client_address text not null,
  travel_from date, travel_to date, passport_no text,
  status case_status not null default 'collecting',
  returned_to text check (returned_to in ('sales','visa')),
  missing_note text, review_note text,
  created_by uuid not null default auth.uid() references profiles(id),
  assigned_visa uuid references profiles(id),
  reviewed_by uuid references profiles(id), reviewed_at timestamptz,
  submitted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table visa_case_items (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references visa_cases(id) on delete restrict,
  position int not null, kind text not null check (kind in ('document','photo','info')),
  label text not null, mandatory boolean not null default true, info_value text,
  sales_done boolean not null default false, sales_by uuid references profiles(id), sales_at timestamptz,
  visa_done boolean not null default false, visa_by uuid references profiles(id), visa_at timestamptz
);
create table visa_case_files (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references visa_cases(id) on delete restrict,
  item_id uuid references visa_case_items(id), file_path text not null, file_name text not null, mime text, size bigint,
  uploaded_by uuid default auth.uid() references profiles(id), created_at timestamptz not null default now()
);
create table visa_case_log (
  id bigserial primary key,
  case_id uuid not null references visa_cases(id) on delete restrict,
  actor_id uuid, actor_name text, actor_role text,
  action text not null, detail text not null default '', created_at timestamptz not null default now()
);
create index on visa_case_items(case_id); create index on visa_case_files(case_id); create index on visa_case_log(case_id, created_at);

-- The log is permanent: no update or delete, even by admins
create function log_immutable() returns trigger language plpgsql as $$ begin raise exception 'The case log is permanent'; end $$;
create trigger case_log_locked before update or delete on visa_case_log for each row execute function log_immutable();

create function can_view_case_id(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from visa_cases c where c.id = cid and auth_role() is not null and (
    c.created_by = auth.uid()
    or auth_role() in ('admin','visa_manager','team_leader','management','operations')
    or (auth_dept() = 'visa' and c.status <> 'collecting')))
$$;

alter table visa_cases enable row level security; alter table visa_case_items enable row level security;
alter table visa_case_files enable row level security; alter table visa_case_log enable row level security;
create policy vc_read on visa_cases for select to authenticated using (can_view_case_id(id));
create policy vci_read on visa_case_items for select to authenticated using (can_view_case_id(case_id));
create policy vcf_read on visa_case_files for select to authenticated using (can_view_case_id(case_id));
create policy vcl_read on visa_case_log for select to authenticated using (can_view_case_id(case_id));
-- No insert/update/delete policies: every change goes through the functions below, which enforce the workflow.

create function _case_log(p_case uuid, p_action text, p_detail text default '') returns void
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  select * into p from profiles where id = auth.uid();
  insert into visa_case_log(case_id, actor_id, actor_name, actor_role, action, detail)
  values (p_case, p.id, p.full_name, p.role::text, p_action, p_detail);
end $$;
revoke all on function _case_log(uuid, text, text) from public, anon, authenticated;

create function _sales_can_edit(c visa_cases) returns boolean language sql stable security definer set search_path = public as $$
  select (c.status = 'collecting' or (c.status = 'returned' and c.returned_to = 'sales'))
     and (c.created_by = auth.uid() or auth_role() in ('admin','team_leader'))
$$;
create function _visa_can_edit(c visa_cases) returns boolean language sql stable security definer set search_path = public as $$
  select (c.status = 'processing' or (c.status = 'returned' and c.returned_to = 'visa'))
     and (is_visa_team() or auth_role() = 'admin')
$$;

create function start_visa_case(p_template uuid, p_name text, p_phone text, p_address text, p_from date, p_to date, p_passport text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t visa_requirements; cid uuid; it jsonb; i int := 0;
begin
  if not can_start_case() then raise exception 'You cannot start visa cases'; end if;
  select * into t from visa_requirements where id = p_template and is_active;
  if not found then raise exception 'Template not found'; end if;
  if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_phone,''))) < 5 or length(trim(coalesce(p_address,''))) < 5
    then raise exception 'Client name, phone and full address are required'; end if;
  insert into visa_cases(template_id, country, visa_type, client_name, client_phone, client_address, travel_from, travel_to, passport_no)
  values (t.id, t.country, t.visa_type, trim(p_name), trim(p_phone), trim(p_address), p_from, p_to, p_passport) returning id into cid;
  for it in select value from jsonb_array_elements(t.checklist) loop
    i := i + 1;
    insert into visa_case_items(case_id, position, kind, label, mandatory)
    values (cid, i, it->>'kind', it->>'label', coalesce((it->>'mandatory')::boolean, true));
  end loop;
  perform _case_log(cid, 'case_created', t.country || ' / ' || t.visa_type || ' for ' || trim(p_name));
  return cid;
end $$;

create function tick_item(p_item uuid, p_side text, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare i visa_case_items; c visa_cases;
begin
  select * into i from visa_case_items where id = p_item; select * into c from visa_cases where id = i.case_id;
  if not found then raise exception 'Item not found'; end if;
  if p_side = 'sales' then
    if not _sales_can_edit(c) then raise exception 'The sales checklist is locked'; end if;
    if i.kind = 'info' and p_done and length(trim(coalesce(i.info_value,''))) = 0 then raise exception 'Enter the client detail first'; end if;
    update visa_case_items set sales_done = p_done, sales_by = case when p_done then auth.uid() end, sales_at = case when p_done then now() end where id = p_item;
    perform _case_log(c.id, case when p_done then 'item_collected' else 'item_unchecked' end, i.label);
  elsif p_side = 'visa' then
    if not _visa_can_edit(c) then raise exception 'The visa checklist is locked'; end if;
    update visa_case_items set visa_done = p_done, visa_by = case when p_done then auth.uid() end, visa_at = case when p_done then now() end where id = p_item;
    perform _case_log(c.id, case when p_done then 'item_verified' else 'item_unverified' end, i.label);
  else raise exception 'Invalid side'; end if;
end $$;

create function set_item_value(p_item uuid, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare i visa_case_items; c visa_cases;
begin
  select * into i from visa_case_items where id = p_item; select * into c from visa_cases where id = i.case_id;
  if not found or i.kind <> 'info' or not _sales_can_edit(c) then raise exception 'You cannot edit this detail'; end if;
  update visa_case_items set info_value = p_value where id = p_item;
  perform _case_log(c.id, 'detail_updated', i.label || ': ' || coalesce(p_value,''));
end $$;

create function register_case_file(p_case uuid, p_item uuid, p_path text, p_name text, p_mime text, p_size bigint) returns void
language plpgsql security definer set search_path = public as $$
declare c visa_cases;
begin
  select * into c from visa_cases where id = p_case;
  if not found or not (_sales_can_edit(c) or _visa_can_edit(c)) then raise exception 'Uploads are locked for this case'; end if;
  insert into visa_case_files(case_id, item_id, file_path, file_name, mime, size) values (p_case, p_item, p_path, p_name, p_mime, p_size);
  perform _case_log(p_case, 'file_uploaded', p_name);
end $$;

create function submit_to_visa(p_case uuid, p_missing_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c visa_cases; m int;
begin
  select * into c from visa_cases where id = p_case;
  if not found or not _sales_can_edit(c) then raise exception 'You cannot submit this case'; end if;
  select count(*) into m from visa_case_items where case_id = p_case and mandatory and not sales_done;
  if m > 0 and length(trim(coalesce(p_missing_note,''))) < 5 then raise exception '% required item(s) not collected: add a note to flag them', m; end if;
  update visa_cases set status = 'submitted', returned_to = null, submitted_at = now(), updated_at = now(),
    missing_note = nullif(trim(coalesce(p_missing_note,'')), '') where id = p_case;
  perform _case_log(p_case, 'submitted_to_visa', case when m > 0 then 'Missing items flagged: ' || trim(p_missing_note) else 'All required items collected' end);
end $$;

create function claim_case(p_case uuid) returns void language plpgsql security definer set search_path = public as $$
declare c visa_cases;
begin
  select * into c from visa_cases where id = p_case;
  if not found or c.status <> 'submitted' or not (is_visa_team() or auth_role() = 'admin') then raise exception 'You cannot start this case'; end if;
  update visa_cases set status = 'processing', assigned_visa = auth.uid(), updated_at = now() where id = p_case;
  perform _case_log(p_case, 'visa_processing_started', '');
end $$;

-- The completion lock lives here, not only in the UI
create function finish_visa_application(p_case uuid) returns void language plpgsql security definer set search_path = public as $$
declare c visa_cases; m int;
begin
  select * into c from visa_cases where id = p_case;
  if not found or not _visa_can_edit(c) then raise exception 'You cannot finish this case'; end if;
  select count(*) into m from visa_case_items where case_id = p_case and mandatory and not visa_done;
  if m > 0 then raise exception '% mandatory item(s) are not verified yet', m; end if;
  update visa_cases set status = 'pending_review', returned_to = null, updated_at = now() where id = p_case;
  perform _case_log(p_case, 'visa_application_finished', 'All mandatory items verified');
end $$;

create function review_case(p_case uuid, p_decision text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c visa_cases;
begin
  select * into c from visa_cases where id = p_case;
  if not found or c.status <> 'pending_review' or auth_role() not in ('visa_manager','admin') then raise exception 'You cannot review this case'; end if;
  if p_decision = 'approve' then
    update visa_cases set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(trim(coalesce(p_note,'')), ''), updated_at = now() where id = p_case;
    perform _case_log(p_case, 'approved_signed_off', coalesce(p_note,''));
  elsif p_decision in ('return_visa','return_sales') then
    if length(trim(coalesce(p_note,''))) < 5 then raise exception 'Add correction notes when returning a case'; end if;
    update visa_cases set status = 'returned', returned_to = case when p_decision = 'return_visa' then 'visa' else 'sales' end,
      review_note = trim(p_note), updated_at = now() where id = p_case;
    perform _case_log(p_case, p_decision, trim(p_note));
  else raise exception 'Invalid decision'; end if;
end $$;

create function add_case_note(p_case uuid, p_text text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not can_view_case_id(p_case) then raise exception 'No access'; end if;
  if length(trim(coalesce(p_text,''))) = 0 then raise exception 'Note is empty'; end if;
  perform _case_log(p_case, 'note_added', trim(p_text));
end $$;

revoke all on function start_visa_case(uuid,text,text,text,date,date,text), tick_item(uuid,text,boolean), set_item_value(uuid,text),
  register_case_file(uuid,uuid,text,text,text,bigint), submit_to_visa(uuid,text), claim_case(uuid), finish_visa_application(uuid),
  review_case(uuid,text,text), add_case_note(uuid,text) from public, anon;
grant execute on function start_visa_case(uuid,text,text,text,date,date,text), tick_item(uuid,text,boolean), set_item_value(uuid,text),
  register_case_file(uuid,uuid,text,text,text,bigint), submit_to_visa(uuid,text), claim_case(uuid), finish_visa_application(uuid),
  review_case(uuid,text,text), add_case_note(uuid,text) to authenticated;

-- Private bucket for client files. Folder = case id. No delete policy: files are part of the permanent record.
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('case-files','case-files',false,20971520,
  array['image/png','image/jpeg','image/webp','image/gif','application/pdf','application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy case_files_read on storage.objects for select to authenticated using (bucket_id = 'case-files' and can_view_case_id(((storage.foldername(name))[1])::uuid));
create policy case_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'case-files' and can_view_case_id(((storage.foldername(name))[1])::uuid));
