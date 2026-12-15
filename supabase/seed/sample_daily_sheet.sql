-- Sample data for the prototype: respond.io-style leads for the sales agents.
-- Past 13 days: complete and submitted. Today: a mix of filled, half-filled and empty leads, not submitted.
-- Safe to re-run: it replaces the sample rows (tagged with respond_contact_id like 'sample-%').
delete from daily_sheets where work_date >= (now() at time zone 'Africa/Cairo')::date - 13
  and agent_id in (select id from profiles where role = 'agent' and department = 'sales');
delete from daily_leads where respond_contact_id like 'sample-%';

with agents as (select id, row_number() over (order by full_name) an from profiles where role = 'agent' and department = 'sales' and is_active),
days as (select ((now() at time zone 'Africa/Cairo')::date - d) as day, d from generate_series(0, 13) d),
reqs(i, country, request, svc) as (values
  (0,'Kuwait','Maldives honeymoon, 7 nights','{flight,hotel}'), (1,'Kuwait','Cruise, Mediterranean','{package}'), (2,'Kuwait','Trabzon, family trip','{flight,hotel,transfer}'),
  (3,'Kuwait','Airport transfer, Cairo','{transfer}'), (4,'Kuwait','Barcelona city break','{visa,flight,hotel}'), (5,'Kuwait','Hong Kong, shopping','{flight,hotel}'),
  (6,'Saudi Arabia','Cruise, Red Sea','{package}'), (7,'Kuwait','Luxor & Aswan','{flight,hotel,transfer}'), (8,'Kuwait','Phuket beach holiday','{flight,hotel}'),
  (9,'Saudi Arabia','Makkah, Umrah','{visa,transfer,hotel}'), (10,'Kuwait','Paris, Schengen visa','{visa}'), (11,'Kuwait','Muscat weekend','{flight,hotel}'),
  (12,'Kuwait','Beirut, flights only','{flight}'), (13,'Kuwait','UK visa, students','{visa}'), (14,'Kuwait','Georgia, Tbilisi','{flight,hotel,transfer}')),
src as (select a.id agent, a.an, dy.day, dy.d, g, abs(hashtext(a.id::text || dy.day::text || g)) h
        from agents a cross join days dy cross join generate_series(1, 8 + (abs(hashtext(a.id::text || dy.day::text)) % 5)) g)
insert into daily_leads(agent_id, work_date, mobile, country, source, request_details, respond_contact_id,
                        status, guests, services_needed, sold_services, sold_qty, comments, follow_up_on, missing_reason, created_at)
select s.agent, s.day,
  case when s.h % 9 = 0 then null else '******' || lpad((s.h % 10000)::text, 4, '0') end,
  r.country, (array['respond_io','respond_io','respond_io','whatsapp','instagram','call_linkus'])[1 + s.h % 6], r.request,
  'sample-' || s.agent || '-' || s.day || '-' || s.g,
  -- outcome: complete in the past; today, the first leads are filled, the rest are half-filled or empty
  case when s.d > 0 or s.g <= 3 then (case when s.h % 100 < 18 then 'sold' when s.h % 100 < 52 then 'no_reply' when s.h % 100 < 70 then 'follow_up' else 'not_sold' end)::lead_status
       when s.g = 4 then 'follow_up'::lead_status else null end,
  case when s.d > 0 or s.g <= 4 then 1 + s.h % 5 else null end,
  case when s.d > 0 or s.g <= 4 then r.svc::text[] else '{}' end,
  case when (s.d > 0 or s.g <= 3) and s.h % 100 < 18 then (case when cardinality(r.svc::text[]) > 1 then '{package}' else r.svc end)::text[] else '{}' end,
  case when (s.d > 0 or s.g <= 3) and s.h % 100 < 18 then 1 else null end,
  case when (s.d > 0 or s.g <= 3) and s.h % 100 < 18 then 'Booked and paid' when s.h % 100 between 52 and 69 then 'Waiting for dates' else '' end,
  case when (s.d > 0 or s.g <= 3) and s.h % 100 between 52 and 69 then s.day + 1 + (s.h % 4) else null end,
  '', (s.day + time '10:00' + (s.g * interval '35 minutes')) at time zone 'Africa/Cairo'
from src s join reqs r on r.i = s.h % 15;

-- Past sheets are submitted at the end of the shift.
insert into daily_sheets(agent_id, work_date, submitted_at)
select distinct agent_id, work_date, (work_date + time '18:05') at time zone 'Africa/Cairo' from daily_leads
where respond_contact_id like 'sample-%' and work_date < (now() at time zone 'Africa/Cairo')::date
on conflict (agent_id, work_date) do update set submitted_at = excluded.submitted_at;
