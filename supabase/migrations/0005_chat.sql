-- ============ Phase 3: Chat, attachments, direct messages ============
-- Channel access rules (replaces the Phase 0 versions; adds visa_manager)
create or replace function can_read_channel(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from channels c where c.id = cid and auth_role() is not null and (
    c.type = 'company'
    or (c.type = 'sales' and (auth_role() in ('admin','team_leader','management','operations','hr','visa_manager') or auth_dept() = 'sales'))
    or (c.type = 'sales_visa' and (auth_role() in ('admin','team_leader','management','operations','hr','visa_manager') or auth_dept() in ('sales','visa')))
    or (c.type = 'dm' and auth.uid() in (c.dm_user_a, c.dm_user_b))))
$$;
create or replace function can_post_channel(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from channels c where c.id = cid and auth_role() is not null and (
    c.type = 'company'
    or (c.type = 'sales' and (auth_role() = 'admin' or (auth_dept() = 'sales' and auth_role() in ('agent','team_leader'))))
    or (c.type = 'sales_visa' and (auth_role() in ('admin','visa_manager') or (auth_dept() in ('sales','visa') and auth_role() in ('agent','team_leader'))))
    or (c.type = 'dm' and auth.uid() in (c.dm_user_a, c.dm_user_b))))
$$;
grant execute on function can_read_channel(uuid), can_post_channel(uuid) to authenticated;

alter table messages
  add column attachments jsonb not null default '[]',
  add column case_id uuid references visa_cases(id) on delete set null,
  add column case_ref text,
  add constraint msg_has_content check (length(trim(body)) > 0 or jsonb_array_length(attachments) > 0),
  add constraint msg_limits check (length(body) <= 4000 and jsonb_array_length(attachments) <= 10);
alter table channels add column last_message_at timestamptz;

create function msg_before_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.case_id is not null then
    if not can_view_case_id(new.case_id) then raise exception 'You cannot link that case'; end if;
    select 'VC-' || case_no into new.case_ref from visa_cases where id = new.case_id;
  end if;
  return new;
end $$;
create trigger msg_bi before insert on messages for each row execute function msg_before_insert();
create function msg_after_insert() returns trigger language plpgsql security definer set search_path = public as $$
begin update channels set last_message_at = new.created_at where id = new.channel_id; return new; end $$;
create trigger msg_ai after insert on messages for each row execute function msg_after_insert();

create table channel_reads (
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  channel_id uuid not null references channels(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, channel_id)
);
alter table channel_reads enable row level security;
create policy cr_own on channel_reads for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create function mark_read(p_channel uuid) returns void language sql as $$
  insert into channel_reads(user_id, channel_id, last_read_at) values (auth.uid(), p_channel, now())
  on conflict (user_id, channel_id) do update set last_read_at = now()
$$;
-- Runs as the caller, so message/channel RLS decides what is counted
create function unread_counts() returns table(channel_id uuid, channel_type channel_type, n int) language sql stable as $$
  select m.channel_id, c.type, count(*)::int
  from messages m join channels c on c.id = m.channel_id
  left join channel_reads r on r.channel_id = m.channel_id and r.user_id = auth.uid()
  where m.sender_id <> auth.uid()
    and m.created_at > coalesce(r.last_read_at, (select created_at from profiles where id = auth.uid()))
  group by m.channel_id, c.type
$$;
grant execute on function mark_read(uuid), unread_counts() to authenticated;

create function get_or_create_dm(p_other uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; k text; cid uuid;
begin
  if auth_role() is null then raise exception 'Not allowed'; end if;
  if p_other = auth.uid() then raise exception 'You cannot message yourself'; end if;
  if not exists (select 1 from profiles where id = p_other and is_active) then raise exception 'That user is not available'; end if;
  a := least(auth.uid(), p_other); b := greatest(auth.uid(), p_other); k := a::text || ':' || b::text;
  insert into channels(type, dm_user_a, dm_user_b, dm_pair_key) values ('dm', a, b, k) on conflict (dm_pair_key) do nothing;
  select id into cid from channels where dm_pair_key = k;
  return cid;
end $$;
revoke all on function get_or_create_dm(uuid) from public, anon; grant execute on function get_or_create_dm(uuid) to authenticated;

-- Private media bucket; folder = channel id, so channel rules decide access (admins get no DM file access)
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values ('chat-media','chat-media',false,52428800,
  array['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/quicktime','video/webm','application/pdf','text/plain',
        'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy chat_media_read on storage.objects for select to authenticated using (bucket_id = 'chat-media' and can_read_channel(((storage.foldername(name))[1])::uuid));
create policy chat_media_insert on storage.objects for insert to authenticated with check (bucket_id = 'chat-media' and can_post_channel(((storage.foldername(name))[1])::uuid));
