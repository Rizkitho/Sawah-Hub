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
sh(){ # user dept label start_offset_hours len_hours  (by admin)
 adm "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) select '$1','$2',(($NOWC + interval '$4 hours'))::date,'$3',(($NOWC + interval '$4 hours'))::time,(($NOWC + interval '$4 hours' + interval '$5 hours'))::time returning id" | head -1; }
# ---------- roster permissions + time logic
r=$(as $S "insert into shifts(user_id,department,shift_date,shift_label,start_time,end_time) values ('$S','sales',current_date,'x','09:00','17:00')"); has "agent cannot create shifts" "$r" "row-level security"
adm "update profiles set respond_agent_name='sara.ahmed' where id='$S'" >/dev/null
ROWS='[{"user_name":"Sara.Ahmed","conversations_assigned":120,"avg_first_assign_first_response_s":48.5,"comment":"busy"},{"user_name":"Hassan Sales","conversations_assigned":70,"avg_first_assign_first_response_s":70,"comment":"  "},{"user_name":"Stranger","conversations_assigned":5},{"user_name":"stranger","conversations_assigned":9}]'
r=$(as $S "select commit_daily_report('2026-12-14','x.xlsx','$ROWS')"); has "agent cannot add the report" "$r" "Only the admin"
r=$(as $TL "select commit_daily_report('2026-12-14','x.xlsx','$ROWS')"); has "team leader cannot add the report" "$r" "Only the admin"
r=$(as $MG "select commit_daily_report('2026-12-14','x.xlsx','$ROWS')"); has "management cannot add the report" "$r" "Only the admin"
r=$(as $A "select commit_daily_report('2026-12-14','x.xlsx','[]')"); has "empty report refused" "$r" "1 to 500"
chk "admin saves report (duplicate user keeps one row)" "$(as $A "select commit_daily_report('2026-12-14','x.xlsx','$ROWS')" | tail -1)" 3
chk "row mapped by respond.io name (case-insensitive)" "$(adm "select profile_id from daily_conversation_reports where lower(user_name)='sara.ahmed'")" $S
chk "blank comment stored as null" "$(adm "select count(*) from daily_conversation_reports where comment is null")" 2
chk "unknown user stays unmatched" "$(adm "select count(*) from daily_conversation_reports where profile_id is null")" 2
chk "decimal seconds kept" "$(adm "select avg_first_assign_first_response_s from daily_conversation_reports where lower(user_name)='sara.ahmed'")" 48.5
as $A "select commit_daily_report('2026-12-14','again.xlsx','[{\"user_name\":\"Sara.Ahmed\",\"conversations_assigned\":99}]')" >/dev/null
chk "same date replaces the report" "$(adm "select count(*) from daily_conversation_reports where report_date='2026-12-14'")" 1
as $A "select commit_daily_report('2026-12-15','n.xlsx','[{\"user_name\":\"Sara.Ahmed\",\"conversations_assigned\":10}]')" >/dev/null
chk "different dates are kept separately" "$(adm "select count(*) from daily_conversation_reports")" 2
chk "PRIVATE: admin reads it" "$(as $A "select count(*) from daily_conversation_reports")" 2
chk "PRIVATE: agent / TL / management / HR / ops read nothing" "$(as $S "select count(*) from daily_conversation_reports")$(as $TL "select count(*) from daily_conversation_reports")$(as $MG "select count(*) from daily_conversation_reports")$(as $H "select count(*) from daily_conversation_reports")$(as $OPS "select count(*) from daily_conversation_reports")" 00000
r=$(as $S "insert into daily_conversation_reports(report_date,user_name,conversations_assigned) values ('2026-12-14','x',1)"); has "agent cannot insert directly" "$r" "row-level security"
r=$(as $MG "delete from daily_conversation_reports"); chk "management cannot delete" "$(adm "select count(*) from daily_conversation_reports")" 2
r=$(as $A "insert into daily_conversation_reports(report_date,user_name,conversations_assigned) values ('2026-12-16','neg',-1)"); has "negative counts refused" "$r" "check constraint"
has "import recorded in the audit log" "$(adm "select string_agg(action,',') from audit_log")" "daily_report_import"
as $S "insert into daily_submissions(work_date,chats_handled,sales_added) values (current_date,40,3)" >/dev/null
chk "admin can read the sales submissions to compare with" "$(as $A "select chats_handled from daily_submissions where user_id='$S'")" 40
echo "PASS=$pass FAIL=$fail"
