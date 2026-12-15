-- Data API access for Supabase's built-in roles.
-- Older Supabase projects granted these automatically on every new table in
-- `public`; newer projects can leave them off, which makes every query from
-- the app fail with "permission denied" (login then shows "deactivated").
-- These are Supabase's standard grants. Row-level security (enabled on every
-- table) still decides which rows each user can read or change.
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
