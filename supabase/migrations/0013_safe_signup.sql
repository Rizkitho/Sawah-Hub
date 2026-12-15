-- New accounts take their role and department only from app_metadata, which only the server (service role,
-- e.g. Users & roles > Create user) can set. user_metadata is chosen by whoever signs up, so a public
-- sign-up asking for role "admin" now becomes a Sales agent instead.
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name, role, department)
  values (new.id,
    coalesce(new.raw_user_meta_data->>'full_name',''),
    coalesce((new.raw_app_meta_data->>'role')::user_role,'agent'),
    coalesce((new.raw_app_meta_data->>'department')::department,'sales'));
  return new;
end $$;
