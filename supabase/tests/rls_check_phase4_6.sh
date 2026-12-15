adm(){ printf '%s;\n' "$1" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1; }
as(){ local u=$1; shift; printf "set role authenticated;\nselect set_config('request.jwt.claim.sub','%s',false);\n%s;\n" "$u" "$*" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1 | sed 1d | grep -v '^$'; }
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (expected '$3' got '$2')"; fi; }
has(){ if echo "$2" | grep -q "$3"; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (wanted '$3' in: $(echo "$2"|head -2))"; fi; }
mk(){ adm "insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values ('$1','$2',jsonb_build_object('full_name','$3'),jsonb_build_object('role','$4','department','$5'))" >/dev/null; }
A=00000000-0000-0000-0000-00000000000a; S=00000000-0000-0000-0000-00000000000b; V=00000000-0000-0000-0000-00000000000c
M=00000000-0000-0000-0000-00000000000d; H=00000000-0000-0000-0000-00000000000e; S2=00000000-0000-0000-0000-00000000000f
TL=00000000-0000-0000-0000-000000000010; TLV=00000000-0000-0000-0000-000000000011; TLOFF=00000000-0000-0000-0000-000000000012
OPS=00000000-0000-0000-0000-000000000013; MG=00000000-0000-0000-0000-000000000014
mk $A a@x 'Mohamed Rizk' admin management; mk $S s@x 'Sara Ahmed' agent sales; mk $V v@x 'Youssef Ali' agent visa
mk $M m@x 'Mariam Al-Qattan' visa_manager visa; mk $H h@x 'Nour Hassan' hr hr; mk $S2 s2@x 'Omar Sales' agent sales
mk $TL tl@x 'Tala Leader' team_leader sales; mk $TLV tlv@x 'Tariq Ops Lead' team_leader operations; mk $TLOFF tlo@x 'Off Leader' team_leader sales
mk $OPS o@x 'Layla Ops' operations operations; mk $MG mg@x 'Khaled Mgmt' management management
NOWC="(now() at time zone 'Africa/Cairo')"
sh(){ # user dept label start_offset_hours len_hours  (by admin)
 adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) select '$1','$2',(($NOWC + interval '$4 hours'))::date,'$3',(($NOWC + interval '$4 hours'))::time,(($NOWC + interval '$4 hours' + interval '$5 hours'))::time returning id" | head -1; }
# ---------- roster permissions + time logic
r=$(as $S "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$S','sales',current_date,'x','09:00','17:00')"); has "agent cannot create shifts" "$r" "row-level security"
r=$(as $TL "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$V','visa',current_date+3,'Morning','09:00','17:00')"); has "sales TL cannot create visa shifts" "$r" "row-level security"
chk "sales TL creates sales shift" "$(as $TL "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$S2','sales',current_date+30,'Morning','09:00','17:00') returning 1")" 1
chk "operations creates visa shift" "$(as $OPS "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$V','visa',current_date+31,'Morning','09:00','17:00') returning 1")" 1
r=$(as $OPS "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$V','visa',current_date+31,'Dup','12:00','20:00')"); has "overlapping shift for same person blocked" "$r" "shifts_no_overlap"
chk "overnight shift ends next day" "$(adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$A','management','2030-01-10','Night','22:00','06:00') returning (end_at - start_at)")" "08:00:00"
adm "delete from shifts" >/dev/null
SHS=$(sh $S sales Morning -1 6); SHTL=$(sh $TL sales Morning -1 6); SHV=$(sh $V visa Morning -2 6); SHTLV=$(sh $TLV operations Morning -1 6); SHM=$(sh $M visa Morning -1 6)
SHOFF=$(sh $TLOFF sales Morning -7 2)
chk "is_on_shift true for current shift" "$(as $S "select is_on_shift('$S')")" t
chk "is_on_shift false after shift ended" "$(as $S "select is_on_shift('$TLOFF')")" f
chk "agent sees everyone's shifts" "$(as $S "select count(*) from shifts")" 6
chk "roster_at now lists on-shift people" "$(as $A "select count(*) from roster_at(($NOWC)::timestamp)")" 5
chk "roster_at 7h ago shows the ended shift" "$(as $A "select string_agg(full_name,',') from roster_at((($NOWC) - interval '6 hours 30 minutes')::timestamp) where department='sales' and full_name='Off Leader'")" "Off Leader"
# ---------- breaks
r=$(as $S2 "select request_break(15,'coffee')"); has "agent without a shift cannot request a break" "$r" "in shift"
BR=$(as $S "select request_break(15,'coffee')" | tail -1); chk "on-shift agent requests break" "$(adm "select status from break_requests where id='$BR'")" pending
r=$(as $S "select request_break(10,'again')"); has "no second pending break" "$r" "already have"
chk "requester sees own request" "$(as $S "select count(*) from break_requests")" 1
chk "other agent cannot see it" "$(as $S2 "select count(*) from break_requests")" 0
chk "sales TL sees it" "$(as $TL "select count(*) from break_requests")" 1
chk "visa TL does not see sales break" "$(as $TLV "select count(*) from break_requests")" 0
r=$(as $TLOFF "select decide_break('$BR',true)"); has "ROUTING: sales TL who is NOT in shift cannot approve" "$r" "currently in shift"
r=$(as $TLV "select decide_break('$BR',true)"); has "ROUTING: visa TL cannot approve a sales break" "$r" "currently in shift"
r=$(as $S "select decide_break('$BR',true)"); has "agent cannot approve" "$r" "currently in shift"
r=$(as $H "select decide_break('$BR',true)"); has "hr cannot approve" "$r" "currently in shift"
as $TL "select decide_break('$BR',true,'ok')" >/dev/null
chk "on-shift sales TL approves" "$(adm "select status from break_requests where id='$BR'")" approved
chk "active_breaks shows agent on break" "$(as $A "select count(*) from active_breaks() where user_id='$S'")" 1
as $S "select end_break('$BR')" >/dev/null; chk "agent ends break" "$(adm "select status from break_requests where id='$BR'")" ended
chk "no longer on break" "$(as $A "select count(*) from active_breaks()")" 0
BV=$(as $V "select request_break(20,'lunch')" | tail -1); as $M "select decide_break('$BV',false,'busy now')" >/dev/null
chk "visa TL on shift can deny" "$(adm "select status from break_requests where id='$BV'")" denied
chk "history lookup flags break time" "$(as $A "select was_on_break from roster_at(($NOWC)::timestamp) where user_id='$S'")" f
BR2=$(as $S "select request_break(30,'x')" | tail -1); as $S "select cancel_break('$BR2')" >/dev/null; chk "requester cancels pending" "$(adm "select status from break_requests where id='$BR2'")" cancelled
# ---------- swaps (need future shifts)
FS=$(adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$S','sales',current_date+5,'Morning','09:00','15:00') returning id" | head -1)
FS2=$(adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$S2','sales',current_date+5,'Evening','16:00','23:00') returning id" | head -1)
FV=$(adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$V','visa',current_date+5,'Morning','09:00','15:00') returning id" | head -1)
r=$(as $S "select request_swap('$SHS','$FS2')"); has "cannot swap a shift that already started" "$r" "upcoming"
r=$(as $S "select request_swap('$FS','$FV')"); has "cross-department swap refused" "$r" "same department"
r=$(as $S2 "select request_swap('$FS','$FS2')"); has "cannot offer someone else's shift" "$r" "not your shift"
SW=$(as $S "select request_swap('$FS','$FS2','please')" | tail -1)
chk "swap pending" "$(adm "select status from shift_swaps where id='$SW'")" pending
chk "target sees swap" "$(as $S2 "select count(*) from shift_swaps")" 1
chk "unrelated agent cannot see swap" "$(as $V "select count(*) from shift_swaps")" 0
r=$(as $S "select respond_swap('$SW',true)"); has "requester cannot accept own swap" "$r" "cannot respond"
r=$(as $H "select respond_swap('$SW',true)"); has "third party cannot accept" "$r" "cannot respond"
as $S2 "select respond_swap('$SW',true)" >/dev/null
chk "SWAP EXECUTES on accept (no leader step)" "$(adm "select (select user_id from shifts where id='$FS')||'/'||(select user_id from shifts where id='$FS2')")" "$S2/$S"
chk "original owner preserved" "$(adm "select original_user_id from shifts where id='$FS'")" $S
chk "swap completed" "$(adm "select status from shift_swaps where id='$SW'")" completed
has "swap recorded in audit log" "$(adm "select string_agg(action,',') from audit_log")" "shift_swap_completed"
r=$(as $S "update app_settings set value='true' where key='swap_requires_leader'; select value from app_settings where key='swap_requires_leader'"); chk "agent cannot change swap setting" "$(adm "select value from app_settings where key='swap_requires_leader'")" false
as $A "update app_settings set value='true'::jsonb where key='swap_requires_leader'" >/dev/null
chk "admin toggles TL sign-off on" "$(adm "select value from app_settings where key='swap_requires_leader'")" true
SW2=$(as $S2 "select request_swap('$FS','$FS2')" | tail -1); as $S "select respond_swap('$SW2',true)" >/dev/null
chk "with toggle on: accept waits for leader" "$(adm "select status from shift_swaps where id='$SW2'")" awaiting_leader
chk "shifts unchanged until sign-off" "$(adm "select user_id from shifts where id='$FS'")" $S2
r=$(as $TLV "select leader_swap_decision('$SW2',true)"); has "visa TL cannot sign off a sales swap" "$r" "Only a team leader"
as $TL "select leader_swap_decision('$SW2',true)" >/dev/null
chk "sales TL sign-off executes swap back" "$(adm "select user_id from shifts where id='$FS'")" $S
SW3=$(as $S "select request_swap('$FS','$FS2')" | tail -1); as $S "select cancel_swap('$SW3')" >/dev/null; chk "requester cancels swap" "$(adm "select status from shift_swaps where id='$SW3'")" cancelled
# ---------- daily submissions
as $S "insert into daily_submissions(work_date,chats_handled,sales_added,notes) values (current_date,40,3,'busy day')" >/dev/null
chk "agent submits own totals" "$(adm "select chats_handled from daily_submissions")" 40
r=$(as $S "insert into daily_submissions(user_id,work_date,chats_handled) values ('$S2',current_date,5)"); has "cannot submit for someone else" "$r" "row-level security"
r=$(as $S "insert into daily_submissions(work_date,chats_handled) values (current_date-30,5)"); has "cannot back-date beyond 7 days" "$r" "row-level security"
chk "other agent cannot read it" "$(as $S2 "select count(*) from daily_submissions")" 0
chk "sales TL reads sales submissions" "$(as $TL "select count(*) from daily_submissions")" 1
chk "visa TL cannot" "$(as $TLV "select count(*) from daily_submissions")" 0
chk "hr / mgmt / ops / admin read all" "$(as $H "select count(*) from daily_submissions")$(as $MG "select count(*) from daily_submissions")$(as $OPS "select count(*) from daily_submissions")$(as $A "select count(*) from daily_submissions")" 1111
as $S "update daily_submissions set chats_handled=45 where work_date=current_date" >/dev/null; chk "agent can edit own entry" "$(adm "select chats_handled from daily_submissions")" 45
# ---------- inquiries
I1=$(as $S "insert into inquiries(kind,audience,subject,body) values ('problem','team_leader','CRM is slow','Pages take long') returning id" | tail -1)
I2=$(as $S "insert into inquiries(kind,audience,subject,body) values ('question','management','Leave policy','How many days?') returning id" | tail -1)
chk "inquiry department set by database" "$(adm "select department from inquiries where id='$I1'")" sales
chk "sales TL sees TL-addressed inquiry only" "$(as $TL "select count(*) from inquiries")" 1
chk "visa TL sees none" "$(as $TLV "select count(*) from inquiries")" 0
chk "management sees management-addressed only" "$(as $MG "select count(*) from inquiries")" 1
chk "hr sees none" "$(as $H "select count(*) from inquiries")" 0
chk "admin sees all" "$(as $A "select count(*) from inquiries")" 2
chk "author sees own" "$(as $S "select count(*) from inquiries")" 2
r=$(as $S2 "insert into inquiry_messages(inquiry_id,body) values ('$I1','nosy')"); has "stranger cannot reply" "$r" "row-level security"
as $TL "insert into inquiry_messages(inquiry_id,body) values ('$I1','Looking into it')" >/dev/null
chk "leader reply moves it to in_progress" "$(adm "select status from inquiries where id='$I1'")" in_progress
chk "author sees the reply" "$(as $S "select count(*) from inquiry_messages where inquiry_id='$I1'")" 1
r=$(as $S "select set_inquiry_status('$I1','in_progress')"); has "author cannot set in_progress" "$r" "cannot set"
as $S "select set_inquiry_status('$I1','resolved')" >/dev/null; chk "author can mark resolved" "$(adm "select status from inquiries where id='$I1'")" resolved
as $TL "select set_inquiry_status('$I1','open')" >/dev/null; chk "leader can set any status" "$(adm "select status from inquiries where id='$I1'")" open
r=$(as $TLV "select set_inquiry_status('$I1','resolved')"); has "wrong leader cannot set status" "$r" "not found"
# ---------- performance import
adm "update profiles set respond_agent_name='sara.ahmed' where id='$S'" >/dev/null
adm "update profiles set respond_agent_name='Youssef Ali (visa)' where id='$V'" >/dev/null
ROWS='[{"user_name":"Sara.Ahmed","team":"Sales","conversations_assigned":100,"conversations_closed":90,"unique_contacts_closed":80,"messages_sent":500,"comments":4,"avg_first_response_s":95,"avg_response_s":120,"avg_resolution_s":3600,"max_resolution_s":9000,"raw":{"Average Response Time":"02:00"},"snoozed":2,"improper":1,"mentor_note":"Check snoozing"},{"user_name":"Youssef Ali (visa)","team":"Visa","conversations_assigned":50,"conversations_closed":50,"avg_response_s":60},{"user_name":"Unknown Person","team":"Sales","conversations_assigned":10}]'
r=$(as $S "select commit_respond_import('day','2026-12-05','x.xlsx','$ROWS')"); has "agent cannot import" "$r" "Only admins"
r=$(as $A "select commit_respond_import('decade','2026-12-05','x.xlsx','$ROWS')"); has "invalid period refused" "$r" "Invalid period"
BID=$(as $A "select commit_respond_import('day','2026-12-05','x.xlsx','$ROWS')" | tail -1)
chk "import stores 3 rows" "$(adm "select count(*) from respond_metrics where batch_id='$BID'")" 3
chk "rows mapped to profiles (case-insensitive respond name)" "$(adm "select count(*) from respond_metrics where batch_id='$BID' and profile_id is not null")" 2
chk "durations kept as seconds" "$(adm "select avg_resolution_s from respond_metrics where user_name='Sara.Ahmed'")" 3600
chk "optional SLA fields saved" "$(adm "select snoozed_chats||'/'||improper_chats from sla_audit where profile_id='$S'")" "2/1"
BID2=$(as $A "select commit_respond_import('day','2026-12-05','again.xlsx','$ROWS')" | tail -1)
chk "re-import replaces the period (1 batch)" "$(adm "select count(*) from import_batches")" 1
chk "no double counted rows" "$(adm "select count(*) from respond_metrics")" 3
chk "agent sees only own metrics" "$(as $S "select count(*) from respond_metrics")" 1
chk "sales TL sees only sales dept rows" "$(as $TL "select count(*) from respond_metrics")" 1
chk "management / hr / ops see all" "$(as $MG "select count(*) from respond_metrics")$(as $H "select count(*) from respond_metrics")$(as $OPS "select count(*) from respond_metrics")" 333
chk "agent reads own SLA audit" "$(as $S "select count(*) from sla_audit")" 1
chk "other agent cannot read SLA audit" "$(as $S2 "select count(*) from sla_audit")" 0
chk "hr cannot read SLA audit" "$(as $H "select count(*) from sla_audit")" 0
r=$(as $TL "insert into sla_audit(profile_id,audit_date,snoozed_chats) values ('$S',current_date,1)"); has "only admin writes SLA audit" "$r" "row-level security"
chk "profile protection still works after rename" "$(as $S "update profiles set role='admin' where id='$S'" | grep -c 'Only admins')" 1
chk "agent can still change own theme" "$(as $S "update profiles set theme_preference='dark' where id='$S' returning theme_preference")" dark
# ---------- AI tables
as $A "insert into ai_evaluations(batch_id,period_type,result,snapshot,model) values ('$BID2','day','{}','{}','claude-sonnet-4-6')" >/dev/null
chk "admin saves evaluation" "$(adm "select count(*) from ai_evaluations")" 1
r=$(as $MG "insert into ai_evaluations(batch_id,period_type,result,snapshot,model) values ('$BID2','day','{}','{}','m')"); has "management cannot run evaluator" "$r" "row-level security"
chk "management / ops can read evaluation" "$(as $MG "select count(*) from ai_evaluations")$(as $OPS "select count(*) from ai_evaluations")" 11
chk "agent / hr / TL cannot read evaluation" "$(as $S "select count(*) from ai_evaluations")$(as $H "select count(*) from ai_evaluations")$(as $TL "select count(*) from ai_evaluations")" 000
as $A "insert into admin_ai_log(question,answer) values ('q','a')" >/dev/null
chk "admin assistant log is admin only" "$(as $A "select count(*) from admin_ai_log")$(as $MG "select count(*) from admin_ai_log")" 10
r=$(as $MG "insert into admin_ai_log(question,answer) values ('q','a')"); has "non-admin cannot write assistant log" "$r" "row-level security"
echo "PASS=$pass FAIL=$fail"
