-- ============ Phase 2: Services directory + Visa requirements ============
create function can_edit_services() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() in ('admin','team_leader','management','operations'), false) $$;
create function can_edit_visa() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(auth_role() in ('admin','team_leader','management','operations') or auth_dept() = 'visa', false) $$;

create function touch_row() returns trigger language plpgsql as
$$ begin new.updated_at = now(); new.updated_by = auth.uid(); return new; end $$;

create table service_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);
create table services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references service_categories(id) on delete set null,
  title text not null,
  description text not null default '',
  pricing_notes text not null default '',
  procedure text not null default '',          -- one step per line
  is_active boolean not null default true,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  updated_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on services(category_id);
create trigger services_touch before update on services for each row execute function touch_row();

create table visa_requirements (
  id uuid primary key default gen_random_uuid(),
  country text not null,
  visa_type text not null,
  processing_time text not null default '',
  requirements_md text not null default '',
  is_active boolean not null default true,
  created_by uuid default auth.uid() references profiles(id) on delete set null,
  updated_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index visa_country_type_uniq on visa_requirements (lower(country), lower(visa_type));
create trigger visa_touch before update on visa_requirements for each row execute function touch_row();

create table visa_documents (
  id uuid primary key default gen_random_uuid(),
  visa_id uuid not null references visa_requirements(id) on delete cascade,
  file_path text not null,
  file_name text not null,
  mime text,
  size bigint,
  uploaded_by uuid default auth.uid() references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on visa_documents(visa_id);

alter table service_categories enable row level security;
alter table services enable row level security;
alter table visa_requirements enable row level security;
alter table visa_documents enable row level security;

create policy sc_read on service_categories for select to authenticated using (auth_role() is not null);
create policy sc_write on service_categories for all to authenticated using (can_edit_services()) with check (can_edit_services());

create policy svc_read on services for select to authenticated using (auth_role() is not null and (is_active or can_edit_services()));
create policy svc_write on services for all to authenticated using (can_edit_services()) with check (can_edit_services());

create policy visa_read on visa_requirements for select to authenticated using (auth_role() is not null and (is_active or can_edit_visa()));
create policy visa_insert on visa_requirements for insert to authenticated with check (can_edit_visa());
create policy visa_update on visa_requirements for update to authenticated using (can_edit_visa()) with check (can_edit_visa());
create policy visa_delete on visa_requirements for delete to authenticated using (is_admin());

-- Documents are visible only if the parent entry is visible (subquery runs under the caller's RLS)
create policy vdoc_read on visa_documents for select to authenticated using (exists (select 1 from visa_requirements v where v.id = visa_id));
create policy vdoc_insert on visa_documents for insert to authenticated with check (can_edit_visa());
create policy vdoc_delete on visa_documents for delete to authenticated using (can_edit_visa());

-- Private bucket, 20 MB per file, images / PDF / Word / Excel only
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('visa-docs','visa-docs',false,20971520,
  array['image/png','image/jpeg','image/webp','image/gif','application/pdf','application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy visa_docs_read on storage.objects for select to authenticated using (bucket_id = 'visa-docs' and auth_role() is not null);
create policy visa_docs_insert on storage.objects for insert to authenticated with check (bucket_id = 'visa-docs' and can_edit_visa());
create policy visa_docs_update on storage.objects for update to authenticated using (bucket_id = 'visa-docs' and can_edit_visa());
create policy visa_docs_delete on storage.objects for delete to authenticated using (bucket_id = 'visa-docs' and can_edit_visa());
