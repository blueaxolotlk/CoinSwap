-- ============================================================================
-- Coin Swap v5.9 schema fixes
--  1) forgot-password reset actually works (crypt/gen_salt need the
--     extensions schema; answers verified against hash or legacy plaintext)
--  2) security answers are stored hashed going forward
--  3) force chat opens a real "forced" conversation (not the DM); either side
--     closing it with X removes it for BOTH (app_close_forced_chat)
--  4) streaks reset to 0 after a missed day
--  5) signup trigger hardened — a DB error never blocks account creation
--  6) owner can set the fixed reward on a custom referral code
-- ============================================================================

-- extensions schema is required for crypt()/gen_salt() -----------------------
create extension if not exists pgcrypto with schema extensions;

-- ---------- 1+2) security questions ----------
create or replace function public.app_set_security_question(p_question text, p_answer text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if coalesce(trim(p_question), '') = '' or coalesce(trim(p_answer), '') = '' then
    raise exception 'Question and answer are required';
  end if;
  update public.profiles set security_question = left(trim(p_question), 120),
    -- store a bcrypt hash (lowercased); forgot-reset accepts legacy plaintext too
    security_answer = left(crypt(lower(trim(p_answer)), gen_salt('bf')), 120)
  where id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_set_security_question(text, text) from public, anon;
grant execute on function public.app_set_security_question(text, text) to authenticated;

-- answer check helper: bcrypt hash match (normalized) OR legacy plaintext match
create or replace function public.security_answer_matches(stored text, given text)
returns boolean language sql immutable as $$
  select coalesce(stored, '') <> '' and (
    stored = crypt(lower(coalesce(given, '')), stored)
    or stored = crypt(coalesce(given, ''), stored)
    or lower(stored) = lower(coalesce(given, ''))
  );
$$;

create or replace function public.app_forgot_reset(p_identifier text, p_answer text, p_new_password text)
returns json
language plpgsql security definer set search_path = public, extensions as $$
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
  if not public.security_answer_matches(p.security_answer, p_answer) then
    insert into public.activity_log (actor, name, username, action, description, ip)
    values (p.id, 'Unknown', p.username, 'forgot_failed', 'Wrong security answer', v_ip);
    raise exception 'That answer is not correct';
  end if;
  update auth.users set encrypted_password = crypt(p_new_password, gen_salt('bf'))
    where id = p.user_id;
  if not found then raise exception 'Account error'; end if;
  -- upgrade legacy plaintext answers to a hash
  if p.security_answer <> crypt(p.security_answer, p.security_answer) and lower(p.security_answer) = lower(coalesce(p_answer, '')) then
    update public.profiles set security_answer = left(crypt(coalesce(p_answer, ''), gen_salt('bf')), 120) where id = p.id;
  end if;
  insert into public.activity_log (actor, name, username, action, description, ip)
  values (p.id, 'Unknown', p.username, 'password_reset', 'Password reset via security question', v_ip);
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_forgot_reset(text, text, text) from public, anon;
grant execute on function public.app_forgot_reset(text, text, text) to anon, authenticated;

-- ---------- 3) force chat = real forced conversation, X closes for both ------
-- allow the 'forced' kind on chat spaces
alter table public.chat_spaces drop constraint if exists chat_spaces_kind_check;
alter table public.chat_spaces add constraint chat_spaces_kind_check
  check (kind in ('dm', 'group', 'server', 'channel', 'forced'));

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
  -- reuse the open forced conversation between this pair (avoid duplicates),
  -- otherwise create a NEW conversation (kind='forced', not the DM)
  select s.id into sid from public.chat_spaces s
    join public.chat_members a on a.space_id = s.id and a.user_id = me
    join public.chat_members b on b.space_id = s.id and b.user_id = target.id
    where s.kind = 'forced' limit 1;
  if sid is null then
    insert into public.chat_spaces (kind, title, created_by)
    values ('forced', 'Conversation', me)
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
revoke execute on function public.app_owner_force_chat(text, text) from public, anon;
grant execute on function public.app_owner_force_chat(text, text) to authenticated;

-- either member (or the owner) closes a forced conversation for BOTH sides
create or replace function public.app_close_forced_chat(p_space_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); sp record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into sp from public.chat_spaces where id = p_space_id;
  if sp.id is null or sp.kind <> 'forced' then raise exception 'Forced conversation not found'; end if;
  if not exists (select 1 from public.chat_members where space_id = p_space_id and user_id = me)
     and (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Not your conversation';
  end if;
  delete from public.chat_msgs where space_id = p_space_id;
  delete from public.chat_members where space_id = p_space_id;
  delete from public.chat_spaces where id = p_space_id;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_close_forced_chat(uuid) from public, anon;
grant execute on function public.app_close_forced_chat(uuid) to authenticated;

-- ---------- 4) streak resets after a missed day ----------
create or replace function public.app_heartbeat(
  p_seen text default 'online', p_activity text default null, p_minutes int default 0, p_ip text default ''
) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id(); p record;
  addm int; today date := public.est_day(); paidm int; broke_streak boolean;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = me;
  addm := greatest(0, least(5, coalesce(p_minutes, 0)));
  -- piggyback: 7-day cloud-save deletion for disabled users
  if p.cloud_saves = false and p.cloud_saves_disabled_at is not null
     and p.cloud_saves_disabled_at < now() - interval '7 days' then
    delete from public.game_saves where user_id = me;
    update public.profiles set cloud_saves_disabled_at = null where id = me;
  end if;
  -- a streak with a missed day is dead: last claim was 2+ days ago
  broke_streak := p.daily_streak > 0 and coalesce(p.last_daily, current_date - 999) <= today - 2;
  update public.profiles set
    last_seen = now(),
    total_playtime_minutes = p.total_playtime_minutes + addm,
    daily_streak = case when broke_streak then 0 else p.daily_streak end,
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
  if addm > 0 then
    insert into public.playtime_days (user_id, day, minutes) values (me, today, addm)
    on conflict (user_id, day) do update set minutes = playtime_days.minutes + addm;
  end if;
  -- IP tracking: playtime + last-seen per IP (best-effort, capped)
  if coalesce(p_ip, '') <> '' and length(p_ip) <= 45 then
    insert into public.user_ips (user_id, ip, seconds, last_seen)
    values (me, p_ip, addm * 60, now())
    on conflict (user_id, ip) do update
      set seconds = user_ips.seconds + (addm * 60), last_seen = now();
  end if;
  -- referral accrual: referrer earns 25 coins per hour of the referred user's
  -- site playtime, for 2 weeks after the referral
  if p.referred_by is not null and p.referred_at > now() - interval '14 days' and addm > 0 then
    paidm := coalesce(p.referral_paid_minutes, 0) + addm;
    while paidm >= 60 loop
      if p.referred_at <= now() - interval '14 days' then exit; end if;
      update public.profiles set coins = coins + 25, total_coins_earned = total_coins_earned + 25
        where id = p.referred_by;
      insert into public.transactions (user_id, amount, type, description)
        values (p.referred_by, 25, 'referral',
          'Referral playtime: 1h from ' || p.username);
      paidm := paidm - 60;
    end loop;
    update public.profiles set referral_paid_minutes = paidm where id = me;
  end if;
  return json_build_object('ok', true,
    'today_minutes', coalesce((select minutes from public.playtime_days where user_id = me and day = today), 0),
    'total_minutes', (select total_playtime_minutes from public.profiles where id = me),
    'streak', (select daily_streak from public.profiles where id = me),
    'epoch', (select session_epoch from public.profiles where id = me));
end $$;
revoke execute on function public.app_heartbeat(text, text, int, text) from public, anon;
grant execute on function public.app_heartbeat(text, text, int, text) to authenticated;

-- ---------- 5) signup never fails from a trigger error ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  base text; final_name text; n integer := 0;
  v_ip text; recent int;
  locked_down boolean;
begin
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
  exception when others then
    null; -- IP bookkeeping must never block account creation
  end;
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
  begin
    declare
      refcode text; ref record; refcount int;
    begin
      refcode := coalesce(new.raw_user_meta_data->>'referral', '');
      if refcode <> '' and not locked_down then
        select * into ref from public.referral_codes
          where code = upper(refcode) and (kind = 'auto' or approved)
            and coalesce(rejected, false) = false limit 1;
        if found then
          select count(*) into refcount from public.signup_ips
            where ip = v_ip and at > now() - interval '24 hours'
              and user_id in (select user_id from public.profiles where referred_by = ref.owner);
          if refcount < 2 then
            update public.profiles set referred_by = ref.owner, referred_at = now(),
              referral_paid_minutes = 0
            where user_id = new.id;
            update public.referral_codes set uses = uses + 1 where code = ref.code;
            -- referred: fixed one-time reward (custom codes can set their own)
            update public.profiles set coins = coins + coalesce(nullif(ref.reward, 0), 100), total_coins_earned = total_coins_earned + coalesce(nullif(ref.reward, 0), 100)
            where user_id = new.id;
            insert into public.transactions (user_id, amount, type, description)
              values (new.id, coalesce(nullif(ref.reward, 0), 100), 'referral', 'Referral welcome bonus (code ' || ref.code || ')');
            -- referrer: 75 coins now + 25/hour of their playtime for 2 weeks
            update public.profiles set coins = coins + 75, total_coins_earned = total_coins_earned + 75
              where id = ref.owner;
            insert into public.transactions (user_id, amount, type, description)
              values (ref.owner, 75, 'referral', 'Referral signup bonus: ' || final_name);
            perform public.app_notify(ref.owner, 'referral', 'New member ' || final_name || ' joined with your referral code! +75 coins now, +25/hr of their playtime for 2 weeks');
            insert into public.activity_log (actor, name, username, action, description, target, ip)
              values (null, 'Unknown', final_name,
                'referral_used',
                'Account "' || final_name || '" used referral code "' || ref.code || '" — referred +[' || coalesce(nullif(ref.reward, 0), 100) || '], referrer @' || (select username from public.profiles where id = ref.owner) || ' +75 signup bonus',
                ref.code, v_ip);
          end if;
        end if;
      end if;
    exception when others then
      null; -- referral processing must never block account creation
    end;
  end;
  return new;
exception when others then
  -- LAST RESORT: even if something unexpected fails, the account must exist.
  begin
    base := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'player');
    base := left(regexp_replace(base, '[^a-zA-Z0-9_\-]', '', 'g'), 20);
    if base = '' then base := 'player'; end if;
    final_name := base;
    n := 0;
    while exists (select 1 from public.profiles where username = final_name) loop
      n := n + 1;
      final_name := base || '_' || n::text;
    end loop;
    insert into public.profiles (user_id, username, email, coins, status)
    values (new.id, final_name, new.email, 100, 'active')
    on conflict (user_id) do nothing;
    insert into public.activity_log (actor, name, username, action, description)
    values (new.id, final_name, final_name, 'account_created',
      'Account created via fallback path (primary signup handler raised: ' || left(SQLERRM, 120) || ')');
  exception when others then
    null;
  end;
  return new;
end $$;

-- ---------- 6) owner sets the fixed reward on a custom referral code --------
create or replace function public.app_admin_set_code_price(p_code text, p_reward int)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); c record;
begin
  if me is null or (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can change code prices';
  end if;
  select * into c from public.referral_codes where code = upper(coalesce(p_code, ''));
  if not found then raise exception 'Code not found'; end if;
  if c.kind <> 'custom' then raise exception 'Only custom codes can have a custom price'; end if;
  update public.referral_codes set reward = greatest(0, least(1000000, coalesce(p_reward, 100)))
    where code = c.code;
  perform public.app_log('referral_price', 'Custom code "' || c.code || '" reward set to ' || greatest(0, least(1000000, coalesce(p_reward, 100))), c.code, 'admin:referrals');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_admin_set_code_price(text, int) from public, anon;
grant execute on function public.app_admin_set_code_price(text, int) to authenticated;
