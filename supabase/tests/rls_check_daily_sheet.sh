#!/bin/bash
# Sales daily sheet: imported columns locked, reasons required, submit locks the sheet, totals, visibility.
# Run on a fresh database: bash supabase/tests/setup_db.sh && bash supabase/tests/rls_check_daily_sheet.sh
adm(){ printf '%s;\n' "$1" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1; }
as(){ local u=$1; shift; printf "set role authenticated;\nselect set_config('request.jwt.claim.sub','%s',false);\n%s;\n" "$u" "$*" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1 | sed 1d | grep -v '^$'; }
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (expected '$3' got '$2')"; fi; }
has(){ if echo "$2" | grep -q "$3"; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (wanted '$3' in: $(echo "$2"|head -2))"; fi; }
mk(){ adm "insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values ('$1','$2',jsonb_build_object('full_name','$3'),jsonb_build_object('role','$4','department','$5'))"; }
A=00000000-0000-0000-0000-00000000000a; S=00000000-0000-0000-0000-00000000000b; S2=00000000-0000-0000-0000-00000000000f
TL=00000000-0000-0000-0000-000000000010; V=00000000-0000-0000-0000-00000000000c; TLO=00000000-0000-0000-0000-000000000014
for x in "$A a@x Admin admin management" "$S s@x Sara agent sales" "$S2 s2@x Omar agent sales" "$TL tl@x Tala team_leader sales" "$V v@x Youssef agent visa" "$TLO tlo@x OpsLead team_leader operations"; do eval mk $x >/dev/null; done
D=2026-12-15
# leads imported for Sara: one complete-able, one left empty
L1=$(as $TL "insert into daily_leads(agent_id,work_date,mobile,country,source,request_details) values ('$S','$D','******5281','Kuwait','respond_io','Cruise, 3 pax') returning id" | head -1)
L2=$(as $A "insert into daily_leads(agent_id,work_date,mobile,country,source,request_details) values ('$S','$D','******7302','Turkey','instagram','Trabzon') returning id" | head -1)
as $A "insert into daily_leads(agent_id,work_date,mobile,country,source,request_details,status,guests,services_needed) values ('$S2','$D','******0159','Egypt','whatsapp','Luxor','no_reply',2,'{hotel}')" >/dev/null
chk "TL and admin can import leads" "$(adm "select count(*) from daily_leads")" 3
r=$(as $S "insert into daily_leads(agent_id,work_date,mobile) values ('$S','$D','x')"); has "agent cannot add leads" "$r" "row-level security"
r=$(as $TLO "insert into daily_leads(agent_id,work_date,mobile) values ('$S','$D','x')"); has "other department lead cannot add sales leads" "$r" "row-level security"
chk "agent sees only own leads" "$(as $S "select count(*) from daily_leads")" 2
chk "visa agent sees no sales leads" "$(as $V "select count(*) from daily_leads")" 0
chk "sales TL sees all sales leads" "$(as $TL "select count(*) from daily_leads")" 3
r=$(as $S "update daily_leads set mobile='123' where id='$L1'"); has "agent cannot change imported mobile" "$r" "come from respond.io"
r=$(as $S "update daily_leads set country='Spain' where id='$L1'"); has "agent cannot change imported country" "$r" "come from respond.io"
r=$(as $S "update daily_leads set status='sold' where agent_id='$S2'"); chk "agent cannot edit someone else's lead" "$(adm "select status from daily_leads where agent_id='$S2'")" no_reply
as $S "update daily_leads set status='sold', guests=3, services_needed='{visa,flight}', sold_services='{package}', sold_qty=1, comments='done' where id='$L1'" >/dev/null
chk "agent fills outcome columns" "$(adm "select status||'/'||guests||'/'||sold_qty from daily_leads where id='$L1'")" "sold/3/1"
r=$(as $S "update daily_leads set services_needed='{spaceship}' where id='$L1'"); has "unknown service rejected" "$r" "check constraint"
chk "missing fields listed" "$(adm "select array_to_string(lead_missing(l),',') from daily_leads l where id='$L2'")" "status,guests,services needed"
r=$(as $S "select submit_daily_sheet('$D')"); has "cannot submit with empty fields and no reason" "$r" "1 lead(s) have empty fields"
as $S "update daily_leads set status='follow_up', guests=2, services_needed='{visa}' where id='$L2'" >/dev/null
r=$(as $S "select submit_daily_sheet('$D')"); has "follow-up needs a date" "$r" "1 lead(s)"
as $S "update daily_leads set missing_reason='Client will confirm the date' where id='$L2'" >/dev/null
chk "submits once every gap has a reason" "$(as $S "select submit_daily_sheet('$D')")" 2
r=$(as $S "update daily_leads set comments='late edit' where id='$L1'"); has "submitted sheet is locked" "$r" "already submitted"
r=$(as $S "insert into daily_sheets(agent_id,work_date,submitted_at) values ('$S','2026-12-16',now())"); has "agent cannot fake a submission" "$r" "row-level security"
r=$(as $S2 "select reopen_daily_sheet('$S','$D')"); has "agent cannot reopen" "$r" "Only the admin"
as $TL "select reopen_daily_sheet('$S','$D')" >/dev/null
as $S "update daily_leads set comments='fixed' where id='$L1'" >/dev/null
chk "team leader reopen allows edits" "$(adm "select comments from daily_leads where id='$L1'")" fixed
chk "day totals: leads,sold,no reply,conversion" "$(as $V "select total_leads||','||sold||','||no_reply||','||conversion from daily_sheet_totals('$D')")" "3,1,1,33.3"
has "totals refused to logged-out" "$(adm "set role anon; select count(*) from daily_sheet_totals('$D')")" "permission denied"
has "submit audit-logged" "$(adm "select string_agg(action,',') from audit_log")" "daily_sheet_submit"

# ---------- dashboard: targets, tasks, follow-ups
as $S "select submit_daily_sheet('$D')" >/dev/null
as $S "update daily_leads set followup_done_at=now() where id='$L2'" >/dev/null
chk "follow-up can be ticked after submit" "$(adm "select followup_done_at is not null from daily_leads where id='$L2'")" t
r=$(as $S "update daily_leads set status='sold' where id='$L2'"); has "but outcome stays locked" "$r" "already submitted"
as $TL "insert into sales_targets(agent_id,month,target_sales) values ('$S','2026-12-01',40)" >/dev/null
chk "team leader sets a target" "$(adm "select target_sales from sales_targets where agent_id='$S'")" 40
r=$(as $S "insert into sales_targets(agent_id,month,target_sales) values ('$S','2026-11-01',999)"); has "agent cannot set own target" "$r" "row-level security"
r=$(as $TL "insert into sales_targets(agent_id,month,target_sales) values ('$S','2026-12-15',1)"); has "target month must be the 1st" "$r" "check constraint"
chk "agent sees own target only" "$(as $S2 "select count(*) from sales_targets")" 0
TK=$(as $TL "insert into tasks(title,assignee_id,due_on) values ('Call back VIP clients','$S','$D') returning id" | head -1)
r=$(as $TL "insert into tasks(title,assignee_id) values ('x','$V')"); has "team leader cannot assign outside department" "$r" "row-level security"
r=$(as $S "insert into tasks(title,assignee_id) values ('x','$S2')"); has "agent cannot assign tasks" "$r" "row-level security"
chk "assignee sees the task" "$(as $S "select title from tasks")" "Call back VIP clients"
chk "others do not" "$(as $S2 "select count(*) from tasks")" 0
r=$(as $S "update tasks set title='easier' where id='$TK'"); has "assignee cannot rename" "$r" "Only the person who assigns"
as $S "update tasks set status='done' where id='$TK'" >/dev/null
chk "assignee ticks done, time recorded" "$(adm "select status||(done_at is not null) from tasks where id='$TK'")" "donetrue"
as $S "update tasks set status='open' where id='$TK'" >/dev/null
chk "reopening clears done time" "$(adm "select done_at is null from tasks where id='$TK'")" t
echo "PASS=$pass FAIL=$fail"
