-- ============ Phase 6: AI evaluations and admin assistant log ============
create table ai_evaluations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references import_batches(id) on delete cascade,
  compare_batch_id uuid references import_batches(id) on delete set null,
  period_type text not null, result jsonb not null, snapshot jsonb not null, model text not null,
  created_by uuid default auth.uid() references profiles(id) on delete set null, created_at timestamptz not null default now()
);
create index on ai_evaluations(batch_id, created_at);
alter table ai_evaluations enable row level security;
create policy aie_read on ai_evaluations for select to authenticated using (auth_role() in ('admin','management','operations'));
create policy aie_insert on ai_evaluations for insert to authenticated with check (is_admin());

-- Private record of what the admin asked the assistant (admin only)
create table admin_ai_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  question text not null, answer text not null, tools jsonb not null default '[]', created_at timestamptz not null default now()
);
alter table admin_ai_log enable row level security;
create policy aal_read on admin_ai_log for select to authenticated using (is_admin() and user_id = auth.uid());
create policy aal_insert on admin_ai_log for insert to authenticated with check (is_admin() and user_id = auth.uid());
