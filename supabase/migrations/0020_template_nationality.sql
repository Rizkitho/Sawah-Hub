-- Visa templates for more than one nationality (Kuwaiti, Saudi). A case keeps the nationality of the template it came from.
alter table visa_requirements drop constraint if exists visa_requirements_nationality_check;
alter table visa_requirements add constraint visa_requirements_nationality_check check (nationality in ('Kuwaiti','Saudi'));
alter table visa_requirements drop constraint if exists visa_requirements_availability_check;
alter table visa_requirements add constraint visa_requirements_availability_check check (availability in ('available','visa_free','on_arrival','embassy_only','suspended'));
drop index if exists visa_country_type_uniq;
create unique index if not exists visa_nat_country_type_uniq on visa_requirements (nationality, lower(country), lower(visa_type));
create index if not exists visa_requirements_nationality on visa_requirements (nationality, country);

alter table visa_cases drop constraint if exists visa_cases_nationality_check;
alter table visa_cases add constraint visa_cases_nationality_check check (nationality in ('Kuwaiti','Saudi'));
create or replace function visa_case_nationality() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.template_id is not null then select coalesce(nationality, 'Kuwaiti') into new.nationality from visa_requirements where id = new.template_id; end if;
  return new;
end $$;
drop trigger if exists visa_case_nationality on visa_cases;
create trigger visa_case_nationality before insert on visa_cases for each row execute function visa_case_nationality();
