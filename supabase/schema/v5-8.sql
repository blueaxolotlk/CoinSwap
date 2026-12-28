-- ============================================================
-- Coin Swap v5.8 — signup lockdown enforced, start 100 coins,
-- forgot-password via security question, owner message delete,
-- force-chat = real DM, per-submission rewards, editable role
-- permissions, referral reject state, notifications clear-all RPC.
-- ============================================================

-- ---------- 1) new accounts start with 100 coins ----------
alter table public.profiles alter column coins set default 100;

-- ---------- 2) signup lockdown enforced in the signup trigger ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text; final_name text; n integer := 0;
  v_ip text; recent int;
  locked_down boolean;
begin
  v_ip := coalesce(
    nullif(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), ''),
    coalesce(current_setting('request.headers', true)::json->>'x-real-ip', ''), 'unknown');
  -- IP ban check: banned IPs cannot create accounts
  if exists (select 1 from public.banned_ips where ip = v_ip) then
    insert into public.activity_log (actor, name, username, action, description, ip)
    values (null, 'Unknown', '—', 'security_signup_block', 'Blocked signup from banned IP', v_ip);
    raise exception 'Signup is not available from this network.';
  end if;
  select count(*) into recent from public.signup_ips
    where ip = v_ip and at > now() - interval '3 hours';
  if recent >= 2 then
    insert into public.activity_log (actor, name, username, action, description, target, ip)
    values (null, 'Unknown', '—', 'security_signup_block',
      'Blocked account creation (IP created ' || recent || ' accounts in 3h)', v_ip, v_ip);
    raise exception 'Signup temporarily unavailable from this network. Try again later.';
  end if;
  insert into public.signup_ips (ip, user_id) values (v_ip, new.id);
  -- signup lockdown: new accounts are created PENDING approval
  locked_down := coalesce((select value from public.site_settings where key = 'signup_lockdown'), 'off') = 'on';
  base := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'player');
  base := left(regexp_replace(base, '[^a-zA-Z0-9_\-]', '', 'g'), 20);
  if base = '' then base := 'player'; end if;
  final_name := base;
  while exists (select 1 from public.profiles where username = final_name) loop
    n := n + 1;
    final_name := base || '_' || n::text;
  end loop;
  insert into public.profiles (user_id, username, email, coins, status)
  values (new.id, final_name, new.email, 100,
    case when locked_down then 'pending' else 'active' end);
  if locked_down then
    insert into public.activity_log (actor, name, username, action, description, target, ip)
    values (new.id, final_name, final_name, 'account_created',
      'Signup during LOCKDOWN — account pending admin approval', final_name, v_ip);
  end if;
  -- referral processing: referred gets the code's fixed reward once (default
  -- 100); referrer gets 75 now + 25/hour of the referred's playtime for 2
  -- weeks (paid in app_heartbeat). 2 referrals per IP per code per day.
  declare
    refcode text; ref record; refcount int;
  begin
    refcode := coalesce(new.raw_user_meta_data->>'referral', '');
    if refcode <> '' and not locked_down then
      select * into ref from public.referral_codes
        where code = upper(refcode) and (kind = 'auto' or approved)
          and coalesce(rejected, false) = false limit 1;
      if found then
        select count(*) into refcount from public.signup_ips si
          join public.profiles p2 on p2.user_id = si.user_id
          join public.profiles p3 on p3.referred_by = ref.owner
          where si.ip = v_ip and p3.referred_at::date = (now() at time zone 'America/New_York')::date;
        if refcount < 2 then
          update public.referral_codes set uses = uses + 1 where code = ref.code;
          update public.profiles set coins = coins + ref.reward, total_coins_earned = total_coins_earned + ref.reward,
            referred_by = ref.owner, referred_at = now()
            where user_id = new.id;
          insert into public.transactions (user_id, amount, type, description)
            values (new.id, ref.reward, 'referral', 'Referral welcome bonus (code ' || ref.code || ')');
          update public.profiles set coins = coins + 75, total_coins_earned = total_coins_earned + 75
            where id = ref.owner;
          insert into public.transactions (user_id, amount, type, description)
            values (ref.owner, 75, 'referral', 'Referral signup bonus: ' || final_name);
          perform public.app_notify(ref.owner, 'referral', 'New member ' || final_name || ' joined with your referral code! +75 coins now, +25/hr of their playtime for 2 weeks');
          insert into public.activity_log (actor, name, username, action, description, target, ip)
          select new.id, final_name, final_name, 'referral_used',
            'Account "' || final_name || '" used referral code "' || ref.code || '" — referred +[' || ref.reward || '], referrer @' || (select username from public.profiles where id = ref.owner) || ' +75 signup bonus',
            final_name, v_ip;
        else
          insert into public.activity_log (actor, name, username, action, description, ip)
          values (null, 'Unknown', final_name, 'referral_ip_limit',
            'Referral code "' || ref.code || '" skipped — IP ' || v_ip || ' already referred 2 accounts with this code today', v_ip);
        end if;
      end if;
    end if;
  end;
  return new;
end $$;

-- ---------- 3) forgot password via security question ----------
create extension if not exists pgcrypto;

-- step 1: get the security question for an identifier (username or email)
create or replace function public.app_forgot_question(p_identifier text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  p record;
  v_ip text := coalesce(
    nullif(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), ''),
    coalesce(current_setting('request.headers', true)::json->>'x-real-ip', ''), 'unknown');
begin
  -- light abuse guard: 20 lookups per IP per hour
  if (select count(*) from public.activity_log
      where action = 'forgot_lookup' and ip = v_ip and at > now() - interval '1 hour') > 20 then
    raise exception 'Too many attempts — try again later';
  end if;
  select * into p from public.profiles
    where lower(username) = lower(coalesce(p_identifier, ''))
       or lower(email) = lower(coalesce(p_identifier, ''))
    limit 1;
  insert into public.activity_log (actor, name, username, action, description, ip)
  values (null, 'Unknown', coalesce(p.username, '—'), 'forgot_lookup', 'Forgot-password lookup', v_ip);
  if p.id is null then raise exception 'No account with that username or email'; end if;
  if coalesce(p.security_question, '') = '' or coalesce(p.security_answer, '') = '' then
    return json_build_object('ok', false, 'reason', 'not_set_up');
  end if;
  return json_build_object('ok', true, 'question', p.security_question);
end $$;

-- step 2: verify the answer, then set the new password
create or replace function public.app_forgot_reset(p_identifier text, p_answer text, p_new_password text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  p record;
  v_ip text := coalesce(
    nullif(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), ''),
    coalesce(current_setting('request.headers', true)::json->>'x-real-ip', ''), 'unknown');
begin
  -- abuse guard: 8 wrong answers per IP per hour
  if (select count(*) from public.activity_log
      where action = 'forgot_failed' and ip = v_ip and at > now() - interval '1 hour') >= 8 then
    raise exception 'Too many failed attempts — try again later';
  end if;
  if length(coalesce(p_new_password, '')) < 6 or length(p_new_password) > 72 then
    raise exception 'Password must be 6-72 characters';
  end if;
  select * into p from public.profiles
    where lower(username) = lower(coalesce(p_identifier, ''))
       or lower(email) = lower(coalesce(p_identifier, ''))
    limit 1;
  if p.id is null then raise exception 'No account with that username or email'; end if;
  if coalesce(p.security_question, '') = '' or coalesce(p.security_answer, '') = '' then
    raise exception 'No security question set up on this account';
  end if;
  if lower(coalesce(p_answer, '')) <> lower(p.security_answer) then
    insert into public.activity_log (actor, name, username, action, description, ip)
    values (p.id, 'Unknown', p.username, 'forgot_failed', 'Wrong security answer', v_ip);
    raise exception 'That answer is not correct';
  end if;
  update auth.users set encrypted_password = crypt(p_new_password, gen_salt('bf'))
    where id = p.user_id;
  if not found then raise exception 'Account error'; end if;
  insert into public.activity_log (actor, name, username, action, description, ip)
  values (p.id, 'Unknown', p.username, 'password_reset', 'Password reset via security question', v_ip);
  return json_build_object('ok', true);
end $$;

-- ---------- 4) owner/admin can delete (tombstone) anyone's chat message ----------
drop policy if exists "msgs_update" on public.chat_msgs;
create policy "msgs_update" on public.chat_msgs for update using (
  (sender = public.my_profile_id()
    and exists (select 1 from public.chat_members m where m.space_id = space_id and m.user_id = public.my_profile_id()))
  or coalesce((select role from public.profiles where id = public.my_profile_id()), '') in ('owner', 'admin')
);

-- ---------- 5) force conversation = a real DM (no blocking overlay) ----------
create or replace function public.app_owner_force_chat(p_username text, p_message text default '')
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); target record; sid uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can force conversations';
  end if;
  select * into target from public.profiles where lower(username) = lower(p_username);
  if target.id is null then raise exception 'User not found'; end if;
  if target.id = me then raise exception 'You cannot force a conversation with yourself'; end if;
  -- reuse or create the DM (a normal conversation both sides can close with X)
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
  if coalesce(p_message, '') <> '' then
    insert into public.chat_msgs (space_id, sender, body)
    values (sid, me, left(p_message, 300));
  end if;
  perform public.app_notify(target.id, 'dm', 'The owner opened a conversation with you');
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'forced_chat_opened', 'Opened a conversation with ' || target.username, target.username, 'chat:' || sid::text);
  return json_build_object('ok', true, 'space_id', sid);
end $$;

-- force-chat overlay is gone: nothing is ever "active" anymore
create or replace function public.app_check_forced_chat()
returns json
language plpgsql security definer set search_path = public as $$
begin
  if public.my_profile_id() is not null then
    update public.forced_chats set active = false, ended_at = now() where active = true;
  end if;
  return json_build_object('active', false);
end $$;

-- ---------- 6) per-submission creator reward (set at approve time) ----------
create or replace function public.app_review_submission(p_id bigint, p_action text, p_note text, p_reward int default null)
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
    reward := greatest(0, least(100000, coalesce(p_reward, 0)));
    update public.profiles set coins = coins + reward,
      total_coins_earned = total_coins_earned + reward
    where id = s.user_id;
    insert into public.transactions (user_id, amount, type, description)
    values (s.user_id, reward, 'submission', 'Game approved: ' || s.title);
    perform public.app_notify(s.user_id, 'submission', 'Your game "' || s.title || '" was approved! +' || reward || ' coins');
  end if;
  return json_build_object('ok', true, 'reward', reward);
end $$;

-- ---------- 7) logs: delete a single entry ----------
create or replace function public.app_admin_delete_log(p_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or not public.has_perm('admin.delete_log') then raise exception 'Not allowed'; end if;
  delete from public.activity_log where id = p_id;
  return json_build_object('ok', true);
end $$;

-- ---------- 8) editable role permissions ----------
create table if not exists public.role_perms (
  role text primary key,
  perms text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.role_perms enable row level security;
create policy "role_perms_read" on public.role_perms for select to authenticated using (true);

insert into public.role_perms (role, perms) values
  ('admin', array['announcements.create','announcements.delete','admin.view_log','admin.delete_log',
    'admin.users','admin.roles','admin.shop','shop.manage','games.review','economy.adjust',
    'lockdown.manage','referrals.approve','submissions.review','chat.moderate','reports.view',
    'reports.manage','settings.edit'])
on conflict (role) do nothing;

create or replace function public.app_admin_set_role_perms(p_role text, p_perms text[])
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then raise exception 'Owner only'; end if;
  if coalesce(p_role, '') not in ('admin', 'member') then raise exception 'Only member/admin role permissions can be edited'; end if;
  insert into public.role_perms (role, perms, updated_at)
  values (p_role, coalesce(p_perms, '{}'), now())
  on conflict (role) do update set perms = excluded.perms, updated_at = now();
  perform public.app_log('role_perms_changed', 'Owner set ' || p_role || ' permissions: ' || array_to_string(coalesce(p_perms, '{}'), ', '), null, 'admin:roles');
  return json_build_object('ok', true);
end $$;

create or replace function public.app_admin_get_role_perms()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select role, perms from public.role_perms
  ) t;
$$;

create or replace function public.my_permissions()
returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  role_name text;
  base text[] := '{}';
  extra text[] := '{}';
  from_table text[] := '{}';
begin
  if me is null then return '{}'::text[]; end if;
  select coalesce(role, 'member'), coalesce(extra_permissions, '{}')
    into role_name, extra
  from public.profiles where id = me;
  if role_name = 'owner' then return array['*']; end if;
  -- editable role permissions (owner-configurable per role)
  select perms into from_table from public.role_perms where role = role_name;
  if role_name = 'admin' and from_table = '{}'::text[] then
    base := array['announcements.create','announcements.delete','admin.view_log','admin.delete_log',
      'admin.users','admin.roles','admin.shop','shop.manage','games.review','economy.adjust',
      'lockdown.manage','referrals.approve','submissions.review','chat.moderate','reports.view',
      'reports.manage','settings.edit'];
  end if;
  return (select array_agg(distinct x) from unnest(base || from_table || extra) x);
end $$;

-- ---------- 9) referral reject keeps its own state ----------
alter table public.referral_codes add column if not exists rejected boolean not null default false;

create or replace function public.app_admin_set_code_approval(p_code text, p_ok boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  c record;
begin
  if me is null or coalesce(public.my_role(), '') not in ('owner', 'admin') then
    raise exception 'Admin only';
  end if;
  select * into c from public.referral_codes where code = upper(coalesce(p_code, ''));
  if not found then raise exception 'Code not found'; end if;
  if c.kind <> 'custom' then raise exception 'Only custom codes need approval'; end if;
  update public.referral_codes set approved = p_ok, rejected = not p_ok where code = c.code;
  perform public.app_log('referral_' || case when p_ok then 'approved' else 'rejected' end,
    'Custom code "' || c.code || '" ' || case when p_ok then 'APPROVED' else 'REJECTED' end, c.code, 'admin:referrals');
  return json_build_object('ok', true);
end $$;

-- ---------- 10) notifications: clear all (server-side) ----------
create or replace function public.app_clear_all_notifications()
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  delete from public.notifications where user_id = me;
  get diagnostics n = row_count;
  return json_build_object('ok', true, 'deleted', n);
end $$;

-- ---------- grants ----------
revoke execute on function public.app_forgot_question(text) from public, anon;
revoke execute on function public.app_forgot_reset(text, text, text) from public, anon;
revoke execute on function public.app_admin_set_role_perms(text, text[]) from public, anon;
revoke execute on function public.app_admin_get_role_perms() from public, anon;
revoke execute on function public.app_clear_all_notifications() from public, anon;
revoke execute on function public.app_admin_delete_log(bigint) from public, anon;
revoke execute on function public.app_review_submission(bigint, text, text, int) from public, anon;
revoke execute on function public.app_forgot_question(text) from authenticated;
revoke execute on function public.app_forgot_reset(text, text, text) from authenticated;
grant execute on function public.app_forgot_question(text) to anon, authenticated;
grant execute on function public.app_forgot_reset(text, text, text) to anon, authenticated;
grant execute on function public.app_admin_set_role_perms(text, text[]) to authenticated;
grant execute on function public.app_admin_get_role_perms() to authenticated;
grant execute on function public.app_clear_all_notifications() to authenticated;
grant execute on function public.app_admin_delete_log(bigint) to authenticated;
grant execute on function public.app_review_submission(bigint, text, text, int) to authenticated;
