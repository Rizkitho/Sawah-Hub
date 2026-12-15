#!/bin/bash
# Final update: visa handover + appointments, visa role cleanup, clock-in, translation cache, respond.io activity, seed.
# Run on a fresh database: bash supabase/tests/setup_db.sh && bash supabase/tests/rls_check_final.sh
adm(){ printf '%s;\n' "$1" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1; }
as(){ local u=$1; shift; printf "set role authenticated;\nselect set_config('request.jwt.claim.sub','%s',false);\n%s;\n" "$u" "$*" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1 | sed 1d | grep -v '^$'; }
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (expected '$3' got '$2')"; fi; }
has(){ if echo "$2" | grep -q "$3"; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (wanted '$3' in: $(echo "$2"|head -2))"; fi; }
mk(){ adm "insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values ('$1','$2',jsonb_build_object('full_name','$3'),jsonb_build_object('role','$4','department','$5'))"; }
A=00000000-0000-0000-0000-00000000000a; S=00000000-0000-0000-0000-00000000000b; V=00000000-0000-0000-0000-00000000000c
M=00000000-0000-0000-0000-00000000000d; H=00000000-0000-0000-0000-00000000000e; S2=00000000-0000-0000-0000-00000000000f
TL=00000000-0000-0000-0000-000000000010; OPS=00000000-0000-0000-0000-000000000013; TLO=00000000-0000-0000-0000-000000000014
for x in "$A a@x 'Mohamed Rizk' admin management" "$S s@x 'Sara Ahmed' agent sales" "$V v@x 'Youssef Ali' agent visa" "$M m@x 'Mariam Al-Qattan' visa_manager visa" \
  "$H h@x 'Nour Hassan' hr hr" "$S2 s2@x 'Omar Sales' agent sales" "$TL tl@x 'Tala Leader' team_leader sales" "$OPS o@x 'Layla Ops' operations operations" "$TLO tlo@x 'Ops Lead' team_leader operations"; do eval mk $x >/dev/null; done

# ---------- seed
chk "seed: 71 Kuwaiti templates" "$(adm "select count(*) from visa_requirements")" 71
chk "seed: all Kuwaiti nationality" "$(adm "select count(*) from visa_requirements where nationality <> 'Kuwaiti'")" 0
chk "seed: Gulf countries are visa-free" "$(adm "select string_agg(distinct availability,',') from visa_requirements where region='gulf'")" visa_free
chk "seed: Malta is embassy only" "$(adm "select availability from visa_requirements where country='Malta'")" embassy_only
chk "seed: New Zealand suspended" "$(adm "select availability from visa_requirements where country='New Zealand'")" suspended
chk "seed: Spain at BLS" "$(adm "select submission_centre from visa_requirements where country='Spain'")" BLS
has "seed: Italy fee" "$(adm "select appointment_fee from visa_requirements where country='Italy'")" "11.50 KWD"
has "seed: Schengen rules in notes" "$(adm "select processing_notes from visa_requirements where country='Greece'")" "Insurance rates"
chk "seed: USA has application form fields" "$(adm "select count(*) > 15 from visa_requirements, jsonb_array_elements(checklist) e where country='United States' and e->>'label' like 'Form:%'")" t

# ---------- visa role cleanup
r=$(mk 00000000-0000-0000-0000-000000000099 bad@x 'Visa Lead' team_leader visa); has "cannot create a visa team leader" "$r" "profiles_no_visa_team_leader"
r=$(adm "update profiles set department='visa' where id='$TL'"); has "cannot move a team leader into visa" "$r" "profiles_no_visa_team_leader"
chk "visa manager can manage visa shifts" "$(as $M "select can_manage_shift('visa')")" t
chk "visa manager cannot manage sales shifts" "$(as $M "select can_manage_shift('sales')")" f
chk "sales TL cannot manage visa shifts" "$(as $TL "select can_manage_shift('visa')")" f

NOWC="(now() at time zone 'Africa/Cairo')"
sh(){ adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) select '$1','$2',(($NOWC + interval '$4 hours'))::date,'$3',(($NOWC + interval '$4 hours'))::time,(($NOWC + interval '$4 hours' + interval '$5 hours'))::time returning id" | head -1; }
SHV=$(sh $V visa Morning -2 6); SHM=$(sh $M visa Morning -1 6); SHS=$(sh $S sales Late -0.334 6); SHS2=$(sh $S2 sales Morning 0.5 6); SHTLO=$(sh $TLO operations Morning -1 6)
BV=$(as $V "select request_break(15,'prayer')" | tail -1)
chk "visa manager sees visa break" "$(as $M "select count(*) from break_requests")" 1
r=$(as $TLO "select decide_break('$BV',true)"); has "ops team leader cannot approve a visa break" "$r" "currently in shift"
as $M "select decide_break('$BV',true)" >/dev/null
chk "visa manager in shift approves visa break" "$(adm "select status from break_requests where id='$BV'")" approved
has "break decision is audit-logged" "$(adm "select string_agg(action,',') from audit_log")" break_approved

# ---------- clock-in and punctuality
r=$(as $H "select clock_in()"); has "no shift, no clock-in" "$r" "no shift right now"
as $S "select clock_in()" >/dev/null
chk "late clock-in marked late" "$(adm "select punctuality from attendance where user_id='$S'")" late
chk "minutes late recorded (about 20)" "$(adm "select late_minutes between 18 and 22 from attendance where user_id='$S'")" t
r=$(as $S "select clock_in()"); has "cannot clock in twice" "$r" "already clocked in"
as $V "select clock_in()" >/dev/null
chk "visa agent 2 hours late" "$(adm "select punctuality||':'||(late_minutes between 118 and 122) from attendance where user_id='$V'")" late:true
as $S2 "select clock_in()" >/dev/null
chk "early clock-in (30 min before) is on time" "$(adm "select punctuality||':'||late_minutes from attendance where user_id='$S2'")" on_time:0
chk "agent sees only own attendance" "$(as $S "select count(*) from attendance")" 1
chk "visa manager sees visa attendance only" "$(as $M "select count(*) from attendance")" 1
chk "sales TL sees sales attendance" "$(as $TL "select count(*) from attendance")" 2
chk "hr sees all attendance" "$(as $H "select count(*) from attendance")" 3
r=$(as $S "insert into attendance(shift_id,user_id,punctuality) values ('$SHS','$S','on_time')"); has "no direct attendance writes" "$r" "row-level security"
r=$(as $S "select clock_out()"); has "sales agent cannot clock out before submitting the daily sheet" "$r" "Submit your daily sheet"
as $S "select submit_daily_sheet((now() at time zone 'Africa/Cairo')::date)" >/dev/null
as $S "select clock_out()" >/dev/null
chk "clock out recorded" "$(adm "select clocked_out_at is not null from attendance where user_id='$S'")" t
chk "any user sees live roster attendance" "$(as $S2 "select count(*) from live_attendance()")" 3
r=$(as $S "select clock_out()"); has "cannot clock out twice" "$r" "not clocked in"
has "clock events audit-logged" "$(adm "select string_agg(distinct action,',') from audit_log")" "clock_in"

# ---------- visa handover with appointment
TID=$(adm "select id from visa_requirements where country='Russia'")
CID=$(as $S "select start_visa_case('$TID','Abdullah Al-Mutairi','+965 5551','Salmiya Block 5 St 12',current_date+3,current_date+10)" | tail -1)
for i in $(adm "select id from visa_case_items where case_id='$CID' and kind='info'"); do as $S "select set_item_value('$i','value')" >/dev/null; done
for i in $(adm "select id from visa_case_items where case_id='$CID' and mandatory"); do as $S "select tick_item('$i','sales',true)" >/dev/null; done
as $S "select submit_to_visa('$CID')" >/dev/null
chk "submitter recorded" "$(adm "select submitted_by from visa_cases where id='$CID'")" $S
as $M "select claim_case('$CID')" >/dev/null
chk "visa manager can pick up a request" "$(adm "select status||':'||(claimed_at is not null) from visa_cases where id='$CID'")" processing:true
for i in $(adm "select id from visa_case_items where case_id='$CID' and mandatory"); do as $M "select tick_item('$i','visa',true)" >/dev/null; done
r=$(as $M "select finish_visa_application('$CID', null, null)"); has "appointment date and time required" "$r" "appointment date and time"
as $M "select finish_visa_application('$CID', '2030-02-03', '09:15', 'VFS-77', 'Bring originals')" >/dev/null
chk "booked and back with sales" "$(adm "select status from visa_cases where id='$CID'")" booked
chk "appointment stored in Kuwait time" "$(adm "select to_char(appointment_at at time zone 'Asia/Kuwait','YYYY-MM-DD HH24:MI') from visa_cases where id='$CID'")" "2030-02-03 09:15"
chk "booking reference stored" "$(adm "select appointment_ref from visa_cases where id='$CID'")" VFS-77
r=$(as $S2 "select mark_client_notified('$CID')"); has "another sales agent cannot confirm" "$r" "Only the Sales agent"
r=$(as $V "select mark_client_notified('$CID')"); has "visa agent cannot confirm" "$r" "Only the Sales agent"
as $S "select mark_client_notified('$CID')" >/dev/null
chk "submitting agent confirms client notified" "$(adm "select status||':'||(client_notified_by='$S') from visa_cases where id='$CID'")" client_notified:true
r=$(as $S "select mark_client_notified('$CID')"); has "cannot confirm twice" "$r" "no booked appointment"
as $M "select review_case('$CID','return_visa','Wrong appointment centre, rebook')" >/dev/null
chk "manager can send a booked case back" "$(adm "select status||':'||returned_to from visa_cases where id='$CID'")" returned:visa
as $V "select finish_visa_application('$CID', '2030-02-05', '11:00')" >/dev/null
chk "rebooking clears the old notification" "$(adm "select status||':'||(client_notified_at is null) from visa_cases where id='$CID'")" booked:true
as $M "select review_case('$CID','approve','Checked')" >/dev/null
chk "manager verifies booked case" "$(adm "select status||':'||(reviewed_by='$M') from visa_cases where id='$CID'")" booked:true
as $M "select review_case('$CID','return_visa','Second fix')" >/dev/null; as $V "select finish_visa_application('$CID', '2030-02-06', '10:00')" >/dev/null
chk "rebooking clears the earlier review" "$(adm "select (reviewed_at is null)::text from visa_cases where id='$CID'")" true
as $A "select mark_client_notified('$CID')" >/dev/null
chk "admin can confirm as override" "$(adm "select status from visa_cases where id='$CID'")" client_notified
LOG=$(adm "select string_agg(action,',' order by id) from visa_case_log where case_id='$CID'")
for a in submitted_to_visa visa_processing_started appointment_booked returned_to_sales_agent client_notified return_visa approved_signed_off; do has "case log has $a" "$LOG" "$a"; done
chk "log actor roles cover sales, visa manager and admin" "$(adm "select string_agg(distinct actor_role,',' order by actor_role) from visa_case_log where case_id='$CID'")" "admin,agent,visa_manager"

# ---------- translation cache and respond.io activity are locked down
r=$(as $S "insert into ai_translations(cache_key,source_type,source_id,translated,model) values ('k','service','x','y','m')"); has "users cannot write translations" "$r" "row-level security"
adm "insert into ai_translations(cache_key,source_type,source_id,translated,model) values ('k','service','x','y','m')" >/dev/null
chk "users cannot read the cache directly" "$(as $A "select count(*) from ai_translations")" 0
adm "update profiles set respond_agent_name='Sara A.' where id='$S'" >/dev/null
chk "admin imports respond.io activity" "$(as $A "select commit_respond_activity(current_date,'act.csv','[{\"user_name\":\"Sara A.\",\"first_activity_at\":\"2030-01-01T10:05:00Z\"},{\"user_name\":\"Ghost\"}]')")" 2
chk "activity matched to profile" "$(adm "select profile_id from respond_activity where user_name='Sara A.'")" $S
chk "re-import replaces the day" "$(as $A "select commit_respond_activity(current_date,'act2.csv','[{\"user_name\":\"Omar Sales\"}]')")$(adm "select count(*) from respond_activity")" 11
r=$(as $TL "select commit_respond_activity(current_date,'x','[{\"user_name\":\"a\"}]')"); has "non-admin cannot import activity" "$r" "Only admins"
chk "non-admin cannot read activity" "$(as $H "select count(*) from respond_activity")" 0
adm "insert into auth.users(id,email,raw_user_meta_data) values ('99999999-0000-0000-0000-000000000099','hacker@x.com','{\"full_name\":\"Hacker\",\"role\":\"admin\",\"department\":\"management\"}')" >/dev/null
chk "public sign-up cannot choose admin" "$(adm "select role||':'||department from profiles where id='99999999-0000-0000-0000-000000000099'")" agent:sales
echo "PASS=$pass FAIL=$fail"
