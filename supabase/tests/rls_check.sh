P="su postgres -c"
adm(){ printf '%s;
' "$1" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1; }
as(){ local u=$1; shift; printf "set role authenticated;
select set_config('request.jwt.claim.sub','%s',false);
%s;
" "$u" "$*" > /tmp/q.sql; chmod 644 /tmp/q.sql; su postgres -c "psql -q -At -d t -f /tmp/q.sql" 2>&1 | sed 1d | grep -v '^$'; }
pass=0; fail=0
chk(){ if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (expected '$3' got '$2')"; fi; }
has(){ if echo "$2" | grep -q "$3"; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (wanted '$3' in: $(echo "$2"|head -2))"; fi; }
mk(){ adm "insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values ('$1','$2',jsonb_build_object('full_name','$3'),jsonb_build_object('role','$4','department','$5'))"; }
A=00000000-0000-0000-0000-00000000000a; S=00000000-0000-0000-0000-00000000000b; V=00000000-0000-0000-0000-00000000000c
M=00000000-0000-0000-0000-00000000000d; H=00000000-0000-0000-0000-00000000000e; S2=00000000-0000-0000-0000-00000000000f
mk $A a@x 'Mohamed Rizk' admin management; mk $S s@x 'Sara Ahmed' agent sales; mk $V v@x 'Youssef Ali' agent visa
mk $M m@x 'Mariam Al-Qattan' visa_manager visa; mk $H h@x 'Nour Hassan' hr hr; mk $S2 s2@x 'Omar Sales' agent sales
# --- templates
r=$(as $S "insert into visa_requirements(country,visa_type,checklist) values ('X','Y','[]')"); has "sales agent cannot create templates" "$r" "row-level security"
TPL='[{"kind":"document","label":"Passport","mandatory":true},{"kind":"document","label":"Old visas","mandatory":false},{"kind":"info","label":"Full address","mandatory":true},{"kind":"photo","label":"Photo","mandatory":true}]'
as $M "insert into visa_requirements(id,country,visa_type,checklist,photo_specs) values ('11111111-1111-1111-1111-111111111111','Schengen','Tourist','$TPL','35x45')" >/dev/null
chk "visa manager creates template" "$(adm "select count(*) from visa_requirements where id='11111111-1111-1111-1111-111111111111'")" 1
r=$(adm "update visa_requirements set nationality='Egyptian'"); has "template nationality locked to Kuwaiti" "$r" "check constraint"
# --- case workflow
CID=$(as $S "select start_visa_case('11111111-1111-1111-1111-111111111111','Abdullah Al-Mutairi','+965 5551','Salmiya Block 5 St 12',null,null,null)" | tail -1)
chk "case items cloned from template" "$(adm "select count(*) from visa_case_items where case_id='$CID'")" 4
chk "visa agent cannot see a case still being collected" "$(as $V "select count(*) from visa_cases")" 0
chk "other sales agent cannot see it" "$(as $S2 "select count(*) from visa_cases")" 0
chk "hr cannot see it" "$(as $H "select count(*) from visa_cases")" 0
chk "owner sees it" "$(as $S "select count(*) from visa_cases")" 1
chk "admin sees it" "$(as $A "select count(*) from visa_cases")" 1
r=$(as $S "insert into visa_cases(country,visa_type,client_name,client_phone,client_address) values ('a','b','c','d','e')"); has "no direct case inserts" "$r" "row-level security"
IT=$(adm "select id from visa_case_items where case_id='$CID' and kind='info'")
r=$(as $S "select tick_item('$IT','sales',true)"); has "cannot tick client detail before entering it" "$r" "Enter the client detail"
as $S "select set_item_value('$IT','Salmiya, Block 5')" >/dev/null
for i in $(adm "select id from visa_case_items where case_id='$CID' and mandatory and sales_done=false order by position"); do as $S "select tick_item('$i','sales',true)" >/dev/null; done
r=$(as $V "select tick_item('$IT','sales',true)"); has "visa agent cannot edit sales checklist" "$r" "locked"
r=$(as $S2 "select submit_to_visa('$CID')"); has "other agent cannot submit someone else's case" "$r" "cannot submit"
as $S "select submit_to_visa('$CID')" >/dev/null
chk "status submitted" "$(adm "select status from visa_cases where id='$CID'")" submitted
chk "visa agent sees case once submitted" "$(as $V "select count(*) from visa_cases")" 1
r=$(as $S "select tick_item('$IT','sales',false)"); has "sales locked after submit" "$r" "locked"
r=$(as $V "select finish_visa_application('$CID', current_date + 5, '10:30', 'VFS-123')"); has "cannot finish before processing starts" "$r" "cannot finish"
as $V "select claim_case('$CID')" >/dev/null
r=$(as $V "select finish_visa_application('$CID', current_date + 5, '10:30', 'VFS-123')"); has "COMPLETION LOCK: finish blocked with unverified items" "$r" "not verified yet"
FIRST=$(adm "select id from visa_case_items where case_id='$CID' order by position limit 1")
as $V "select tick_item('$FIRST','visa',true)" >/dev/null
r=$(as $V "select finish_visa_application('$CID', current_date + 5, '10:30', 'VFS-123')"); has "still blocked after one tick" "$r" "not verified yet"
for i in $(adm "select id from visa_case_items where case_id='$CID' and mandatory and visa_done=false"); do as $V "select tick_item('$i','visa',true)" >/dev/null; done
as $V "select finish_visa_application('$CID', current_date + 5, '10:30', 'VFS-123')" >/dev/null
chk "optional item not required: finished and booked" "$(adm "select status from visa_cases where id='$CID'")" booked
r=$(as $V "select review_case('$CID','approve')"); has "visa agent cannot sign off" "$r" "cannot review"
r=$(as $S "select review_case('$CID','approve')"); has "sales agent cannot sign off" "$r" "cannot review"
r=$(as $M "select review_case('$CID','return_sales','x')"); has "return needs real notes" "$r" "correction notes"
as $M "select review_case('$CID','return_sales','Photo is blurry, recollect')" >/dev/null
chk "returned to sales" "$(adm "select status||':'||returned_to from visa_cases where id='$CID'")" returned:sales
as $S "select tick_item('$FIRST','sales',false)" >/dev/null; as $S "select tick_item('$FIRST','sales',true)" >/dev/null
as $S "select submit_to_visa('$CID')" >/dev/null; as $V "select claim_case('$CID')" >/dev/null; as $V "select finish_visa_application('$CID', current_date + 5, '10:30', 'VFS-123')" >/dev/null
as $M "select review_case('$CID','approve','Verified')" >/dev/null
chk "manager verifies a booked case (status stays booked)" "$(adm "select status from visa_cases where id='$CID'")" booked
chk "reviewer recorded" "$(adm "select reviewed_by from visa_cases where id='$CID'")" $M
LOG=$(adm "select string_agg(action,',' order by id) from visa_case_log where case_id='$CID'")
for a in case_created detail_updated item_collected submitted_to_visa visa_processing_started item_verified appointment_booked returned_to_sales_agent return_sales approved_signed_off; do has "log has $a" "$LOG" "$a"; done
has "log records actor names" "$(adm "select string_agg(distinct actor_name,',') from visa_case_log where case_id='$CID'")" "Mariam Al-Qattan"
r=$(adm "update visa_case_log set detail='x'"); has "LOG IMMUTABLE: update blocked even for superuser" "$r" "permanent"
r=$(adm "delete from visa_case_log"); has "LOG IMMUTABLE: delete blocked" "$r" "permanent"
chk "hr cannot read log" "$(as $H "select count(*) from visa_case_log")" 0
chk "manager reads log" "$(as $M "select count(*)>5 from visa_case_log")" t
# --- chat channels
chan(){ adm "select id from channels where type='$1'"; }
CO=$(chan company); SA=$(chan sales); SV=$(chan sales_visa)
chk "visa agent: sees company + sales_visa only" "$(as $V "select string_agg(type::text,',' order by type) from channels")" "company,sales_visa"
chk "sales agent sees all three" "$(as $S "select count(*) from channels")" 3
chk "hr reads sales channel" "$(as $H "select can_read_channel('$SA')")" t
chk "hr cannot post in sales" "$(as $H "select can_post_channel('$SA')")" f
chk "visa manager can post in sales_visa" "$(as $M "select can_post_channel('$SV')")" t
chk "visa agent cannot post in #sales" "$(as $V "select can_post_channel('$SA')")" f
r=$(as $V "insert into messages(channel_id,sender_id,body) values ('$SA','$V','hi')"); has "RLS blocks posting to #sales for visa agent" "$r" "row-level security"
r=$(as $S "insert into messages(channel_id,sender_id,body) values ('$SV','$A','spoof')"); has "cannot spoof sender" "$r" "row-level security"
r=$(as $S "insert into messages(channel_id,sender_id,body) values ('$SV','$S','')"); has "empty message rejected" "$r" "msg_has_content"
ATT='[{"path":"p","name":"scan.png","mime":"image/png","size":10}]'
as $S "insert into messages(channel_id,sender_id,body,attachments,case_id) values ('$SV','$S','Is this passport page OK?','$ATT','$CID')" >/dev/null
chk "case reference set by database" "$(adm "select case_ref from messages where channel_id='$SV'")" "VC-1001"
r=$(as $S2 "insert into messages(channel_id,sender_id,body,case_id) values ('$SV','$S2','link','$CID')"); has "cannot link a case you cannot see" "$r" "cannot link"
chk "visa agent receives it" "$(as $V "select count(*) from messages")" 1
chk "unread for visa agent" "$(as $V "select n from unread_counts()")" 1
as $V "select mark_read('$SV')" >/dev/null
chk "unread cleared after mark_read" "$(as $V "select count(*) from unread_counts()")" 0
chk "last_message_at maintained" "$(adm "select last_message_at is not null from channels where id='$SV'")" t
# --- DMs
DM=$(as $S "select get_or_create_dm('$V')" | tail -1); DM2=$(as $V "select get_or_create_dm('$S')" | tail -1)
chk "same DM from both sides" "$DM2" "$DM"
r=$(as $S "select get_or_create_dm('$S')"); has "cannot DM yourself" "$r" "yourself"
as $S "insert into messages(channel_id,sender_id,body) values ('$DM','$S','private hello')" >/dev/null
chk "recipient reads DM" "$(as $V "select body from messages where channel_id='$DM'")" "private hello"
chk "admin cannot read DM" "$(as $A "select count(*) from messages where channel_id='$DM'")" 0
chk "admin cannot see DM channel" "$(as $A "select count(*) from channels where type='dm'")" 0
chk "third party cannot read DM" "$(as $S2 "select count(*) from messages where channel_id='$DM'")" 0
chk "visa manager cannot read DM" "$(as $M "select count(*) from channels where type='dm'")" 0
r=$(as $S2 "insert into messages(channel_id,sender_id,body) values ('$DM','$S2','intruder')"); has "third party cannot post into DM" "$r" "row-level security"
chk "DM unread for recipient" "$(as $V "select n from unread_counts() where channel_type='dm'")" 1
r=$(as $A "select * from admin_read_dm('$DM','no')"); has "admin DM review needs a reason" "$r" "reason is required"
r=$(as $S "select * from admin_read_dm('$DM','curious about gossip')"); has "non-admin cannot use DM review" "$r" "admin only"
chk "audited admin review works" "$(as $A "select body from admin_read_dm('$DM','Investigating escalation about VC-1001')")" "private hello"
has "admin review is audit-logged with reason" "$(adm "select details->>'reason' from audit_log where action='admin_dm_read'")" "Investigating escalation"
chk "AI/other roles still blocked after review" "$(as $A "select count(*) from messages where channel_id='$DM'")" 0
# --- storage
chk "participant uploads to DM folder" "$(as $S "insert into storage.objects(bucket_id,name) values ('chat-media','$DM/a-b.png') returning 1")" 1
r=$(as $S2 "insert into storage.objects(bucket_id,name) values ('chat-media','$DM/evil.png')"); has "outsider cannot upload to DM folder" "$r" "row-level security"
chk "participant reads DM file" "$(as $V "select count(*) from storage.objects where bucket_id='chat-media'")" 1
chk "admin cannot read DM file" "$(as $A "select count(*) from storage.objects where bucket_id='chat-media'")" 0
r=$(as $H "insert into storage.objects(bucket_id,name) values ('chat-media','$SA/a.png')"); has "hr cannot upload to #sales" "$r" "row-level security"
chk "case-files: visa agent reads submitted case files" "$(as $S "insert into storage.objects(bucket_id,name) values ('case-files','$CID/doc.png') returning 1")" 1
chk "case-files hidden from hr" "$(as $H "select count(*) from storage.objects where bucket_id='case-files'")" 0
echo "PASS=$pass FAIL=$fail"
