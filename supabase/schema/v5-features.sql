-- ============================================================
-- Coin Swap v5 — major update migration
--  1) site_config (owner-configurable settings) + submission reward 750
--  2) flexible game submissions (name-only / link / github / code)
--  3) marketplace listing types incl. chat-based listings
--  4) chat servers (owner-created) + channels
--  5) DM privacy + ping preferences
--  6) mention notifications (@user, @mods) incl. forced staff pings
--  7) forced owner conversations
--  8) punishments: bans/mutes (temp + permanent), pardons, conversions
--  9) owner password management (bcrypt via pgcrypto)
-- 10) announcement targeting (roles + specific users) + dismissals
-- 11) avatars (PNG dataURL, validated)
-- 12) cosmetics sync (profile card returns equipped cosmetics)
-- 13) owner user-detail RPC for the admin panel
-- 14) website-wide playtime via heartbeat
-- 15) shop item link/icon_url + 400+ new achievements
-- ============================================================

-- ---------- 1) site_config ----------
create table if not exists public.site_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.site_config (key, value) values
  ('submission_reward', '750'),
  ('name_only_reward_max', '50'),
  ('code_reward_max', '500')
on conflict (key) do nothing;

alter table public.site_config enable row level security;
drop policy if exists "config_read" on public.site_config;
create policy "config_read" on public.site_config for select using (true);

create or replace function public.app_get_config(p_key text)
returns jsonb
language sql security definer set search_path = public as $$
  select value from public.site_config where key = p_key
$$;
revoke execute on function public.app_get_config(text) from public, anon;
grant execute on function public.app_get_config(text) to authenticated;

create or replace function public.app_admin_set_config(p_key text, p_value jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or not public.has_perm('settings.manage') then raise exception 'Not allowed'; end if;
  insert into public.site_config (key, value) values (left(p_key, 60), p_value)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'config_set', p_key || ' = ' || p_value::text, 'config:' || p_key);
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_admin_set_config(text, jsonb) from public, anon;
grant execute on function public.app_admin_set_config(text, jsonb) to authenticated;

-- ---------- 2) flexible game submissions ----------
alter table public.game_submissions add column if not exists kind text not null default 'code';
-- kind: 'name' | 'link' | 'github' | 'code'

create or replace function public.app_submit_game(
  p_title text, p_description text, p_code text, p_link text, p_kind text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); today int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  p_title := left(trim(p_title), 60);
  if p_title = '' then raise exception 'Title required'; end if;
  p_code := coalesce(p_code, '');
  p_link := left(coalesce(p_link, ''), 300);
  if length(p_code) > 5 * 1024 * 1024 then raise exception 'Game code exceeds 5 MB'; end if;
  -- name-only submissions are allowed: no code/link required
  if p_code <> '' and p_link = '' then p_kind := 'code'; end if;
  if p_link <> '' and p_code = '' then
    p_kind := case when p_link ilike '%github.com%' or p_link ilike '%gitlab.com%' then 'github' else 'link' end;
  end if;
  if p_code = '' and p_link = '' then p_kind := 'name'; end if;
  if p_kind is null then p_kind := 'code'; end if;
  select count(*) into today from public.game_submissions
    where user_id = me and created_at > now() - interval '24 hours';
  if today >= 3 then raise exception 'Submission limit reached for today'; end if;
  insert into public.game_submissions (user_id, username, title, description, code, link, size_bytes, kind)
  values (me, (select username from public.profiles where id = me), p_title,
    left(coalesce(p_description, ''), 500), p_code, p_link, length(p_code), p_kind);
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'game_submitted', p_title, p_title, 'admin:submissions');
  return json_build_object('ok', true, 'kind', p_kind);
end $$;

-- review: reward comes from site_config (default 750)
create or replace function public.app_review_submission(p_id bigint, p_action text, p_note text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); s record; reward int;
begin
  if me is null or not public.has_perm('submissions.review') then raise exception 'Not allowed'; end if;
  if p_action not in ('approved','rejected','dismissed') then raise exception 'Bad action'; end if;
  select * into s from public.game_submissions where id = p_id;
  if s.id is null then raise exception 'Not found'; end if;
  update public.game_submissions set status = p_action, review_note = left(coalesce(p_note, ''), 300)
    where id = p_id;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'submission_' || p_action, s.title, s.username, 'admin:submissions');
  if p_action = 'approved' and s.user_id is not null then
    insert into public.community_games (submission_id, title, description, creator)
    values (s.id, s.title, left(s.description, 500), s.username);
    select greatest(0, least(100000, coalesce((select (value)::int from public.site_config where key = 'submission_reward'), 750))) into reward;
    update public.profiles set coins = coins + reward,
      total_coins_earned = total_coins_earned + reward
    where id = s.user_id;
    insert into public.transactions (user_id, amount, type, description)
    values (s.user_id, reward, 'submission', 'Game approved: ' || s.title);
  end if;
  return json_build_object('ok', true, 'reward', reward);
end $$;

-- ---------- 3) marketplace listing types ----------
alter table public.listings add column if not exists delivery text not null default 'direct';
-- delivery: 'direct' | 'link' | 'file' | 'digital' | 'service' | 'chat'
alter table public.listings add column if not exists link_url text not null default '';
alter table public.listings add column if not exists instructions text not null default '';

-- chat-based purchase: after coins move, open a DM between buyer & seller
-- and post a system message with the seller's instructions.
create or replace function public.app_buy_listing_chat(p_listing_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); l record; other uuid;
  sid uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  select * into l from public.listings where id = p_listing_id;
  if l.id is null or l.status <> 'open' then raise exception 'Listing not available'; end if;
  if l.delivery <> 'chat' then raise exception 'Not a chat listing'; end if;
  perform app_buy_listing(p_listing_id);
  -- find or create the DM between buyer and seller
  other := l.seller;
  select s.id into sid from public.chat_spaces s
    join public.chat_members a on a.space_id = s.id and a.user_id = me
    join public.chat_members b on b.space_id = s.id and b.user_id = other
    where s.kind = 'dm' limit 1;
  if sid is null then
    insert into public.chat_spaces (kind, title, pair_key, created_by)
    values ('dm', '', least(me::text, other::text) || ':' || greatest(me::text, other::text), me)
    returning id into sid;
    insert into public.chat_members (space_id, user_id) values (sid, me), (sid, other);
  end if;
  insert into public.chat_msgs (space_id, sender, body)
  values (sid, other,
    '[Chat listing] "' || l.title || '" was purchased for ' || l.price || ' coins. ' ||
    left(l.instructions, 400));
  return json_build_object('ok', true, 'space_id', sid);
end $$;
revoke execute on function public.app_buy_listing_chat(uuid) from public, anon;
grant execute on function public.app_buy_listing_chat(uuid) to authenticated;

-- ---------- 4) chat servers + channels ----------
alter table public.chat_spaces add column if not exists parent_id uuid references public.chat_spaces(id) on delete cascade;
-- widen the kind check to support servers & channels
alter table public.chat_spaces drop constraint if exists chat_spaces_kind_check;
alter table public.chat_spaces add constraint chat_spaces_kind_check
  check (kind in ('dm', 'group', 'server', 'channel'));

create or replace function public.chat_member_guard()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  kind text; cnt int; parent_kind text;
begin
  select s.kind into kind from public.chat_spaces s where s.id = new.space_id;
  if kind = 'group' then
    select count(*) into cnt from public.chat_members where space_id = new.space_id;
    if cnt >= 10 then raise exception 'Groups are limited to 10 people'; end if;
  elsif kind = 'dm' then
    select count(*) into cnt from public.chat_members where space_id = new.space_id;
    if cnt >= 2 then raise exception 'A DM has exactly 2 people'; end if;
  elsif kind = 'channel' then
    select p.kind into parent_kind from public.chat_spaces p where p.id = (
      select parent_id from public.chat_spaces where id = new.space_id);
    if parent_kind is distinct from 'server' then
      raise exception 'Channels must belong to a server';
    end if;
  end if;
  return new;
end $$;

-- channels inherit members of their parent server: channel membership rows are
-- managed by RPCs, RLS on channel spaces checks parent membership
drop policy if exists "spaces_read" on public.chat_spaces;
create policy "spaces_read" on public.chat_spaces for select using (
  exists (select 1 from public.chat_members m where m.space_id = id and m.user_id = public.my_profile_id())
  or (
    kind = 'channel' and parent_id is not null and exists (
      select 1 from public.chat_members m2
      where m2.space_id = parent_id and m2.user_id = public.my_profile_id())
  )
);

create or replace function public.app_owner_create_server(p_title text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); sid uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can create servers';
  end if;
  p_title := left(trim(p_title), 40);
  if p_title = '' then raise exception 'Server name required'; end if;
  insert into public.chat_spaces (kind, title, created_by) values ('server', p_title, me)
  returning id into sid;
  insert into public.chat_members (space_id, user_id) values (sid, me);
  -- default general channel
  insert into public.chat_spaces (kind, title, parent_id, created_by) values ('channel', 'general', sid, me);
  insert into public.chat_members (space_id, user_id)
  select cc.id, me from public.chat_spaces cc where cc.parent_id = sid;
  return json_build_object('ok', true, 'space_id', sid);
end $$;
revoke execute on function public.app_owner_create_server(text) from public, anon;
grant execute on function public.app_owner_create_server(text) to authenticated;

create or replace function public.app_owner_create_channel(p_server_id uuid, p_name text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); cid uuid; ok boolean;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can create channels';
  end if;
  select true into ok from public.chat_spaces where id = p_server_id and kind = 'server';
  if ok is not true then raise exception 'Server not found'; end if;
  p_name := left(trim(p_name), 30);
  if p_name = '' then raise exception 'Channel name required'; end if;
  insert into public.chat_spaces (kind, title, parent_id, created_by)
  values ('channel', p_name, p_server_id, me) returning id into cid;
  -- every server member joins the new channel
  insert into public.chat_members (space_id, user_id)
  select cid, user_id from public.chat_members where space_id = p_server_id;
  return json_build_object('ok', true, 'space_id', cid);
end $$;
revoke execute on function public.app_owner_create_channel(uuid, text) from public, anon;
grant execute on function public.app_owner_create_channel(uuid, text) to authenticated;

create or replace function public.app_owner_invite_server(p_server_id uuid, p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); target uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can invite to servers';
  end if;
  select id into target from public.profiles where lower(username) = lower(p_username);
  if target is null then raise exception 'User not found'; end if;
  insert into public.chat_members (space_id, user_id)
  select id, target from public.chat_spaces where id = p_server_id and kind = 'server'
  on conflict do nothing;
  insert into public.chat_members (space_id, user_id)
  select c.id, target from public.chat_spaces c
  where c.parent_id = p_server_id and c.kind = 'channel'
  on conflict do nothing;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_owner_invite_server(uuid, text) from public, anon;
grant execute on function public.app_owner_invite_server(uuid, text) to authenticated;

-- my spaces: include servers + channels (with parent info)
create or replace function public.app_chat_my_spaces()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select s.id, s.kind, s.title, s.parent_id,
      (select json_agg(json_build_object(
        'username', p2.username, 'display_name', p2.display_name,
        'role', p2.role, 'hide_admin_badge', p2.hide_admin_badge))
       from public.chat_members m2 join public.profiles p2 on p2.id = m2.user_id
       where m2.space_id = coalesce(s.parent_id, s.id)) as members
    from public.chat_spaces s
    where exists (
      select 1 from public.chat_members m
      where m.space_id = coalesce(s.parent_id, s.id) and m.user_id = public.my_profile_id())
    order by s.created_at
  ) x
$$;

-- ---------- 5) DM privacy + ping prefs ----------
alter table public.profiles
  add column if not exists allow_dms text not null default 'everyone',
  add column if not exists pings_enabled boolean not null default true;

create or replace function public.app_set_chat_prefs(
  p_allow_dms text, p_pings boolean
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_allow_dms not in ('everyone', 'friends', 'none') then raise exception 'Bad value'; end if;
  update public.profiles set allow_dms = p_allow_dms, pings_enabled = coalesce(p_pings, true)
  where id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_set_chat_prefs(text, boolean) from public, anon;
grant execute on function public.app_set_chat_prefs(text, boolean) to authenticated;

-- enforce DM privacy in app_chat_create_dm
create or replace function public.app_chat_create_dm(p_target_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); other record; existing uuid;
  friends boolean;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  select * into other from public.profiles where lower(username) = lower(p_target_username);
  if other.id is null then raise exception 'User not found'; end if;
  if other.id = me then raise exception 'You cannot DM yourself'; end if;
  -- the staff override: staff can always DM (they may need to reach users)
  if other.allow_dms <> 'everyone' then
    select exists (
      select 1 from public.friends f
      where ((f.user_id = me and f.other_id = other.id) or (f.user_id = other.id and f.other_id = me))
        and f.status = 'accepted'
    ) into friends;
    if other.allow_dms = 'none' then
      if (select role from public.profiles where id = me) not in ('owner', 'admin') then
        raise exception 'This user does not accept direct messages';
      end if;
    elsif other.allow_dms = 'friends' and not friends then
      if (select role from public.profiles where id = me) not in ('owner', 'admin') then
        raise exception 'This user only accepts DMs from friends';
      end if;
    end if;
  end if;
  select s.id into existing from public.chat_spaces s
    join public.chat_members a on a.space_id = s.id and a.user_id = me
    join public.chat_members b on b.space_id = s.id and b.user_id = other.id
    where s.kind = 'dm' limit 1;
  if existing is not null then
    return json_build_object('space_id', existing);
  end if;
  insert into public.chat_spaces (kind, title, pair_key, created_by)
  values ('dm', '', least(me::text, other.id::text) || ':' || greatest(me::text, other.id::text), me)
  returning id into existing;
  insert into public.chat_members (space_id, user_id) values (existing, me), (existing, other.id);
  return json_build_object('space_id', existing);
end $$;

-- ---------- 6) mention notifications ----------
create or replace function public.notify_mentions()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  sender record;
  body text;
  tok text;
  mentioned record;
  n int := 0;
  is_staff boolean;
  force_ping boolean;
  src text;
begin
  select p.*, p.role = any(array['owner','admin']) into sender
    from public.profiles p where p.id = new.sender;
  if sender.id is null then return new; end if;
  is_staff := sender.role in ('owner','admin');
  IF TG_TABLE_NAME = 'messages' THEN body := new.text; ELSE body := coalesce(new.body, ''); END IF;
  IF TG_TABLE_NAME = 'messages' THEN src := 'chat:global'; ELSE src := 'chat:' || new.space_id::text; END IF;

  -- @mods: ping every staff member (forced delivery)
  if body ilike '%@mods%' then
    insert into public.notifications (user_id, type, text, link)
    select p2.id, 'mention',
      left(sender.username || ' pinged @mods: ' || left(body, 120), 200), src
    from public.profiles p2
    where p2.role in ('owner','admin') and p2.id <> sender.id
      and (p2.pings_enabled or is_staff);
  end if;

  for tok in select (regexp_matches(body, '@([a-zA-Z0-9_]{2,20})', 'g'))[1] loop
    exit when n >= 10;
    if lower(tok) = 'mods' then continue; end if;
    select * into mentioned from public.profiles
      where lower(username) = lower(tok) and id <> sender.id limit 1;
    if mentioned.id is not null then
      -- forced delivery when a staff member pings someone
      force_ping := is_staff;
      if mentioned.pings_enabled or force_ping then
        insert into public.notifications (user_id, type, text, link)
        values (mentioned.id, 'mention',
          left(sender.username || ' mentioned you: ' || left(body, 120), 200), src);
        n := n + 1;
      end if;
    end if;
  end loop;
  return new;
end $$;

drop trigger if exists trg_notify_mentions_space on public.chat_msgs;
create trigger trg_notify_mentions_space after insert on public.chat_msgs
  for each row execute function public.notify_mentions();

drop trigger if exists trg_notify_mentions_global on public.messages;
create trigger trg_notify_mentions_global after insert on public.messages
  for each row execute function public.notify_mentions();

-- ---------- 7) forced owner conversations ----------
create table if not exists public.forced_chats (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  space_id uuid references public.chat_spaces(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists forced_chats_target_idx on public.forced_chats (target_id, active);
alter table public.forced_chats enable row level security;
drop policy if exists "forced_chat_read" on public.forced_chats;
create policy "forced_chat_read" on public.forced_chats for select using (
  target_id = public.my_profile_id() or owner_id = public.my_profile_id()
);

create or replace function public.app_owner_force_chat(p_username text, p_message text default '')
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); target record; sid uuid; fc bigint;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can force conversations';
  end if;
  select * into target from public.profiles where lower(username) = lower(p_username);
  if target.id is null then raise exception 'User not found'; end if;
  if target.id = me then raise exception 'You cannot force a conversation with yourself'; end if;
  -- end any other active forced chats for this target first
  update public.forced_chats set active = false, ended_at = now()
    where target_id = target.id and active = true;
  -- reuse or create the DM
  select s.id into sid from public.chat_spaces s
    join public.chat_members a on a.space_id = s.id and a.user_id = me
    join public.chat_members b on b.space_id = s.id and b.user_id = target.id
    where s.kind = 'dm' limit 1;
  if sid is null then
    insert into public.chat_spaces (kind, title, pair_key, created_by)
    values ('dm', '', least(me::text, target.id::text) || ':' || greatest(me::text, target.id::text), me)
    returning id into sid;
    insert into public.chat_members (space_id, user_id) values (sid, me), (sid, target.id);
  end if;
  insert into public.forced_chats (owner_id, target_id, space_id)
  values (me, target.id, sid) returning id into fc;
  if coalesce(p_message, '') <> '' then
    insert into public.chat_msgs (space_id, sender, body)
    values (sid, me, left(p_message, 300));
  end if;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'forced_chat_opened', 'Forced conversation with ' || target.username, target.username, 'chat:' || sid::text);
  return json_build_object('ok', true, 'space_id', sid, 'id', fc);
end $$;
revoke execute on function public.app_owner_force_chat(text, text) from public, anon;
grant execute on function public.app_owner_force_chat(text, text) to authenticated;

create or replace function public.app_owner_end_force_chat(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can end forced conversations';
  end if;
  update public.forced_chats set active = false, ended_at = now()
  where target_id = (select id from public.profiles where lower(username) = lower(p_username))
    and active = true;
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'ended', n);
end $$;
revoke execute on function public.app_owner_end_force_chat(text) from public, anon;
grant execute on function public.app_owner_end_force_chat(text) to authenticated;

-- client polls this (piggybacked on heartbeat too): returns the active forced
-- chat for the caller, auto-expiring anything older than 12h as a safety net
create or replace function public.app_check_forced_chat()
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null then return json_build_object('active', false); end if;
  update public.forced_chats set active = false, ended_at = now()
    where active = true and created_at < now() - interval '12 hours';
  select f.*, p.username as owner_username into r
    from public.forced_chats f join public.profiles p on p.id = f.owner_id
    where f.target_id = me and f.active = true
    order by f.created_at desc limit 1;
  if r is null then return json_build_object('active', false); end if;
  return json_build_object('active', true, 'space_id', r.space_id,
    'owner_username', r.owner_username, 'since', r.created_at);
end $$;
revoke execute on function public.app_check_forced_chat() from public, anon;
grant execute on function public.app_check_forced_chat() to authenticated;

-- ---------- 8) punishments: bans & mutes ----------
create table if not exists public.punishments (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('ban', 'mute')),
  reason text not null default '',
  permanent boolean not null default false,
  expires_at timestamptz,
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists punishments_user_idx on public.punishments (user_id, active);
alter table public.punishments enable row level security;
drop policy if exists "punishments_read" on public.punishments;
create policy "punishments_read" on public.punishments for select using (
  user_id = public.my_profile_id() or
  exists (select 1 from public.profiles p where p.id = public.my_profile_id() and p.role in ('owner','admin'))
);

-- me_active: false while banned (blocks all writes site-wide)
create or replace function public.me_active()
returns boolean
language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and status = 'active'
  ) and not exists (
    select 1 from public.punishments
    where user_id = public.my_profile_id() and type = 'ban' and active = true
      and (permanent or expires_at is null or expires_at > now())
  )
$$;

-- mute gate for chat writes
create or replace function public.me_not_muted()
returns boolean
language sql security definer set search_path = public stable as $$
  select not exists (
    select 1 from public.punishments
    where user_id = public.my_profile_id() and type = 'mute' and active = true
      and (permanent or expires_at is null or expires_at > now())
  )
$$;

-- centralized enforcement trigger for chat messages (global + spaces)
create or replace function public.chat_gate()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not public.me_active() then
    raise exception 'Your account is banned';
  end if;
  if not public.me_not_muted() then
    raise exception 'You are muted';
  end if;
  return new;
end $$;

drop trigger if exists trg_chat_gate_msgs on public.messages;
create trigger trg_chat_gate_msgs before insert on public.messages
  for each row execute function public.chat_gate();
drop trigger if exists trg_chat_gate_cmsgs on public.chat_msgs;
create trigger trg_chat_gate_cmsgs before insert on public.chat_msgs
  for each row execute function public.chat_gate();

create or replace function public.app_admin_punish(
  p_username text, p_type text, p_reason text, p_hours int default null
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); target record; pid bigint;
begin
  if me is null or not public.has_perm('users.moderate') then raise exception 'Not allowed'; end if;
  if p_type not in ('ban', 'mute') then raise exception 'Bad type'; end if;
  select * into target from public.profiles where lower(username) = lower(p_username);
  if target.id is null then raise exception 'User not found'; end if;
  if target.role = 'owner' then raise exception 'The owner cannot be punished'; end if;
  update public.punishments set active = false, ended_at = now()
    where user_id = target.id and type = p_type and active = true;
  insert into public.punishments (user_id, type, reason, permanent, expires_at, created_by)
  values (target.id, p_type, left(coalesce(p_reason, ''), 300),
    p_hours is null, case when p_hours is null then null else now() + (p_hours || ' hours')::interval end, me)
  returning id into pid;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    p_type, left(p_type || ' ' || p_hours || 'h: ' || coalesce(p_reason, ''), 300), target.username, 'admin:users');
  insert into public.notifications (user_id, type, text, link)
  values (target.id, 'moderation',
    case when p_hours is null then 'You have been permanently ' || p_type || 'ed'
      else 'You have been ' || p_type || 'ed for ' || p_hours || ' hours' end || ' — ' || coalesce(p_reason, ''),
    'admin:users');
  return json_build_object('ok', true, 'id', pid);
end $$;
revoke execute on function public.app_admin_punish(text, text, text, int) from public, anon;
grant execute on function public.app_admin_punish(text, text, text, int) to authenticated;

-- pardon one punishment by id
create or replace function public.app_admin_pardon(p_punishment_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null or not public.has_perm('users.moderate') then raise exception 'Not allowed'; end if;
  select * into r from public.punishments where id = p_punishment_id;
  if r.id is null then raise exception 'Not found'; end if;
  update public.punishments set active = false, ended_at = now() where id = p_punishment_id;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'pardon', 'pardoned ' || r.type, (select username from public.profiles where id = r.user_id), 'admin:users');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_admin_pardon(bigint) from public, anon;
grant execute on function public.app_admin_pardon(bigint) to authenticated;

-- edit a punishment: change type (ban<->mute), duration, reason
create or replace function public.app_admin_update_punishment(
  p_id bigint, p_type text, p_hours int default null, p_reason text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null or not public.has_perm('users.moderate') then raise exception 'Not allowed'; end if;
  if p_type not in ('ban', 'mute') then raise exception 'Bad type'; end if;
  select * into r from public.punishments where id = p_id and active = true;
  if r.id is null then raise exception 'Not found or already ended'; end if;
  update public.punishments set
    type = p_type,
    permanent = p_hours is null,
    expires_at = case when p_hours is null then null else now() + (p_hours || ' hours')::interval end,
    reason = coalesce(left(p_reason, 300), reason)
  where id = p_id;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'punishment_updated', 'id ' || p_id || ' -> ' || p_type, '', 'admin:users');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_admin_update_punishment(bigint, text, int, text) from public, anon;
grant execute on function public.app_admin_update_punishment(bigint, text, int, text) to authenticated;

create or replace function public.app_admin_list_punishments(p_username text default null)
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select pu.id, pu.type, pu.reason, pu.permanent, pu.expires_at, pu.active, pu.created_at,
      pr.username, pr2.username as created_by_name
    from public.punishments pu
    join public.profiles pr on pr.id = pu.user_id
    left join public.profiles pr2 on pr2.id = pu.created_by
    where p_username is null or lower(pr.username) = lower(p_username)
    order by pu.created_at desc limit 200
  ) x
$$;
revoke execute on function public.app_admin_list_punishments(text) from public, anon;
grant execute on function public.app_admin_list_punishments(text) to authenticated;

-- my own punishments (client shows the ban/mute screen)
create or replace function public.app_my_punishments()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select pu.type, pu.reason, pu.permanent, pu.expires_at
    from public.punishments pu
    where pu.user_id = public.my_profile_id() and pu.active = true
      and (pu.permanent or pu.expires_at is null or pu.expires_at > now())
    order by pu.created_at desc
  ) x
$$;
revoke execute on function public.app_my_punishments() from public, anon;
grant execute on function public.app_my_punishments() to authenticated;

-- ---------- 9) owner password management ----------
-- GoTrue reads auth.users.encrypted_password (bcrypt). pgcrypto's bf scheme
-- produces compatible $2a$ hashes.
create or replace function public.app_admin_set_password(p_username text, p_password text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); target record;
begin
  if me is null or not public.has_perm('users.password') then raise exception 'Not allowed'; end if;
  if length(p_password) < 1 or length(p_password) > 72 then raise exception 'Password must be 1-72 characters'; end if;
  select * into target from public.profiles where lower(username) = lower(p_username);
  if target.id is null then raise exception 'User not found'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10))
    where id = target.user_id;
  if not found then raise exception 'Auth user not found'; end if;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'password_set', 'Password changed for @' || target.username, target.username, 'admin:users');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_admin_set_password(text, text) from public, anon;
grant execute on function public.app_admin_set_password(text, text) to authenticated;

create extension if not exists pgcrypto;

-- ---------- 10) announcement targeting ----------
alter table public.announcements
  add column if not exists target_role text not null default 'all',
  add column if not exists target_users uuid[] not null default '{}';

drop policy if exists "ann_read" on public.announcements;
create policy "ann_read" on public.announcements for select using (
  target_role = 'all'
  or (target_role in ('owner','admin','member')
      and target_role = (select role from public.profiles where id = public.my_profile_id()))
  or (target_users is not null and public.my_profile_id() = any(target_users))
);

create or replace function public.app_create_announcement(
  p_title text, p_body text, p_popup boolean,
  p_target_role text default 'all', p_target_usernames text[] default null
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); ids uuid[];
begin
  if me is null or not public.has_perm('announcements.create') then raise exception 'Not allowed'; end if;
  if p_target_role not in ('all','owner','admin','member') then raise exception 'Bad target role'; end if;
  if p_target_usernames is not null and array_length(p_target_usernames, 1) > 0 then
    select array_agg(id) into ids from public.profiles
      where lower(username) = any(select lower(u) from unnest(p_target_usernames) u);
  end if;
  insert into public.announcements (title, body, popup, target_role, target_users)
  values (left(p_title, 120), left(coalesce(p_body, ''), 2000), coalesce(p_popup, false), p_target_role, coalesce(ids, '{}'))
  returning id;
  return json_build_object('ok', true);
end $$;

create or replace function public.app_dismiss_announcement(p_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  insert into public.announcement_reads (announcement_id, user_id) values (p_id, me)
  on conflict do nothing;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_dismiss_announcement(bigint) from public, anon;
grant execute on function public.app_dismiss_announcement(bigint) to authenticated;

create table if not exists public.announcement_reads (
  announcement_id bigint not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcement_reads enable row level security;
drop policy if exists "ann_reads_rw" on public.announcement_reads;
create policy "ann_reads_rw" on public.announcement_reads for all
  using (user_id = public.my_profile_id()) with check (user_id = public.my_profile_id());

-- ---------- 11) avatars ----------
-- PNG dataURL only, validated server-side; resized client-side before upload.
create or replace function public.app_set_avatar(p_data text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_data is null or length(p_data) = 0 then
    update public.profiles set avatar = '' where id = me;
    return json_build_object('ok', true, 'cleared', true);
  end if;
  if length(p_data) > 450000 then raise exception 'Avatar too large (max ~450 KB after resize)'; end if;
  -- PNG magic in the dataURL header; also check base64-decoded magic bytes
  if left(p_data, 22) <> 'data:image/png;base64,' then raise exception 'Only PNG avatars are supported'; end if;
  if get_byte(decode(substring(p_data from 23 for 16), 'base64'), 0) <> 137
     or get_byte(decode(substring(p_data from 23 for 16), 'base64'), 1) <> 80 then
    raise exception 'File is not a real PNG';
  end if;
  update public.profiles set avatar = p_data where id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_set_avatar(text) from public, anon;
grant execute on function public.app_set_avatar(text) to authenticated;

-- ---------- 12) cosmetics sync ----------
create or replace function public.app_profile_card(p_username text)
returns json
language sql security definer set search_path = public as $$
  select to_json(x) from (
    select p.username, p.display_name, p.display_mode, p.role, p.hide_admin_badge,
           p.coins, p.xp, p.level, p.created_at, p.avatar,
           p.activity, p.presence, p.show_activity, p.custom_role,
           (select count(*) from public.follows f where f.target = p.id) as followers,
           (select count(*) from public.follows f2 where f2.follower = p.id) as following,
           (select json_agg(json_build_object('name', si.name, 'category', si.category, 'rarity', si.rarity))
              from public.inventory i join public.shop_items si on si.id::text = i.item_id
              where i.user_id = p.id and i.equipped = true) as equipped
    from public.profiles p
    where lower(p.username) = lower(coalesce(p_username, '')) limit 1
  ) x
$$;

-- ---------- 13) owner user-detail RPCs ----------
create or replace function public.app_admin_search_users(p_query text default '')
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select p.id, p.username, p.display_name, p.email, p.role, p.custom_role,
           p.coins, p.xp, p.level, p.status, p.created_at, p.last_seen,
           p.total_coins_earned, p.total_playtime_minutes, p.is_admin,
           (select count(*) from public.punishments pu where pu.user_id = p.id and pu.active = true) as active_punishments
    from public.profiles p
    where p_query = '' or p.username ilike '%' || p_query || '%' or p.display_name ilike '%' || p_query || '%' or p.email ilike '%' || p_query || '%'
    order by p.created_at limit 500
  ) x
$$;
revoke execute on function public.app_admin_search_users(text) from public, anon;
grant execute on function public.app_admin_search_users(text) to authenticated;

create or replace function public.app_admin_user_detail(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); p record;
begin
  if me is null or not public.has_perm('users.view') then raise exception 'Not allowed'; end if;
  select * into p from public.profiles where lower(username) = lower(p_username);
  if p.id is null then raise exception 'User not found'; end if;
  return json_build_object(
    'profile', to_json(p),
    'inventory', (select coalesce(json_agg(json_build_object('item_id', i.item_id, 'ach_id', i.ach_id, 'equipped', i.equipped, 'acquired_at', i.acquired_at)), '[]')
      from public.inventory i where i.user_id = p.id),
    'achievements', (select coalesce(json_agg(json_build_object('ach_id', i.ach_id, 'acquired_at', i.acquired_at)), '[]')
      from public.inventory i where i.user_id = p.id and i.ach_id is not null),
    'transactions', (select coalesce(json_agg(json_build_object('amount', t.amount, 'type', t.type, 'description', t.description, 'ts', t.created_at)), '[]')
      from (select * from public.transactions where user_id = p.id order by created_at desc limit 50) t),
    'game_scores', (select coalesce(json_agg(json_build_object('game_id', g.game_id, 'score', g.score, 'ts', g.ts)), '[]')
      from (select * from public.game_scores where user_id = p.id order by ts desc limit 50) g),
    'punishments', (select app_admin_list_punishments(p.username)),
    'chat_spaces', (select coalesce(json_agg(json_build_object('kind', s.kind, 'title', s.title)), '[]')
      from public.chat_members m join public.chat_spaces s on s.id = m.space_id where m.user_id = p.id),
    'stats', json_build_object(
      'games_played', p.total_games_played,
      'playtime_minutes', p.total_playtime_minutes,
      'total_earned', p.total_coins_earned,
      'listings', (select count(*) from public.listings l where l.seller = p.id),
      'orders', (select count(*) from public.orders o where o.buyer_id = p.id or o.seller_id = p.id)
    )
  );
end $$;
revoke execute on function public.app_admin_user_detail(text) from public, anon;
grant execute on function public.app_admin_user_detail(text) to authenticated;

-- ---------- 14) website-wide playtime ----------
create or replace function public.app_heartbeat(
  p_seen text default 'online', p_activity text default null, p_minutes int default 0
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); p record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = me;
  -- piggyback: 7-day cloud-save deletion for disabled users
  if p.cloud_saves = false and p.cloud_saves_disabled_at is not null
     and p.cloud_saves_disabled_at < now() - interval '7 days' then
    delete from public.game_saves where user_id = me;
    update public.profiles set cloud_saves_disabled_at = null where id = me;
  end if;
  update public.profiles set
    last_seen = now(),
    total_playtime_minutes = p.total_playtime_minutes + greatest(0, least(5, coalesce(p_minutes, 0))),
    presence = case
      when p.presence_manual and (p.presence_until is null or p.presence_until > now())
        then p.presence
      else p_seen end,
    presence_manual = case
      when p.presence_manual and p.presence_until is not null and p.presence_until <= now()
        then false else p.presence_manual end,
    presence_until = case
      when p.presence_manual and p.presence_until is not null and p.presence_until <= now()
        then null else p.presence_until end,
    activity = case when p.show_activity and p_activity is not null then left(p_activity, 60) else p.activity end
  where id = me;
  return json_build_object('ok', true);
end $$;

-- ---------- 15) shop item links/icons ----------
alter table public.shop_items add column if not exists link text not null default '';
alter table public.shop_items add column if not exists icon_url text not null default '';

create or replace function public.app_admin_upsert_item(
  p_id text, p_name text, p_description text, p_price int, p_category text,
  p_available boolean, p_rarity text, p_link text default null, p_icon_url text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null or not public.has_perm('shop.manage') then raise exception 'Not allowed'; end if;
  p_name := left(trim(p_name), 40);
  if p_name = '' then raise exception 'Name required'; end if;
  p_price := greatest(0, least(1000000, coalesce(p_price, 0)));
  if p_id is null or p_id::text = '' then
    insert into public.shop_items (name, description, price, rarity, category, available, permanent, link, icon_url)
    values (p_name, left(coalesce(p_description, ''), 300), p_price, coalesce(p_rarity, 'common'), coalesce(p_category, 'cosmetic'), coalesce(p_available, true), true,
      left(coalesce(p_link, ''), 300), left(coalesce(p_icon_url, ''), 300))
    returning * into r;
  else
    update public.shop_items set name = p_name, description = left(coalesce(p_description,''),300),
      price = p_price, category = coalesce(p_category, 'cosmetic'), available = coalesce(p_available, true),
      rarity = coalesce(p_rarity, 'common'),
      link = left(coalesce(p_link, ''), 300), icon_url = left(coalesce(p_icon_url, ''), 300)
    where id::text = p_id returning * into r;
  end if;
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'shop_item_saved', p_name || ' (' || p_price || ' coins)', p_name);
  return row_to_json(r);
end $$;

-- drop owner-impersonating cosmetics seeded in v4 (CEO etc.)
delete from public.shop_items where lower(name) in ('ceo', 'the ceo', 'owner', 'staff', 'administrator', 'founder', 'developer');

-- cloud-sync cache for shop_items: include new columns client-side
-- (client pulls rows via select *; nothing further needed server-side)

-- ============================================================
-- v5: +400 achievements (families) + 50 hidden (exclusive rewards)
-- ============================================================

alter table public.achievements add column if not exists item_reward text;

insert into public.shop_items (id, name, description, price, rarity, category, available, permanent) values
  ('t-voidwalker', 'Voidwalker', 'Exclusive title from a hidden achievement.', 0, 'title', 'epic', false, true),
  ('t-legend', 'Living Legend', 'Exclusive title from a hidden achievement.', 0, 'title', 'legendary', false, true),
  ('b-philanthropist', 'Philanthropist', 'Exclusive border from a hidden achievement.', 0, 'border', 'epic', false, true),
  ('t-dragon', 'Dragon', 'Exclusive title from a hidden achievement.', 0, 'title', 'legendary', false, true),
  ('t-grass', 'Grass Toucher', 'Exclusive title from a hidden achievement.', 0, 'title', 'epic', false, true),
  ('t-redacted', 'REDACTED', 'Exclusive title from a hidden achievement.', 0, 'title', 'legendary', false, true)
on conflict (id) do nothing;

insert into public.achievements (id, name, description, rarity, coins, xp, hidden, item_reward) values
  ('gp-2', 'Game 2', 'Launch 2 games', 'common', 30, 8, false, null),
  ('gp-5', 'Game 5', 'Launch 5 games', 'common', 58, 14, false, null),
  ('gp-10', 'Game 10', 'Launch 10 games', 'common', 105, 23, false, null),
  ('gp-15', 'Game 15', 'Launch 15 games', 'common', 191, 39, false, null),
  ('gp-25', 'Game 25', 'Launch 25 games', 'common', 351, 67, false, null),
  ('gp-40', 'Game 40', 'Launch 40 games', 'common', 649, 114, false, null),
  ('gp-60', 'Game 60', 'Launch 60 games', 'uncommon', 1211, 193, false, null),
  ('gp-80', 'Game 80', 'Launch 80 games', 'uncommon', 2275, 328, false, null),
  ('gp-100', 'Game 100', 'Launch 100 games', 'uncommon', 4291, 558, false, null),
  ('gp-150', 'Game 150', 'Launch 150 games', 'uncommon', 8117, 949, false, null),
  ('gp-200', 'Game 200', 'Launch 200 games', 'uncommon', 15383, 1613, false, null),
  ('gp-300', 'Game 300', 'Launch 300 games', 'rare', 29183, 2742, false, null),
  ('gp-400', 'Game 400', 'Launch 400 games', 'rare', 55398, 4661, false, null),
  ('gp-500', 'Game 500', 'Launch 500 games', 'rare', 105202, 7924, false, null),
  ('gp-750', 'Game 750', 'Launch 750 games', 'rare', 199827, 13470, false, null),
  ('gp-1000', 'Game 1k', 'Launch 1000 games', 'rare', 379608, 22899, false, null),
  ('gp-1500', 'Game 1.5k', 'Launch 1500 games', 'epic', 721189, 38929, false, null),
  ('gp-2000', 'Game 2k', 'Launch 2000 games', 'epic', 1370187, 66179, false, null),
  ('gp-3000', 'Game 3k', 'Launch 3000 games', 'epic', 2603279, 112505, false, null),
  ('gp-5000', 'Game 5k', 'Launch 5000 games', 'legendary', 4946149, 191258, false, null),
  ('xp-50', 'XP 50', 'Reach 50 total XP', 'common', 30, 8, false, null),
  ('xp-100', 'XP 100', 'Reach 100 total XP', 'common', 58, 14, false, null),
  ('xp-200', 'XP 200', 'Reach 200 total XP', 'common', 105, 23, false, null),
  ('xp-350', 'XP 350', 'Reach 350 total XP', 'common', 191, 39, false, null),
  ('xp-500', 'XP 500', 'Reach 500 total XP', 'common', 351, 67, false, null),
  ('xp-750', 'XP 750', 'Reach 750 total XP', 'uncommon', 649, 114, false, null),
  ('xp-1000', 'XP 1k', 'Reach 1000 total XP', 'uncommon', 1211, 193, false, null),
  ('xp-1500', 'XP 1.5k', 'Reach 1500 total XP', 'uncommon', 2275, 328, false, null),
  ('xp-2500', 'XP 2.5k', 'Reach 2500 total XP', 'uncommon', 4291, 558, false, null),
  ('xp-4000', 'XP 4k', 'Reach 4000 total XP', 'rare', 8117, 949, false, null),
  ('xp-5000', 'XP 5k', 'Reach 5000 total XP', 'rare', 15383, 1613, false, null),
  ('xp-7500', 'XP 7.5k', 'Reach 7500 total XP', 'rare', 29183, 2742, false, null),
  ('xp-10000', 'XP 10k', 'Reach 10000 total XP', 'epic', 55398, 4661, false, null),
  ('xp-15000', 'XP 15k', 'Reach 15000 total XP', 'epic', 105202, 7924, false, null),
  ('xp-25000', 'XP 25k', 'Reach 25000 total XP', 'legendary', 199827, 13470, false, null),
  ('lvl-3', 'Level 3', 'Reach level 3', 'common', 30, 8, false, null),
  ('lvl-5', 'Level 5', 'Reach level 5', 'common', 58, 14, false, null),
  ('lvl-7', 'Level 7', 'Reach level 7', 'common', 105, 23, false, null),
  ('lvl-10', 'Level 10', 'Reach level 10', 'common', 191, 39, false, null),
  ('lvl-13', 'Level 13', 'Reach level 13', 'common', 351, 67, false, null),
  ('lvl-16', 'Level 16', 'Reach level 16', 'uncommon', 649, 114, false, null),
  ('lvl-20', 'Level 20', 'Reach level 20', 'uncommon', 1211, 193, false, null),
  ('lvl-25', 'Level 25', 'Reach level 25', 'uncommon', 2275, 328, false, null),
  ('lvl-30', 'Level 30', 'Reach level 30', 'uncommon', 4291, 558, false, null),
  ('lvl-35', 'Level 35', 'Reach level 35', 'rare', 8117, 949, false, null),
  ('lvl-40', 'Level 40', 'Reach level 40', 'rare', 15383, 1613, false, null),
  ('lvl-50', 'Level 50', 'Reach level 50', 'rare', 29183, 2742, false, null),
  ('lvl-60', 'Level 60', 'Reach level 60', 'epic', 55398, 4661, false, null),
  ('lvl-75', 'Level 75', 'Reach level 75', 'epic', 105202, 7924, false, null),
  ('lvl-100', 'Level 100', 'Reach level 100', 'legendary', 199827, 13470, false, null),
  ('earn-100', 'Earn 100', 'Earn 100 coins in total', 'common', 30, 8, false, null),
  ('earn-250', 'Earn 250', 'Earn 250 coins in total', 'common', 58, 14, false, null),
  ('earn-500', 'Earn 500', 'Earn 500 coins in total', 'common', 105, 23, false, null),
  ('earn-1000', 'Earn 1k', 'Earn 1000 coins in total', 'common', 191, 39, false, null),
  ('earn-2000', 'Earn 2k', 'Earn 2000 coins in total', 'uncommon', 351, 67, false, null),
  ('earn-3500', 'Earn 3.5k', 'Earn 3500 coins in total', 'uncommon', 649, 114, false, null),
  ('earn-5000', 'Earn 5k', 'Earn 5000 coins in total', 'uncommon', 1211, 193, false, null),
  ('earn-7500', 'Earn 7.5k', 'Earn 7500 coins in total', 'uncommon', 2275, 328, false, null),
  ('earn-10000', 'Earn 10k', 'Earn 10000 coins in total', 'rare', 4291, 558, false, null),
  ('earn-15000', 'Earn 15k', 'Earn 15000 coins in total', 'rare', 8117, 949, false, null),
  ('earn-25000', 'Earn 25k', 'Earn 25000 coins in total', 'rare', 15383, 1613, false, null),
  ('earn-50000', 'Earn 50k', 'Earn 50000 coins in total', 'epic', 29183, 2742, false, null),
  ('earn-100000', 'Earn 100k', 'Earn 100000 coins in total', 'epic', 55398, 4661, false, null),
  ('spend-100', 'Spend 100', 'Spend 100 coins in total', 'common', 30, 8, false, null),
  ('spend-250', 'Spend 250', 'Spend 250 coins in total', 'common', 58, 14, false, null),
  ('spend-500', 'Spend 500', 'Spend 500 coins in total', 'common', 105, 23, false, null),
  ('spend-1000', 'Spend 1k', 'Spend 1000 coins in total', 'uncommon', 191, 39, false, null),
  ('spend-2000', 'Spend 2k', 'Spend 2000 coins in total', 'uncommon', 351, 67, false, null),
  ('spend-3500', 'Spend 3.5k', 'Spend 3500 coins in total', 'uncommon', 649, 114, false, null),
  ('spend-5000', 'Spend 5k', 'Spend 5000 coins in total', 'rare', 1211, 193, false, null),
  ('spend-10000', 'Spend 10k', 'Spend 10000 coins in total', 'rare', 2275, 328, false, null),
  ('spend-25000', 'Spend 25k', 'Spend 25000 coins in total', 'epic', 4291, 558, false, null),
  ('spend-50000', 'Spend 50k', 'Spend 50000 coins in total', 'epic', 8117, 949, false, null),
  ('hold-500', 'Saver 500', 'Hold 500 coins at once', 'common', 30, 8, false, null),
  ('hold-1000', 'Saver 1k', 'Hold 1000 coins at once', 'common', 58, 14, false, null),
  ('hold-2500', 'Saver 2.5k', 'Hold 2500 coins at once', 'common', 105, 23, false, null),
  ('hold-5000', 'Saver 5k', 'Hold 5000 coins at once', 'uncommon', 191, 39, false, null),
  ('hold-10000', 'Saver 10k', 'Hold 10000 coins at once', 'uncommon', 351, 67, false, null),
  ('hold-25000', 'Saver 25k', 'Hold 25000 coins at once', 'rare', 649, 114, false, null),
  ('hold-50000', 'Saver 50k', 'Hold 50000 coins at once', 'rare', 1211, 193, false, null),
  ('hold-100000', 'Saver 100k', 'Hold 100000 coins at once', 'epic', 2275, 328, false, null),
  ('msg-1', 'Chatty 1', 'Send 1 chat messages', 'common', 30, 8, false, null),
  ('msg-10', 'Chatty 10', 'Send 10 chat messages', 'common', 58, 14, false, null),
  ('msg-25', 'Chatty 25', 'Send 25 chat messages', 'common', 105, 23, false, null),
  ('msg-50', 'Chatty 50', 'Send 50 chat messages', 'uncommon', 191, 39, false, null),
  ('msg-100', 'Chatty 100', 'Send 100 chat messages', 'uncommon', 351, 67, false, null),
  ('msg-250', 'Chatty 250', 'Send 250 chat messages', 'uncommon', 649, 114, false, null),
  ('msg-500', 'Chatty 500', 'Send 500 chat messages', 'rare', 1211, 193, false, null),
  ('msg-1000', 'Chatty 1k', 'Send 1000 chat messages', 'rare', 2275, 328, false, null),
  ('msg-2500', 'Chatty 2.5k', 'Send 2500 chat messages', 'epic', 4291, 558, false, null),
  ('msg-5000', 'Chatty 5k', 'Send 5000 chat messages', 'epic', 8117, 949, false, null),
  ('dm-1', 'DM 1', 'Open 1 direct message conversations', 'common', 30, 8, false, null),
  ('dm-3', 'DM 3', 'Open 3 direct message conversations', 'common', 58, 14, false, null),
  ('dm-5', 'DM 5', 'Open 5 direct message conversations', 'uncommon', 105, 23, false, null),
  ('dm-10', 'DM 10', 'Open 10 direct message conversations', 'uncommon', 191, 39, false, null),
  ('dm-25', 'DM 25', 'Open 25 direct message conversations', 'rare', 351, 67, false, null),
  ('dm-50', 'DM 50', 'Open 50 direct message conversations', 'epic', 649, 114, false, null),
  ('ping-1', 'Pinged 1', 'Get mentioned 1 times', 'common', 30, 8, false, null),
  ('ping-5', 'Pinged 5', 'Get mentioned 5 times', 'common', 58, 14, false, null),
  ('ping-10', 'Pinged 10', 'Get mentioned 10 times', 'uncommon', 105, 23, false, null),
  ('ping-25', 'Pinged 25', 'Get mentioned 25 times', 'uncommon', 191, 39, false, null),
  ('ping-50', 'Pinged 50', 'Get mentioned 50 times', 'rare', 351, 67, false, null),
  ('ping-100', 'Pinged 100', 'Get mentioned 100 times', 'epic', 649, 114, true, null),
  ('list-1', 'Seller 1', 'Create 1 marketplace listings', 'common', 30, 8, false, null),
  ('list-3', 'Seller 3', 'Create 3 marketplace listings', 'common', 58, 14, false, null),
  ('list-5', 'Seller 5', 'Create 5 marketplace listings', 'uncommon', 105, 23, false, null),
  ('list-10', 'Seller 10', 'Create 10 marketplace listings', 'uncommon', 191, 39, false, null),
  ('list-25', 'Seller 25', 'Create 25 marketplace listings', 'rare', 351, 67, false, null),
  ('list-50', 'Seller 50', 'Create 50 marketplace listings', 'epic', 649, 114, false, null),
  ('buy-1', 'Buyer 1', 'Complete 1 marketplace purchases', 'common', 30, 8, false, null),
  ('buy-3', 'Buyer 3', 'Complete 3 marketplace purchases', 'common', 58, 14, false, null),
  ('buy-5', 'Buyer 5', 'Complete 5 marketplace purchases', 'uncommon', 105, 23, false, null),
  ('buy-10', 'Buyer 10', 'Complete 10 marketplace purchases', 'uncommon', 191, 39, false, null),
  ('buy-25', 'Buyer 25', 'Complete 25 marketplace purchases', 'rare', 351, 67, false, null),
  ('buy-50', 'Buyer 50', 'Complete 50 marketplace purchases', 'epic', 649, 114, false, null),
  ('sub-1', 'Creator 1', 'Submit 1 games', 'common', 30, 8, false, null),
  ('sub-2', 'Creator 2', 'Submit 2 games', 'common', 58, 14, false, null),
  ('sub-3', 'Creator 3', 'Submit 3 games', 'uncommon', 105, 23, false, null),
  ('sub-5', 'Creator 5', 'Submit 5 games', 'rare', 191, 39, false, null),
  ('sub-10', 'Creator 10', 'Submit 10 games', 'epic', 351, 67, false, null),
  ('fr-1', 'Social 1', 'Have 1 friends', 'common', 30, 8, false, null),
  ('fr-3', 'Social 3', 'Have 3 friends', 'common', 58, 14, false, null),
  ('fr-5', 'Social 5', 'Have 5 friends', 'common', 105, 23, false, null),
  ('fr-10', 'Social 10', 'Have 10 friends', 'uncommon', 191, 39, false, null),
  ('fr-15', 'Social 15', 'Have 15 friends', 'uncommon', 351, 67, false, null),
  ('fr-20', 'Social 20', 'Have 20 friends', 'rare', 649, 114, false, null),
  ('fr-30', 'Social 30', 'Have 30 friends', 'rare', 1211, 193, false, null),
  ('fr-50', 'Social 50', 'Have 50 friends', 'epic', 2275, 328, false, null),
  ('fol-1', 'Famous 1', 'Get 1 followers', 'common', 30, 8, false, null),
  ('fol-5', 'Famous 5', 'Get 5 followers', 'common', 58, 14, false, null),
  ('fol-10', 'Famous 10', 'Get 10 followers', 'uncommon', 105, 23, false, null),
  ('fol-25', 'Famous 25', 'Get 25 followers', 'uncommon', 191, 39, false, null),
  ('fol-50', 'Famous 50', 'Get 50 followers', 'rare', 351, 67, false, null),
  ('fol-100', 'Famous 100', 'Get 100 followers', 'epic', 649, 114, false, null),
  ('time-10', 'Regular 10', 'Spend 10 minutes on Coin Swap', 'common', 30, 8, false, null),
  ('time-30', 'Regular 30', 'Spend 30 minutes on Coin Swap', 'common', 58, 14, false, null),
  ('time-60', 'Regular 60', 'Spend 1 hours on Coin Swap', 'common', 105, 23, false, null),
  ('time-120', 'Regular 120', 'Spend 2 hours on Coin Swap', 'common', 191, 39, false, null),
  ('time-240', 'Regular 240', 'Spend 4 hours on Coin Swap', 'uncommon', 351, 67, false, null),
  ('time-480', 'Regular 480', 'Spend 8 hours on Coin Swap', 'uncommon', 649, 114, false, null),
  ('time-720', 'Regular 720', 'Spend 12 hours on Coin Swap', 'uncommon', 1211, 193, false, null),
  ('time-1200', 'Regular 1.2k', 'Spend 20 hours on Coin Swap', 'rare', 2275, 328, false, null),
  ('time-2400', 'Regular 2.4k', 'Spend 40 hours on Coin Swap', 'rare', 4291, 558, false, null),
  ('time-4800', 'Regular 4.8k', 'Spend 80 hours on Coin Swap', 'epic', 8117, 949, false, null),
  ('time-9600', 'Regular 9.6k', 'Spend 160 hours on Coin Swap', 'epic', 15383, 1613, false, null),
  ('streak-2', 'Streak 2', 'Reach a 2-day login streak', 'common', 30, 8, false, null),
  ('streak-3', 'Streak 3', 'Reach a 3-day login streak', 'common', 58, 14, false, null),
  ('streak-5', 'Streak 5', 'Reach a 5-day login streak', 'common', 105, 23, false, null),
  ('streak-7', 'Streak 7', 'Reach a 7-day login streak', 'uncommon', 191, 39, false, null),
  ('streak-10', 'Streak 10', 'Reach a 10-day login streak', 'uncommon', 351, 67, false, null),
  ('streak-14', 'Streak 14', 'Reach a 14-day login streak', 'uncommon', 649, 114, false, null),
  ('streak-21', 'Streak 21', 'Reach a 21-day login streak', 'rare', 1211, 193, false, null),
  ('streak-30', 'Streak 30', 'Reach a 30-day login streak', 'rare', 2275, 328, false, null),
  ('streak-60', 'Streak 60', 'Reach a 60-day login streak', 'epic', 4291, 558, false, null),
  ('streak-100', 'Streak 100', 'Reach a 100-day login streak', 'epic', 8117, 949, false, null),
  ('ach-5', 'Achiever 5', 'Unlock 5 achievements', 'common', 30, 8, false, null),
  ('ach-10', 'Achiever 10', 'Unlock 10 achievements', 'common', 58, 14, false, null),
  ('ach-25', 'Achiever 25', 'Unlock 25 achievements', 'common', 105, 23, false, null),
  ('ach-50', 'Achiever 50', 'Unlock 50 achievements', 'uncommon', 191, 39, false, null),
  ('ach-100', 'Achiever 100', 'Unlock 100 achievements', 'uncommon', 351, 67, false, null),
  ('ach-200', 'Achiever 200', 'Unlock 200 achievements', 'rare', 649, 114, false, null),
  ('ach-300', 'Achiever 300', 'Unlock 300 achievements', 'rare', 1211, 193, false, null),
  ('ach-400', 'Achiever 400', 'Unlock 400 achievements', 'epic', 2275, 328, false, null),
  ('own-1', 'Collector 1', 'Own 1 shop items', 'common', 30, 8, false, null),
  ('own-3', 'Collector 3', 'Own 3 shop items', 'common', 58, 14, false, null),
  ('own-5', 'Collector 5', 'Own 5 shop items', 'common', 105, 23, false, null),
  ('own-10', 'Collector 10', 'Own 10 shop items', 'common', 191, 39, false, null),
  ('own-15', 'Collector 15', 'Own 15 shop items', 'uncommon', 351, 67, false, null),
  ('own-20', 'Collector 20', 'Own 20 shop items', 'uncommon', 649, 114, false, null),
  ('own-30', 'Collector 30', 'Own 30 shop items', 'uncommon', 1211, 193, false, null),
  ('own-40', 'Collector 40', 'Own 40 shop items', 'rare', 2275, 328, false, null),
  ('own-60', 'Collector 60', 'Own 60 shop items', 'rare', 4291, 558, false, null),
  ('own-80', 'Collector 80', 'Own 80 shop items', 'epic', 8117, 949, false, null),
  ('own-100', 'Collector 100', 'Own 100 shop items', 'epic', 15383, 1613, false, null),
  ('th-1', 'Decorator 1', 'Own 1 premium themes', 'common', 30, 8, false, null),
  ('th-2', 'Decorator 2', 'Own 2 premium themes', 'common', 58, 14, false, null),
  ('th-3', 'Decorator 3', 'Own 3 premium themes', 'uncommon', 105, 23, false, null),
  ('th-5', 'Decorator 5', 'Own 5 premium themes', 'uncommon', 191, 39, false, null),
  ('th-8', 'Decorator 8', 'Own 8 premium themes', 'rare', 351, 67, false, null),
  ('th-12', 'Decorator 12', 'Own 12 premium themes', 'epic', 649, 114, false, null),
  ('cos-1', 'Fashion 1', 'Own 1 cosmetics', 'common', 30, 8, false, null),
  ('cos-3', 'Fashion 3', 'Own 3 cosmetics', 'common', 58, 14, false, null),
  ('cos-5', 'Fashion 5', 'Own 5 cosmetics', 'common', 105, 23, false, null),
  ('cos-10', 'Fashion 10', 'Own 10 cosmetics', 'uncommon', 191, 39, false, null),
  ('cos-15', 'Fashion 15', 'Own 15 cosmetics', 'rare', 351, 67, false, null),
  ('cos-20', 'Fashion 20', 'Own 20 cosmetics', 'rare', 649, 114, false, null),
  ('cos-25', 'Fashion 25', 'Own 25 cosmetics', 'epic', 1211, 193, false, null),
  ('sale-1', 'Merchant 1', 'Sell 1 listings', 'common', 30, 8, false, null),
  ('sale-3', 'Merchant 3', 'Sell 3 listings', 'common', 58, 14, false, null),
  ('sale-5', 'Merchant 5', 'Sell 5 listings', 'uncommon', 105, 23, false, null),
  ('sale-10', 'Merchant 10', 'Sell 10 listings', 'rare', 191, 39, false, null),
  ('sale-25', 'Merchant 25', 'Sell 25 listings', 'epic', 351, 67, false, null),
  ('gift-1', 'Gifter 1', 'Gift 1 times', 'common', 30, 8, false, null),
  ('gift-3', 'Gifter 3', 'Gift 3 times', 'common', 58, 14, false, null),
  ('gift-5', 'Gifter 5', 'Gift 5 times', 'uncommon', 105, 23, false, null),
  ('gift-10', 'Gifter 10', 'Gift 10 times', 'rare', 191, 39, false, null),
  ('gift-25', 'Gifter 25', 'Gift 25 times', 'epic', 351, 67, false, null),
  ('sc-2048-500', '2048 Pro 1', 'Score 500 in 2048', 'common', 50, 10, false, null),
  ('sc-2048-1000', '2048 Pro 2', 'Score 1,000 in 2048', 'common', 125, 20, false, null),
  ('sc-2048-2000', '2048 Pro 3', 'Score 2,000 in 2048', 'uncommon', 250, 30, false, null),
  ('sc-2048-4000', '2048 Pro 4', 'Score 4,000 in 2048', 'rare', 425, 40, false, null),
  ('sc-2048-8000', '2048 Pro 5', 'Score 8,000 in 2048', 'epic', 650, 50, false, null),
  ('sc-2048-16000', '2048 Pro 6', 'Score 16,000 in 2048', 'legendary', 925, 60, false, null),
  ('sc-flappy-5', 'Flappy Bird Pro 1', 'Score 5 in Flappy Bird', 'common', 50, 10, false, null),
  ('sc-flappy-10', 'Flappy Bird Pro 2', 'Score 10 in Flappy Bird', 'common', 125, 20, false, null),
  ('sc-flappy-20', 'Flappy Bird Pro 3', 'Score 20 in Flappy Bird', 'uncommon', 250, 30, false, null),
  ('sc-flappy-30', 'Flappy Bird Pro 4', 'Score 30 in Flappy Bird', 'rare', 425, 40, false, null),
  ('sc-flappy-50', 'Flappy Bird Pro 5', 'Score 50 in Flappy Bird', 'epic', 650, 50, false, null),
  ('sc-flappy-100', 'Flappy Bird Pro 6', 'Score 100 in Flappy Bird', 'legendary', 925, 60, false, null),
  ('sc-doodle-5000', 'Doodle Jump Pro 1', 'Score 5,000 in Doodle Jump', 'common', 50, 10, false, null),
  ('sc-doodle-10000', 'Doodle Jump Pro 2', 'Score 10,000 in Doodle Jump', 'common', 125, 20, false, null),
  ('sc-doodle-20000', 'Doodle Jump Pro 3', 'Score 20,000 in Doodle Jump', 'uncommon', 250, 30, false, null),
  ('sc-doodle-35000', 'Doodle Jump Pro 4', 'Score 35,000 in Doodle Jump', 'rare', 425, 40, false, null),
  ('sc-doodle-50000', 'Doodle Jump Pro 5', 'Score 50,000 in Doodle Jump', 'epic', 650, 50, false, null),
  ('sc-drivemad-2', 'Drive Mad Pro 1', 'Score 2 in Drive Mad', 'common', 50, 10, false, null),
  ('sc-drivemad-4', 'Drive Mad Pro 2', 'Score 4 in Drive Mad', 'common', 125, 20, false, null),
  ('sc-drivemad-6', 'Drive Mad Pro 3', 'Score 6 in Drive Mad', 'uncommon', 250, 30, false, null),
  ('sc-drivemad-8', 'Drive Mad Pro 4', 'Score 8 in Drive Mad', 'rare', 425, 40, false, null),
  ('sc-drivemad-10', 'Drive Mad Pro 5', 'Score 10 in Drive Mad', 'epic', 650, 50, false, null),
  ('sc-drivemad-12', 'Drive Mad Pro 6', 'Score 12 in Drive Mad', 'legendary', 925, 60, false, null),
  ('sc-cookie-100000', 'Cookie Clicker Pro 1', 'Score 100,000 in Cookie Clicker', 'common', 50, 10, false, null),
  ('sc-cookie-1000000', 'Cookie Clicker Pro 2', 'Score 1,000,000 in Cookie Clicker', 'common', 125, 20, false, null),
  ('sc-cookie-10000000', 'Cookie Clicker Pro 3', 'Score 10,000,000 in Cookie Clicker', 'uncommon', 250, 30, false, null),
  ('sc-cookie-100000000', 'Cookie Clicker Pro 4', 'Score 100,000,000 in Cookie Clicker', 'rare', 425, 40, false, null),
  ('sc-cookie-1000000000', 'Cookie Clicker Pro 5', 'Score 1,000,000,000 in Cookie Clicker', 'epic', 650, 50, false, null),
  ('sc-paperio-5', 'Paper.io 2 Pro 1', 'Score 5 in Paper.io 2', 'common', 50, 10, false, null),
  ('sc-paperio-10', 'Paper.io 2 Pro 2', 'Score 10 in Paper.io 2', 'common', 125, 20, false, null),
  ('sc-paperio-20', 'Paper.io 2 Pro 3', 'Score 20 in Paper.io 2', 'uncommon', 250, 30, false, null),
  ('sc-paperio-30', 'Paper.io 2 Pro 4', 'Score 30 in Paper.io 2', 'rare', 425, 40, false, null),
  ('sc-paperio-50', 'Paper.io 2 Pro 5', 'Score 50 in Paper.io 2', 'epic', 650, 50, false, null),
  ('sc-paperio-75', 'Paper.io 2 Pro 6', 'Score 75 in Paper.io 2', 'legendary', 925, 60, false, null),
  ('sc-retrobowl-3', 'Retro Bowl Pro 1', 'Score 3 in Retro Bowl', 'common', 50, 10, false, null),
  ('sc-retrobowl-5', 'Retro Bowl Pro 2', 'Score 5 in Retro Bowl', 'common', 125, 20, false, null),
  ('sc-retrobowl-7', 'Retro Bowl Pro 3', 'Score 7 in Retro Bowl', 'uncommon', 250, 30, false, null),
  ('sc-retrobowl-10', 'Retro Bowl Pro 4', 'Score 10 in Retro Bowl', 'rare', 425, 40, false, null),
  ('sc-retrobowl-14', 'Retro Bowl Pro 5', 'Score 14 in Retro Bowl', 'epic', 650, 50, false, null),
  ('sc-retrobowl-21', 'Retro Bowl Pro 6', 'Score 21 in Retro Bowl', 'legendary', 925, 60, false, null),
  ('sc-ngon-60', 'n-gon Pro 1', 'Score 60 in n-gon', 'common', 50, 10, false, null),
  ('sc-ngon-120', 'n-gon Pro 2', 'Score 120 in n-gon', 'common', 125, 20, false, null),
  ('sc-ngon-240', 'n-gon Pro 3', 'Score 240 in n-gon', 'uncommon', 250, 30, false, null),
  ('sc-ngon-480', 'n-gon Pro 4', 'Score 480 in n-gon', 'rare', 425, 40, false, null),
  ('sc-ngon-900', 'n-gon Pro 5', 'Score 900 in n-gon', 'epic', 650, 50, false, null),
  ('sc-ngon-1800', 'n-gon Pro 6', 'Score 1,800 in n-gon', 'legendary', 925, 60, false, null),
  ('sc-idlebreak-1000', 'Idle Breakout Pro 1', 'Score 1,000 in Idle Breakout', 'common', 50, 10, false, null),
  ('sc-idlebreak-5000', 'Idle Breakout Pro 2', 'Score 5,000 in Idle Breakout', 'common', 125, 20, false, null),
  ('sc-idlebreak-10000', 'Idle Breakout Pro 3', 'Score 10,000 in Idle Breakout', 'uncommon', 250, 30, false, null),
  ('sc-idlebreak-25000', 'Idle Breakout Pro 4', 'Score 25,000 in Idle Breakout', 'rare', 425, 40, false, null),
  ('sc-idlebreak-50000', 'Idle Breakout Pro 5', 'Score 50,000 in Idle Breakout', 'epic', 650, 50, false, null),
  ('sc-idlebreak-100000', 'Idle Breakout Pro 6', 'Score 100,000 in Idle Breakout', 'legendary', 925, 60, false, null),
  ('sc-spacebar-1000', 'Spacebar Clicker Pro 1', 'Score 1,000 in Spacebar Clicker', 'common', 50, 10, false, null),
  ('sc-spacebar-5000', 'Spacebar Clicker Pro 2', 'Score 5,000 in Spacebar Clicker', 'common', 125, 20, false, null),
  ('sc-spacebar-10000', 'Spacebar Clicker Pro 3', 'Score 10,000 in Spacebar Clicker', 'uncommon', 250, 30, false, null),
  ('sc-spacebar-50000', 'Spacebar Clicker Pro 4', 'Score 50,000 in Spacebar Clicker', 'rare', 425, 40, false, null),
  ('sc-spacebar-100000', 'Spacebar Clicker Pro 5', 'Score 100,000 in Spacebar Clicker', 'epic', 650, 50, false, null),
  ('sc-spacebar-500000', 'Spacebar Clicker Pro 6', 'Score 500,000 in Spacebar Clicker', 'legendary', 925, 60, false, null),
  ('h-night-owl', 'Night Owl', 'You were deep in the grind at 3 AM', 'legendary', 150, 40, true, null),
  ('h-early-bird', 'Early Bird', 'Online before 6 AM', 'legendary', 150, 40, true, null),
  ('h-42', 'The Answer', 'Hold exactly 42 coins', 'legendary', 142, 42, true, null),
  ('h-zero-hero', 'Zero Hero', 'Spend every last coin', 'legendary', 100, 30, true, null),
  ('h-lucky-777', 'Triple Seven', 'Earn a reward of exactly 777 coins', 'legendary', 777, 77, true, null),
  ('h-full-moon', 'Full Moon Gamer', 'Play on the night of a full moon (close enough)', 'legendary', 200, 50, true, null),
  ('h-idle-master', 'Idle Master', 'Keep a tab open for 2 hours straight', 'legendary', 250, 60, true, null),
  ('h-tab-hopper', 'Tab Hopper', 'Switch disguise 10 times in a day', 'legendary', 120, 30, true, null),
  ('h-panic', 'Quick Escape', 'Use the panic button', 'legendary', 50, 10, true, null),
  ('h-cover-story', 'Cover Story', 'Use the cover screen', 'legendary', 50, 10, true, null),
  ('h-ghost', 'Ghost Protocol', 'Hide your presence completely', 'legendary', 100, 25, true, null),
  ('h-mute-victim', 'First Offense', 'Get muted for the first time', 'legendary', 25, 5, true, null),
  ('h-survivor', 'Survivor', 'Get banned and come back after it expired', 'legendary', 300, 75, true, null),
  ('h-collector-zero', 'Minimalist', 'Own 0 items after 25 achievements', 'legendary', 150, 40, true, null),
  ('h-theme-flip', 'Indecisive', 'Switch themes 20 times', 'legendary', 120, 30, true, null),
  ('h-sniper', 'Chat Sniper', 'Be the first to message right after someone else 25 times', 'legendary', 180, 45, true, null),
  ('h-silent', 'Silent Type', 'Log in 30 days without sending a message', 'legendary', 200, 50, true, null),
  ('h-echo', 'Echo', 'Get the exact same reply twice in a row', 'legendary', 80, 20, true, null),
  ('h-double-dip', 'Double Dip', 'Claim daily rewards on 2 devices', 'legendary', 150, 40, true, null),
  ('h-perfectionist', 'Perfectionist', 'Own every rarity of cosmetic', 'legendary', 300, 75, true, 't-voidwalker'),
  ('h-midnight-shop', 'Midnight Shopper', 'Buy something between midnight and 1 AM', 'legendary', 100, 25, true, null),
  ('h-market-mogul', 'Market Mogul', 'Have 5 active listings at once', 'legendary', 250, 60, true, null),
  ('h-flawless', 'Flawless Victory', 'Reach level 10 without ever having a negative transaction', 'legendary', 400, 100, true, null),
  ('h-tide', 'High Tide', 'Earn 1000 coins in a single hour', 'legendary', 300, 80, true, null),
  ('h-archivist', 'Archivist', 'Read 100 announcements', 'legendary', 120, 30, true, null),
  ('h-gremlin', 'Gremlin', 'Attempt a submission 3 days in a row', 'legendary', 150, 40, true, null),
  ('h-completionist', 'Completionist', 'Unlock every visible achievement', 'legendary', 5000, 1000, true, 't-legend'),
  ('h-nickname', 'True Identity', 'Set a display name', 'legendary', 50, 10, true, null),
  ('h-loyal', 'Loyal', 'Log in 100 different days', 'legendary', 500, 150, true, null),
  ('h-speedrun', 'Speedrunner', 'Earn your first 100 coins within 5 minutes of signup', 'legendary', 100, 30, true, null),
  ('h-philanthropist', 'Philanthropist', 'Gift 10000 coins total', 'legendary', 1000, 200, true, 'b-philanthropist'),
  ('h-arcade-rat', 'Arcade Rat', 'Play 10 different games in one day', 'legendary', 250, 60, true, null),
  ('h-deja-vu', 'Deja Vu', 'Play the same game 100 times', 'legendary', 300, 80, true, null),
  ('h-fashion-police', 'Fashion Police', 'Equip 5 cosmetics at once', 'legendary', 200, 50, true, null),
  ('h-dragon-hoard', 'Dragon', 'Hold 100000 coins', 'legendary', 1000, 300, true, 't-dragon'),
  ('h-night-market', 'Night Market', 'Buy a listing after 11 PM', 'legendary', 150, 40, true, null),
  ('h-the-way', 'The Way', 'Type gg in chat 10 times', 'legendary', 50, 15, true, null),
  ('h-observer', 'The Observer', 'View 50 profiles', 'legendary', 100, 25, true, null),
  ('h-teacher-pet', 'Teacher''s Pet', 'Read every page of Coin Swap', 'legendary', 200, 60, true, null),
  ('h-orbit', 'Orbit', 'Follow 10 people and have 10 followers', 'legendary', 250, 60, true, null),
  ('h-patient-zero', 'Patient Zero', 'Join an owner-created server on day one', 'legendary', 150, 40, true, null),
  ('h-wordsmith', 'Wordsmith', 'Send a message that is exactly 300 characters', 'legendary', 120, 30, true, null),
  ('h-ascii', 'ASCII Artist', 'Post 10 messages containing a kaomoji', 'legendary', 120, 30, true, null),
  ('h-single-thread', 'Single Thread', 'Send 500 messages in one conversation', 'legendary', 300, 75, true, null),
  ('h-no-life', 'Touch Grass', 'Be online for 100 hours total', 'legendary', 1000, 250, true, 't-grass'),
  ('h-balanced', 'Perfectly Balanced', 'Have earned and spent an equal amount', 'legendary', 250, 60, true, null),
  ('h-redacted', 'REDACTED', '??????', 'legendary', 500, 100, true, 't-redacted'),
  ('h-error-404', 'Error 404', 'Achievement not found', 'legendary', 404, 40, true, null),
  ('h-coin-flip', 'Coin Flip', 'Buy 2 items exactly 1 second apart', 'legendary', 100, 25, true, null)
on conflict (id) do nothing;

insert into public.achievements (id, name, description, rarity, coins, xp, hidden, item_reward) values
  ('gp2-7500', 'Game 7.5k', 'Launch 7500 games', 'common', 30, 8, false, null),
  ('gp2-10000', 'Game 10k', 'Launch 10000 games', 'uncommon', 58, 14, false, null),
  ('xp2-35000', 'XP 35k', 'Reach 35000 total XP', 'common', 30, 8, false, null),
  ('xp2-50000', 'XP 50k', 'Reach 50000 total XP', 'common', 58, 14, false, null),
  ('xp2-75000', 'XP 75k', 'Reach 75000 total XP', 'uncommon', 105, 23, false, null),
  ('xp2-100000', 'XP 100k', 'Reach 100000 total XP', 'rare', 191, 39, false, null),
  ('lvl2-125', 'Level 125', 'Reach level 125', 'common', 30, 8, false, null),
  ('lvl2-150', 'Level 150', 'Reach level 150', 'common', 58, 14, false, null),
  ('lvl2-200', 'Level 200', 'Reach level 200', 'uncommon', 105, 23, false, null),
  ('lvl2-250', 'Level 250', 'Reach level 250', 'rare', 191, 39, false, null),
  ('earn2-250000', 'Earn 250k', 'Earn 250000 coins in total', 'common', 30, 8, false, null),
  ('earn2-500000', 'Earn 500k', 'Earn 500000 coins in total', 'uncommon', 58, 14, false, null),
  ('earn2-1000000', 'Earn 1000k', 'Earn 1000000 coins in total', 'rare', 105, 23, false, null),
  ('spend2-100000', 'Spend 100k', 'Spend 100000 coins in total', 'common', 30, 8, false, null),
  ('spend2-250000', 'Spend 250k', 'Spend 250000 coins in total', 'uncommon', 58, 14, false, null),
  ('spend2-500000', 'Spend 500k', 'Spend 500000 coins in total', 'rare', 105, 23, false, null),
  ('msg2-7500', 'Chatty 7.5k', 'Send 7500 chat messages', 'common', 30, 8, false, null),
  ('msg2-10000', 'Chatty 10k', 'Send 10000 chat messages', 'uncommon', 58, 14, false, null),
  ('time2-14400', 'Regular 14.4k', 'Spend 240 hours on Coin Swap', 'common', 30, 8, false, null),
  ('time2-28800', 'Regular 28.8k', 'Spend 480 hours on Coin Swap', 'uncommon', 58, 14, false, null),
  ('fr2-75', 'Social 75', 'Have 75 friends', 'common', 30, 8, false, null),
  ('fr2-100', 'Social 100', 'Have 100 friends', 'uncommon', 58, 14, false, null),
  ('fol2-250', 'Famous 250', 'Get 250 followers', 'common', 30, 8, false, null),
  ('fol2-500', 'Famous 500', 'Get 500 followers', 'uncommon', 58, 14, false, null),
  ('ach2-500', 'Achiever 500', 'Unlock 500 achievements', 'common', 30, 8, false, null),
  ('daily2-150', 'Streak 150', 'Reach a 150-day login streak', 'common', 30, 8, false, null),
  ('daily2-200', 'Streak 200', 'Reach a 200-day login streak', 'uncommon', 58, 14, false, null),
  ('daily2-365', 'Streak 365', 'Reach a 365-day login streak', 'rare', 105, 23, false, null),
  ('big-250', 'Big Win 250', 'Receive a single reward of 250+ coins', 'common', 30, 8, false, null),
  ('big-500', 'Big Win 500', 'Receive a single reward of 500+ coins', 'common', 58, 14, false, null),
  ('big-750', 'Big Win 750', 'Receive a single reward of 750+ coins', 'common', 105, 23, false, null),
  ('big-1000', 'Big Win 1k', 'Receive a single reward of 1000+ coins', 'uncommon', 191, 39, false, null),
  ('big-2500', 'Big Win 2.5k', 'Receive a single reward of 2500+ coins', 'uncommon', 351, 67, false, null),
  ('big-5000', 'Big Win 5k', 'Receive a single reward of 5000+ coins', 'rare', 649, 114, false, null),
  ('big-7500', 'Big Win 7.5k', 'Receive a single reward of 7500+ coins', 'rare', 1211, 193, false, null),
  ('big-10000', 'Big Win 10k', 'Receive a single reward of 10000+ coins', 'epic', 2275, 328, false, null),
  ('rar-common', 'Common Collection', 'Own 10 common items', 'uncommon', 50, 15, false, null),
  ('rar-uncommon', 'Uncommon Collection', 'Own 10 uncommon items', 'uncommon', 100, 30, false, null),
  ('rar-rare', 'Rare Collection', 'Own 10 rare items', 'uncommon', 150, 45, false, null),
  ('rar-epic', 'Epic Collection', 'Own 10 epic items', 'uncommon', 200, 60, false, null),
  ('rar-legendary', 'Legendary Collection', 'Own 10 legendary items', 'uncommon', 250, 75, false, null),
  ('cat-puzzle', 'Puzzle Regular', 'Play Puzzle games 10 times', 'uncommon', 60, 20, false, null),
  ('cat-arcade', 'Arcade Regular', 'Play Arcade games 10 times', 'uncommon', 80, 25, false, null),
  ('cat-idle', 'Idle Regular', 'Play Idle games 10 times', 'uncommon', 100, 30, false, null),
  ('cat-driving', 'Driving Regular', 'Play Driving games 10 times', 'uncommon', 120, 35, false, null),
  ('cat-action', 'Action Regular', 'Play Action games 10 times', 'uncommon', 140, 40, false, null),
  ('cat-multiplayer', 'Multiplayer Regular', 'Play Multiplayer games 10 times', 'uncommon', 160, 45, false, null),
  ('cat-sports', 'Sports Regular', 'Play Sports games 10 times', 'uncommon', 180, 50, false, null),
  ('cat-sim', 'Sim Regular', 'Play Sim games 10 times', 'uncommon', 200, 55, false, null)
on conflict (id) do nothing;

insert into public.achievements (id, name, description, rarity, coins, xp, hidden, item_reward) values
  ('sc-2048-32000', '2048 Pro 7', 'Score 32,000 in 2048', 'epic', 900, 70, false, null),
  ('sc-2048-64000', '2048 Pro 8', 'Score 64,000 in 2048', 'legendary', 1300, 100, false, null),
  ('sc-flappy-150', 'Flappy Bird Pro 7', 'Score 150 in Flappy Bird', 'epic', 900, 70, false, null),
  ('sc-flappy-250', 'Flappy Bird Pro 8', 'Score 250 in Flappy Bird', 'legendary', 1300, 100, false, null),
  ('sc-doodle-75000', 'Doodle Jump Pro 7', 'Score 75,000 in Doodle Jump', 'epic', 900, 70, false, null),
  ('sc-doodle-100000', 'Doodle Jump Pro 8', 'Score 100,000 in Doodle Jump', 'legendary', 1300, 100, false, null),
  ('sc-drivemad-15', 'Drive Mad Pro 7', 'Score 15 in Drive Mad', 'epic', 900, 70, false, null),
  ('sc-drivemad-20', 'Drive Mad Pro 8', 'Score 20 in Drive Mad', 'legendary', 1300, 100, false, null),
  ('sc-cookie-10000000000', 'Cookie Clicker Pro 7', 'Score 10,000,000,000 in Cookie Clicker', 'epic', 900, 70, false, null),
  ('sc-cookie-100000000000', 'Cookie Clicker Pro 8', 'Score 100,000,000,000 in Cookie Clicker', 'legendary', 1300, 100, false, null),
  ('sc-paperio-100', 'Paper.io 2 Pro 7', 'Score 100 in Paper.io 2', 'epic', 900, 70, false, null),
  ('sc-paperio-150', 'Paper.io 2 Pro 8', 'Score 150 in Paper.io 2', 'legendary', 1300, 100, false, null),
  ('sc-retrobowl-28', 'Retro Bowl Pro 7', 'Score 28 in Retro Bowl', 'epic', 900, 70, false, null),
  ('sc-retrobowl-35', 'Retro Bowl Pro 8', 'Score 35 in Retro Bowl', 'legendary', 1300, 100, false, null),
  ('sc-ngon-3600', 'n-gon Pro 7', 'Score 3,600 in n-gon', 'epic', 900, 70, false, null),
  ('sc-ngon-7200', 'n-gon Pro 8', 'Score 7,200 in n-gon', 'legendary', 1300, 100, false, null),
  ('sc-idlebreak-250000', 'Idle Breakout Pro 7', 'Score 250,000 in Idle Breakout', 'epic', 900, 70, false, null),
  ('sc-idlebreak-500000', 'Idle Breakout Pro 8', 'Score 500,000 in Idle Breakout', 'legendary', 1300, 100, false, null),
  ('sc-spacebar-1000000', 'Spacebar Clicker Pro 7', 'Score 1,000,000 in Spacebar Clicker', 'epic', 900, 70, false, null),
  ('sc-spacebar-5000000', 'Spacebar Clicker Pro 8', 'Score 5,000,000 in Spacebar Clicker', 'legendary', 1300, 100, false, null),
  ('hold2-250000', 'Saver 250k', 'Hold 250000 coins at once', 'common', 30, 8, false, null),
  ('hold2-500000', 'Saver 500k', 'Hold 500000 coins at once', 'uncommon', 58, 14, false, null),
  ('hold2-1000000', 'Saver 1000k', 'Hold 1000000 coins at once', 'rare', 105, 23, false, null),
  ('list2-100', 'Seller 100', 'Create 100 marketplace listings', 'common', 30, 8, false, null),
  ('list2-250', 'Seller 250', 'Create 250 marketplace listings', 'uncommon', 58, 14, false, null),
  ('buy2-100', 'Buyer 100', 'Complete 100 marketplace purchases', 'common', 30, 8, false, null),
  ('buy2-250', 'Buyer 250', 'Complete 250 marketplace purchases', 'uncommon', 58, 14, false, null),
  ('sale2-100', 'Merchant 100', 'Sell 100 listings', 'common', 30, 8, false, null),
  ('sale2-250', 'Merchant 250', 'Sell 250 listings', 'uncommon', 58, 14, false, null),
  ('dm2-100', 'DM 100', 'Open 100 direct message conversations', 'common', 30, 8, false, null),
  ('dm2-250', 'DM 250', 'Open 250 direct message conversations', 'uncommon', 58, 14, false, null),
  ('sub2-15', 'Creator 15', 'Submit 15 games', 'common', 30, 8, false, null),
  ('sub2-25', 'Creator 25', 'Submit 25 games', 'uncommon', 58, 14, false, null),
  ('th2-15', 'Decorator 15', 'Own 15 premium themes', 'common', 30, 8, false, null),
  ('th2-20', 'Decorator 20', 'Own 20 premium themes', 'uncommon', 58, 14, false, null),
  ('cos2-30', 'Fashion 30', 'Own 30 cosmetics', 'common', 30, 8, false, null),
  ('cos2-40', 'Fashion 40', 'Own 40 cosmetics', 'uncommon', 58, 14, false, null),
  ('own2-150', 'Collector 150', 'Own 150 shop items', 'common', 30, 8, false, null),
  ('own2-200', 'Collector 200', 'Own 200 shop items', 'uncommon', 58, 14, false, null),
  ('ping2-250', 'Pinged 250', 'Get mentioned 250 times', 'common', 30, 8, false, null),
  ('ping2-500', 'Pinged 500', 'Get mentioned 500 times', 'uncommon', 58, 14, false, null),
  ('gift2-100', 'Gifter 100', 'Gift 100 times', 'common', 30, 8, false, null),
  ('gift2-250', 'Gifter 250', 'Gift 250 times', 'uncommon', 58, 14, false, null)
on conflict (id) do nothing;

-- v5 hotfix: the global messages table stores the USERNAME in sender (text),
-- so the mention trigger must resolve by username, not profile id.
create or replace function public.notify_mentions()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  sender record;
  body text;
  tok text;
  mentioned record;
  n int := 0;
  is_staff boolean;
  sender_key text;
  sid uuid;
  src text;
begin
  sender_key := coalesce(new.sender::text, '');
  begin sid := sender_key::uuid; exception when others then sid := null; end;
  select * into sender from public.profiles
    where (sid is not null and id = sid) or lower(username) = lower(sender_key)
    limit 1;
  if sender.id is null then return new; end if;
  is_staff := sender.role in ('owner','admin');
  IF TG_TABLE_NAME = 'messages' THEN body := new.text; ELSE body := coalesce(new.body, ''); END IF;
  IF TG_TABLE_NAME = 'messages' THEN src := 'chat:global'; ELSE src := 'chat:' || new.space_id::text; END IF;

  if body ilike '%@mods%' then
    insert into public.notifications (user_id, type, text, link)
    select p2.id, 'mention',
      left(sender.username || ' pinged @mods: ' || left(body, 120), 200), src
    from public.profiles p2
    where p2.role in ('owner','admin') and p2.id <> sender.id
      and (p2.pings_enabled or is_staff);
  end if;

  for tok in select (regexp_matches(body, '@([a-zA-Z0-9_]{2,20})', 'g'))[1] loop
    exit when n >= 10;
    if lower(tok) = 'mods' then continue; end if;
    select * into mentioned from public.profiles
      where lower(username) = lower(tok) and id <> sender.id limit 1;
    if mentioned.id is not null then
      if mentioned.pings_enabled or is_staff then
        insert into public.notifications (user_id, type, text, link)
        values (mentioned.id, 'mention',
          left(sender.username || ' mentioned you: ' || left(body, 120), 200), src);
        n := n + 1;
      end if;
    end if;
  end loop;
  return new;
end $$;

-- v5 hotfix: mention notifications reference a link column
alter table public.notifications add column if not exists link text not null default '';
