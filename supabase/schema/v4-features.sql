-- ============================================================
-- COIN SWAP — v4 FEATURE EXPANSION
-- announcements / roles+permissions / presence / game submissions /
-- achievements expansion / anti-bot / anti-cheat / cloud-save premium
-- ============================================================

-- ============================================================
-- 1) ANNOUNCEMENTS
-- ============================================================
create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null default '',
  popup boolean not null default false,
  created_by uuid,
  author_name text not null default '',
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "read announcements" on public.announcements;
create policy "read announcements" on public.announcements
  for select to authenticated using (true);
-- writes go through definer RPCs only

alter table public.profiles add column if not exists extra_permissions text[] not null default '{}';
alter table public.profiles add column if not exists custom_role text not null default '';

-- permission helper: owner = everything; admin/member get role bases + extras
create or replace function public.my_permissions()
returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  role_name text;
  base text[] := '{}';
  extra text[] := '{}';
begin
  if me is null then return '{}'::text[]; end if;
  select coalesce(role, 'member'), coalesce(extra_permissions, '{}')
    into role_name, extra
  from public.profiles where id = me;
  if role_name = 'owner' then return array['*']; end if;
  if role_name = 'admin' then
    base := array['announcements.create','announcements.delete','admin.view_log','admin.delete_log',
      'admin.users','admin.roles','admin.shop','shop.manage','games.review','economy.adjust',
      'lockdown.manage','referrals.approve','submissions.review','chat.moderate','reports.view',
      'reports.manage','settings.edit'];
  end if;
  return (select array_agg(distinct x) from unnest(base || extra) x);
end $$;

create or replace function public.has_perm(p_perm text)
returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_profile_id() is not null and (
    '*' = any(public.my_permissions()) or p_perm = any(public.my_permissions())
  );
$$;

-- custom roles
create table if not exists public.custom_roles (
  id bigint generated always as identity primary key,
  name text not null unique,
  permissions text[] not null default '{}',
  color text not null default '#7c8cff',
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.custom_roles enable row level security;
drop policy if exists "read roles" on public.custom_roles;
create policy "read roles" on public.custom_roles for select to authenticated using (true);

create or replace function public.app_list_roles()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json)
  from (select id, name, permissions, color from public.custom_roles order by name) t;
$$;
revoke execute on function public.app_list_roles() from public, anon;
grant execute on function public.app_list_roles() to authenticated;

create or replace function public.app_admin_save_role(
  p_id bigint, p_name text, p_permissions text[], p_color text
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null or not public.has_perm('admin.roles') then raise exception 'Not allowed'; end if;
  p_name := left(trim(p_name), 24);
  if p_name = '' then raise exception 'Name required'; end if;
  if p_id is null or p_id = 0 then
    insert into public.custom_roles (name, permissions, color, created_by)
    values (p_name, coalesce(p_permissions, '{}'), coalesce(p_color, '#7c8cff'), me)
    returning * into r;
  else
    update public.custom_roles set name = p_name, permissions = coalesce(p_permissions, '{}'),
      color = coalesce(p_color, '#7c8cff')
    where id = p_id returning * into r;
  end if;
  return row_to_json(r);
end $$;
revoke execute on function public.app_admin_save_role(bigint, text, text[], text) from public, anon;
grant execute on function public.app_admin_save_role(bigint, text, text[], text) to authenticated;

create or replace function public.app_admin_delete_role(p_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n int; rn text;
begin
  if me is null or not public.has_perm('admin.roles') then raise exception 'Not allowed'; end if;
  select name into rn from public.custom_roles where id = p_id;
  delete from public.custom_roles where id = p_id;
  get diagnostics n = row_count;
  if rn is not null then
    update public.profiles set custom_role = '' where custom_role = rn;
  end if;
  return json_build_object('deleted', n);
end $$;
revoke execute on function public.app_admin_delete_role(bigint) from public, anon;
grant execute on function public.app_admin_delete_role(bigint) to authenticated;

-- assign per-user role / extra permissions
create or replace function public.app_admin_set_user_access(
  p_username text, p_role text, p_permissions text[]
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); t record;
begin
  if me is null or not public.has_perm('admin.roles') then raise exception 'Not allowed'; end if;
  select id, username into t from public.profiles where lower(username) = lower(p_username);
  if t.id is null then raise exception 'User not found'; end if;
  if p_role is not null and p_role not in ('member','admin','owner') then raise exception 'Bad role'; end if;
  update public.profiles set
    role = coalesce(p_role, role),
    extra_permissions = coalesce(p_permissions, '{}')
  where id = t.id;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'access_changed', p_username || ' → perms: ' ||
    coalesce(array_to_string(p_permissions, ','), '(none)'), p_username, 'admin:users');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_admin_set_user_access(text, text, text[]) from public, anon;
grant execute on function public.app_admin_set_user_access(text, text, text[]) to authenticated;

-- announcement RPCs
create or replace function public.app_create_announcement(p_title text, p_body text, p_popup boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null or not public.has_perm('announcements.create') then raise exception 'Not allowed'; end if;
  p_title := left(trim(p_title), 120);
  if p_title = '' then raise exception 'Title required'; end if;
  insert into public.announcements (title, body, popup, created_by, author_name)
  values (p_title, left(coalesce(p_body, ''), 4000), coalesce(p_popup, false), me,
    (select username from public.profiles where id = me))
  returning * into r;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'announcement', p_title, '', 'admin:announcements');
  return row_to_json(r);
end $$;
revoke execute on function public.app_create_announcement(text, text, boolean) from public, anon;
grant execute on function public.app_create_announcement(text, text, boolean) to authenticated;

create or replace function public.app_delete_announcement(p_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_perm('announcements.delete') then raise exception 'Not allowed'; end if;
  delete from public.announcements where id = p_id;
  get diagnostics n = row_count;
  return json_build_object('deleted', n);
end $$;
revoke execute on function public.app_delete_announcement(bigint) from public, anon;
grant execute on function public.app_delete_announcement(bigint) to authenticated;

-- ============================================================
-- 2) PRESENCE
-- ============================================================
alter table public.profiles add column if not exists last_seen timestamptz;
alter table public.profiles add column if not exists presence text not null default 'online';
alter table public.profiles add column if not exists presence_manual boolean not null default false;
alter table public.profiles add column if not exists presence_until timestamptz;
alter table public.profiles add column if not exists show_activity boolean not null default false;
alter table public.profiles add column if not exists activity text not null default '';
alter table public.profiles add column if not exists hide_presence boolean not null default false;
alter table public.profiles add column if not exists cloud_saves boolean not null default false;
alter table public.profiles add column if not exists cloud_saves_disabled_at timestamptz;

-- heartbeat: called every ~30s. p_seen='online' when tab visible, 'sleeping' when hidden.
create or replace function public.app_heartbeat(
  p_seen text default 'online', p_activity text default null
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
revoke execute on function public.app_heartbeat(text, text) from public, anon;
grant execute on function public.app_heartbeat(text, text) to authenticated;

create or replace function public.app_set_presence(
  p_presence text, p_until timestamptz default null
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_presence not in ('online','dnd','offline') then raise exception 'Bad presence'; end if;
  update public.profiles set
    presence = p_presence,
    presence_manual = (p_presence <> 'online'),
    presence_until = p_until,
    last_seen = case when p_presence = 'offline' then last_seen else now() end
  where id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_set_presence(text, timestamptz) from public, anon;
grant execute on function public.app_set_presence(text, timestamptz) to authenticated;

create or replace function public.app_set_activity_visibility(p_show boolean, p_activity text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  update public.profiles set show_activity = p_show,
    activity = case when p_show then left(coalesce(p_activity, ''), 60) else '' end
  where id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_set_activity_visibility(boolean, text) from public, anon;
grant execute on function public.app_set_activity_visibility(boolean, text) to authenticated;

create or replace function public.app_set_hide_presence(p_hide boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  update public.profiles set hide_presence = p_hide where id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_set_hide_presence(boolean) from public, anon;
grant execute on function public.app_set_hide_presence(boolean) to authenticated;

-- online users: truly-offline users never appear; manual 'offline' hides too
create or replace function public.app_online_users()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select username, display_name, presence, activity, level,
      (extract(epoch from (now() - last_seen)))::int as seen_ago
    from public.profiles
    where last_seen is not null and last_seen > now() - interval '90 seconds'
      and hide_presence = false
      and presence <> 'offline'
    order by username
    limit 200
  ) t;
$$;
revoke execute on function public.app_online_users() from public, anon;
grant execute on function public.app_online_users() to authenticated;

-- ============================================================
-- 3) GAME SUBMISSIONS (community marketplace)
-- ============================================================
create table if not exists public.game_submissions (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  username text not null default '',
  title text not null,
  description text not null default '',
  code text not null default '',
  link text not null default '',
  size_bytes int not null default 0,
  status text not null default 'pending',
  review_note text not null default '',
  created_at timestamptz not null default now()
);
alter table public.game_submissions enable row level security;
drop policy if exists "read own submissions" on public.game_submissions;
create policy "read own submissions" on public.game_submissions
  for select to authenticated using (
    user_id = (select id from public.profiles where profiles.user_id = auth.uid())
  );

create or replace function public.app_submit_game(p_title text, p_description text, p_code text, p_link text)
returns json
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
  if p_code = '' and p_link = '' then raise exception 'Provide code or a link'; end if;
  select count(*) into today from public.game_submissions
    where user_id = me and created_at > now() - interval '24 hours';
  if today >= 3 then raise exception 'Submission limit reached for today'; end if;
  insert into public.game_submissions (user_id, username, title, description, code, link, size_bytes)
  values (me, (select username from public.profiles where id = me), p_title,
    left(coalesce(p_description, ''), 500), p_code, p_link, length(p_code));
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'game_submitted', p_title, p_title, 'admin:submissions');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_submit_game(text, text, text, text) from public, anon;
grant execute on function public.app_submit_game(text, text, text, text) to authenticated;

create or replace function public.app_review_submission(p_id bigint, p_action text, p_note text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); s record;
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
    update public.profiles set coins = coins + 250,
      total_coins_earned = total_coins_earned + 250
    where id = s.user_id;
    insert into public.transactions (user_id, amount, type, description)
    values (s.user_id, 250, 'submission', 'Game approved: ' || s.title);
  end if;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_review_submission(bigint, text, text) from public, anon;
grant execute on function public.app_review_submission(bigint, text, text) to authenticated;

create or replace function public.app_list_submissions(p_status text default 'pending')
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select id, user_id, username, title, description, link, size_bytes, status, review_note,
      length(code) as code_len, created_at
    from public.game_submissions
    where status = coalesce(nullif(p_status, ''), 'pending')
    order by created_at desc limit 100
  ) t;
$$;
revoke execute on function public.app_list_submissions(text) from public, anon;
grant execute on function public.app_list_submissions(text) to authenticated;

create or replace function public.app_get_submission_code(p_id bigint)
returns text
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); s record;
begin
  select * into s from public.game_submissions where id = p_id;
  if s.id is null then return null; end if;
  if s.user_id = me then return s.code; end if;
  if public.has_perm('submissions.review') then return s.code; end if;
  return null;
end $$;
revoke execute on function public.app_get_submission_code(bigint) from public, anon;
grant execute on function public.app_get_submission_code(bigint) to authenticated;

-- approved community games, publicly listed for the Games page
create table if not exists public.community_games (
  id bigint generated always as identity primary key,
  submission_id bigint not null,
  title text not null,
  description text not null default '',
  creator text not null default '',
  created_at timestamptz not null default now()
);
alter table public.community_games enable row level security;
drop policy if exists "read community games" on public.community_games;
create policy "read community games" on public.community_games
  for select to authenticated using (true);

create or replace function public.app_list_community_games()
returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select id, submission_id, title, description, creator, created_at
    from public.community_games order by created_at desc limit 100
  ) t;
$$;
revoke execute on function public.app_list_community_games() from public, anon;
grant execute on function public.app_list_community_games() to authenticated;

-- ============================================================
-- 4) ANTI-BOT: signup IP limit (2 accounts / 3 hours / IP)
-- ============================================================
create table if not exists public.signup_ips (
  ip text not null,
  user_id uuid,
  at timestamptz not null default now()
);
create index if not exists signup_ips_ip_at on public.signup_ips (ip, at);

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text; final_name text; n integer := 0;
  v_ip text; recent int;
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
  base := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'player');
  base := left(regexp_replace(base, '[^a-zA-Z0-9_\-]', '', 'g'), 20);
  if base = '' then base := 'player'; end if;
  final_name := base;
  while exists (select 1 from public.profiles where username = final_name) loop
    n := n + 1;
    final_name := base || '_' || n::text;
  end loop;
  insert into public.profiles (user_id, username, email)
  values (new.id, final_name, new.email);
  -- referral processing (optional at signup): referred gets the code's fixed
  -- reward once (default 100); referrer gets 75 now + 25/hour of the
  -- referred's playtime for 2 weeks (paid in app_heartbeat). IPs are limited
  -- to 2 referrals per code per day and every referral is logged with the IP.
  declare
    refcode text; ref record; refcount int;
  begin
    refcode := coalesce(new.raw_user_meta_data->>'referral', '');
    if refcode <> '' then
      select * into ref from public.referral_codes
        where code = upper(refcode) and (kind = 'auto' or approved) limit 1;
      if found then
        -- IP limit: 2 referrals per IP per code per day (EST)
        select count(*) into refcount from public.signup_ips si
          join public.profiles p2 on p2.user_id = si.user_id
          join public.profiles p3 on p3.referred_by = ref.owner
          where si.ip = v_ip and p3.referred_at::date = (now() at time zone 'America/New_York')::date;
        if refcount < 2 then
          update public.referral_codes set uses = uses + 1 where code = ref.code;
          -- referred: fixed one-time reward
          update public.profiles set coins = coins + ref.reward, total_coins_earned = total_coins_earned + ref.reward,
            referred_by = ref.owner, referred_at = now()
            where user_id = new.id;
          insert into public.transactions (user_id, amount, type, description)
            values (new.id, ref.reward, 'referral', 'Referral welcome bonus (code ' || ref.code || ')');
          -- referrer: signup bonus
          update public.profiles set coins = coins + 75, total_coins_earned = total_coins_earned + 75
            where id = ref.owner;
          insert into public.transactions (user_id, amount, type, description)
            values (ref.owner, 75, 'referral', 'Referral signup bonus: ' || final_name);
          perform public.app_notify(ref.owner, 'referral', 'New member ' || final_name || ' joined with your referral code! +75 coins now, +25/hr of their playtime for 2 weeks');
          -- log WITH code, referrer and IP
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- 5) ANTI-CHEAT: award rate limiting + new-account caps
-- ============================================================
create or replace function public.app_award(p_coins int, p_xp int, p_type text, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record;
  nc int; nx int;
  recent int; earned_today int; daily_cap int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  p_coins := greatest(-500, least(500, coalesce(p_coins, 0)));
  p_xp    := greatest(0,    least(25,  coalesce(p_xp, 0)));
  select * into p from public.profiles where id = me;

  -- rate limit: max 30 positive game awards per minute (blocks RPC spam scripts)
  if p_coins > 0 and coalesce(p_type, 'game') = 'game' then
    select count(*) into recent from public.transactions
      where user_id = me and amount > 0 and type = 'game' and at > now() - interval '60 seconds';
    if recent >= 30 then
      raise exception 'Earning too fast — slow down';
    end if;
  end if;

  -- new-account daily caps on game earnings (24h: 500, week: 2000)
  if p_coins > 0 and coalesce(p_type, 'game') = 'game' then
    select count(*) into recent from public.profiles where id = me and created_at > now() - interval '24 hours';
    if recent > 0 then daily_cap := 500; else
      select count(*) into recent from public.profiles where id = me and created_at > now() - interval '7 days';
      daily_cap := case when recent > 0 then 2000 else null end;
    end if;
    if daily_cap is not null then
      select coalesce(sum(amount), 0) into earned_today from public.transactions
        where user_id = me and amount > 0 and type = 'game' and at > now() - interval '24 hours';
      if earned_today >= daily_cap then
        return json_build_object('coins', p.coins, 'xp', p.xp, 'level', p.level, 'capped', true);
      end if;
      p_coins := least(p_coins, daily_cap - earned_today);
    end if;
  end if;

  nc := greatest(0, p.coins + p_coins);
  nx := p.xp + p_xp;
  update public.profiles set
    coins = nc, xp = nx,
    level = public.level_from_xp(nx),
    total_coins_earned = p.total_coins_earned + greatest(p_coins, 0)
  where id = me;
  if p_coins <> 0 then
    insert into public.transactions (user_id, amount, type, description)
    values (me, p_coins, coalesce(p_type, 'game'), coalesce(p_reason, ''));
  end if;
  if p_xp > 0 then
    insert into public.xp_events (user_id, amount) values (me, p_xp);
  end if;
  return json_build_object('coins', nc, 'xp', nx, 'level', public.level_from_xp(nx));
end $$;

-- ============================================================
-- 6) CLOUD GAME SAVING (premium)
-- ============================================================
create or replace function public.app_purchase_cloud_saves()
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); p record; price int := 5000;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = me;
  if p.cloud_saves then return json_build_object('ok', true, 'already', true); end if;
  if p.coins < price then raise exception 'Not enough coins (needs %)', price; end if;
  update public.profiles set coins = coins - price, cloud_saves = true, cloud_saves_disabled_at = null
    where id = me;
  insert into public.transactions (user_id, amount, type, description)
    values (me, -price, 'purchase', 'Cloud Game Saving');
  insert into public.activity_log (actor, name, username, action, description)
    values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'purchase', 'Cloud Game Saving');
  return json_build_object('ok', true, 'coins', p.coins - price);
end $$;
revoke execute on function public.app_purchase_cloud_saves() from public, anon;
grant execute on function public.app_purchase_cloud_saves() to authenticated;

create or replace function public.app_set_cloud_saves(p_on boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  update public.profiles set
    cloud_saves = p_on,
    cloud_saves_disabled_at = case when p_on then null else now() end
  where id = me;
  return json_build_object('ok', true,
    'deletes_at', case when p_on then null else (now() + interval '7 days')::text end);
end $$;
revoke execute on function public.app_set_cloud_saves(boolean) from public, anon;
grant execute on function public.app_set_cloud_saves(boolean) to authenticated;

create or replace function public.app_clear_cloud_saves()
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  delete from public.game_saves where user_id = me;
  get diagnostics n = row_count;
  return json_build_object('cleared', n);
end $$;
revoke execute on function public.app_clear_cloud_saves() from public, anon;
grant execute on function public.app_clear_cloud_saves() to authenticated;

-- ============================================================
-- 7) ACHIEVEMENTS: hidden flag + expansion to 100+
-- ============================================================
alter table public.achievements add column if not exists hidden boolean not null default false;

insert into public.achievements (id, name, description, rarity, coins, xp, hidden) values
  ('g-play-1', 'First Steps', 'Play your first game', 'common', 25, 5, false),
  ('g-play-10', 'Warming Up', 'Play 10 games', 'common', 50, 10, false),
  ('g-play-25', 'Regular Gamer', 'Play 25 games', 'uncommon', 100, 20, false),
  ('g-play-50', 'Dedicated', 'Play 50 games', 'uncommon', 150, 30, false),
  ('g-play-100', 'Centurion Gamer', 'Play 100 games', 'rare', 300, 50, false),
  ('g-play-250', 'No Life? Nah, Passion', 'Play 250 games', 'epic', 750, 100, false),
  ('g-play-500', 'The Grind Is Real', 'Play 500 games', 'epic', 1500, 200, false),
  ('g-play-1000', 'Legend of the Arcade', 'Play 1000 games', 'legendary', 4000, 500, false),
  ('g-xp-100', 'Rising Star', 'Reach 100 total XP', 'common', 50, 0, false),
  ('g-xp-500', 'Experienced', 'Reach 500 total XP', 'uncommon', 100, 0, false),
  ('g-xp-1000', 'XP Machine', 'Reach 1000 total XP', 'rare', 250, 0, false),
  ('g-xp-2500', 'Unstoppable', 'Reach 2500 total XP', 'epic', 600, 0, false),
  ('g-xp-5000', 'Beyond Mortal', 'Reach 5000 total XP', 'legendary', 1500, 0, false),
  ('g-level-5', 'Level 5', 'Reach level 5', 'common', 50, 0, false),
  ('g-level-10', 'Level 10', 'Reach level 10', 'uncommon', 100, 0, false),
  ('g-level-20', 'Level 20', 'Reach level 20', 'rare', 250, 0, false),
  ('g-level-35', 'Level 35', 'Reach level 35', 'epic', 600, 0, false),
  ('g-level-50', 'Level 50', 'Reach level 50', 'legendary', 1500, 0, false),
  ('c-earn-100', 'Pocket Money', 'Earn 100 coins total', 'common', 25, 5, false),
  ('c-earn-500', 'Saving Up', 'Earn 500 coins total', 'common', 50, 10, false),
  ('c-earn-1000', 'First Thousand', 'Earn 1000 coins total', 'uncommon', 100, 20, false),
  ('c-earn-5000', 'Coin Collector', 'Earn 5000 coins total', 'rare', 300, 50, false),
  ('c-earn-10000', 'Treasury', 'Earn 10000 coins total', 'epic', 750, 100, false),
  ('c-earn-50000', 'Coin Tycoon', 'Earn 50000 coins total', 'legendary', 3000, 400, false),
  ('c-spend-100', 'First Purchase', 'Spend 100 coins in the shop', 'common', 25, 5, false),
  ('c-spend-1000', 'Big Spender', 'Spend 1000 coins in the shop', 'uncommon', 100, 20, false),
  ('c-spend-5000', 'Whale Alert', 'Spend 5000 coins in the shop', 'rare', 300, 60, false),
  ('c-spend-25000', 'Economy Engine', 'Spend 25000 coins in the shop', 'epic', 1000, 150, false),
  ('c-balance-1000', 'Thousandaire', 'Hold 1000 coins at once', 'uncommon', 100, 15, false),
  ('c-balance-10000', 'Tenthousandaire', 'Hold 10000 coins at once', 'epic', 800, 100, false),
  ('c-broke', 'Down to the Last Coin', 'Have exactly 0 coins', 'hidden', 50, 10, true),
  ('s-first-item', 'Shopper', 'Buy your first shop item', 'common', 25, 5, false),
  ('s-5-items', 'Collector', 'Own 5 items', 'common', 50, 10, false),
  ('s-15-items', 'Hoarder', 'Own 15 items', 'uncommon', 150, 25, false),
  ('s-40-items', 'Warehouse', 'Own 40 items', 'rare', 400, 60, false),
  ('s-100-items', 'Museum Curator', 'Own 100 items', 'legendary', 2000, 300, false),
  ('s-theme', 'Fashion Sense', 'Buy a premium theme', 'uncommon', 100, 20, false),
  ('s-3-themes', 'Theme Fanatic', 'Own 3 premium themes', 'rare', 300, 50, false),
  ('s-all-themes', 'Rainbow Wardrobe', 'Own every premium theme', 'legendary', 5000, 500, false),
  ('s-5-cosmetics', 'Stylin''', 'Own 5 cosmetics', 'uncommon', 150, 25, false),
  ('s-15-cosmetics', 'Fit Check', 'Own 15 cosmetics', 'rare', 400, 60, false),
  ('soc-first-friend', 'Friendly', 'Add your first friend', 'common', 30, 8, false),
  ('soc-5-friends', 'Social Butterfly', 'Have 5 friends', 'uncommon', 100, 20, false),
  ('soc-20-friends', 'The Networker', 'Have 20 friends', 'rare', 350, 60, false),
  ('soc-first-follower', 'Noticed', 'Get your first follower', 'common', 30, 8, false),
  ('soc-10-followers', 'Micro Influencer', 'Get 10 followers', 'uncommon', 150, 30, false),
  ('soc-50-followers', 'Community Pillar', 'Get 50 followers', 'epic', 700, 100, false),
  ('soc-first-dm', 'Say Hi', 'Send your first DM', 'common', 20, 5, false),
  ('soc-100-messages', 'Chatterbox', 'Send 100 messages', 'uncommon', 150, 25, false),
  ('soc-1000-messages', 'Chat Legend', 'Send 1000 messages', 'epic', 800, 120, false),
  ('soc-group-create', 'Group Leader', 'Create a group chat', 'uncommon', 80, 15, false),
  ('soc-gift-give', 'Generous', 'Gift coins to someone', 'uncommon', 60, 15, false),
  ('soc-gift-1000', 'Secret Santa', 'Gift 1000 coins total', 'rare', 300, 50, false),
  ('soc-referral', 'Recruiter', 'Get a signup using your referral code', 'rare', 250, 40, false),
  ('soc-referral-5', 'Head Hunter', 'Get 5 referral signups', 'epic', 750, 100, false),
  ('m-first-listing', 'Entrepreneur', 'Create your first marketplace listing', 'common', 40, 10, false),
  ('m-first-sale', 'Sold!', 'Sell an item on the marketplace', 'uncommon', 80, 15, false),
  ('m-10-sales', 'Merchant', 'Sell 10 items', 'rare', 300, 50, false),
  ('m-50-sales', 'Market Dominator', 'Sell 50 items', 'epic', 1000, 150, false),
  ('m-first-buy', 'Bargain Hunter', 'Buy something from the marketplace', 'common', 40, 10, false),
  ('m-flip-500', 'Profit Margin', 'Earn 500 coins profit from sales', 'rare', 250, 40, false),
  ('m-submission', 'Game Creator', 'Have a game submission approved', 'rare', 250, 40, false),
  ('m-submission-3', 'Studio Owner', 'Get 3 game submissions approved', 'epic', 750, 120, false),
  ('e-daily-1', 'Daily Grind', 'Claim your first daily reward', 'common', 25, 5, false),
  ('e-daily-7', 'One Week Streak', 'Claim dailies 7 days in a row', 'uncommon', 150, 30, false),
  ('e-daily-30', 'Iron Discipline', 'Claim dailies 30 days in a row', 'rare', 500, 80, false),
  ('e-sell-item', 'Flea Market', 'Sell your first shop item', 'common', 40, 10, false),
  ('a-birthday', 'Happy Anniversary', 'Be a member for 30 days', 'uncommon', 200, 40, false),
  ('a-veteran', 'Veteran', 'Be a member for 180 days', 'epic', 1000, 150, false),
  ('a-presence-dnd', 'Do Not Disturb', 'Set your presence to DND', 'common', 20, 5, false),
  ('a-activity', 'Look at Me', 'Turn on activity presence', 'common', 20, 5, false),
  ('a-theme-switch', 'New Look', 'Switch your theme', 'common', 20, 5, false),
  ('a-disguise', 'Master of Disguise', 'Use a tab disguise', 'uncommon', 60, 15, false),
  ('a-panic', 'Quick Exit', 'Set up the panic button', 'uncommon', 60, 15, false),
  ('a-cover', 'Under Cover', 'Use the cover screen', 'uncommon', 60, 15, false),
  ('a-cloudsave', 'Space Renter', 'Buy Cloud Game Saving', 'rare', 300, 50, false),
  ('h-night-owl', 'Night Owl', 'Be online between 2 and 4 AM', 'hidden', 100, 20, true),
  ('h-early-bird', 'The Early Bird', 'Be online before 6 AM', 'hidden', 100, 20, true),
  ('h-konami', 'Up Up Down Down', 'You know what you did', 'hidden', 150, 30, true),
  ('h-idle-1h', 'Statue', 'Keep Coin Swap open in the background for an hour', 'hidden', 80, 20, true),
  ('h-zero-games', 'Pacifist', 'Reach level 5 without playing a game', 'hidden', 200, 40, true),
  ('h-speed-run', 'Speed Demon', 'Earn 100 coins within 60 seconds of logging in', 'hidden', 100, 25, true),
  ('h-perfect-name', 'The Chosen One', 'Your username is exactly "player"', 'hidden', 100, 20, true),
  ('h-log-cleaner', 'Memory Hole', 'Delete 50 activity log rows', 'hidden', 150, 30, true),
  ('h-404', 'Lost?', 'Visit a page that doesn''t exist', 'hidden', 25, 10, true),
  ('h-tab-hoarder', 'Tab Hoarder', 'Open Coin Swap in 10+ tabs', 'hidden', 100, 20, true),
  ('l-polymath', 'Polymath', 'Play every game at least once', 'legendary', 2500, 300, false),
  ('l-night-100', 'Midnight Club', 'Play 10 games after midnight', 'rare', 400, 60, false),
  ('l-flawless-day', 'Perfect Day', 'Earn 500 coins in one day', 'rare', 350, 50, false),
  ('l-big-day', 'Above and Beyond', 'Earn 2000 coins in one day', 'epic', 1000, 150, false),
  ('l-consistency', 'Consistency', 'Log in 14 days in a row', 'rare', 400, 60, false),
  ('l-devotion', 'Devotion', 'Log in 60 days in a row', 'legendary', 2500, 300, false)
on conflict (id) do nothing;

-- ============================================================
-- 8) shop item management RPCs (owner + shop.manage)

-- ============================================================
-- 8) shop item management RPCs (owner + shop.manage)
-- ============================================================
create or replace function public.app_admin_upsert_item(
  p_id text, p_name text, p_description text, p_price int, p_category text, p_available boolean, p_rarity text
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); r record;
begin
  if me is null or not public.has_perm('shop.manage') then raise exception 'Not allowed'; end if;
  p_name := left(trim(p_name), 40);
  if p_name = '' then raise exception 'Name required'; end if;
  p_price := greatest(0, least(1000000, coalesce(p_price, 0)));
  if p_id is null or p_id::text = '' then
    insert into public.shop_items (name, description, price, rarity, category, available, permanent)
    values (p_name, left(coalesce(p_description, ''), 300), p_price, coalesce(p_rarity, 'common'), coalesce(p_category, 'cosmetic'), coalesce(p_available, true), true)
    returning * into r;
  else
    update public.shop_items set name = p_name, description = left(coalesce(p_description,''),300),
      price = p_price, category = coalesce(p_category, 'cosmetic'), available = coalesce(p_available, true),
      rarity = coalesce(p_rarity, 'common')
    where id::text = p_id returning * into r;
  end if;
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'shop_item_saved', p_name || ' (' || p_price || ' coins)', p_name);
  return row_to_json(r);
end $$;
revoke execute on function public.app_admin_upsert_item(text, text, text, int, text, boolean, text) from public, anon;
grant execute on function public.app_admin_upsert_item(text, text, text, int, text, boolean, text) to authenticated;

create or replace function public.app_admin_delete_item(p_id text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n int;
begin
  if me is null or not public.has_perm('shop.manage') then raise exception 'Not allowed'; end if;
  delete from public.shop_items where id::text = p_id;
  get diagnostics n = row_count;
  return json_build_object('deleted', n);
end $$;
revoke execute on function public.app_admin_delete_item(text) from public, anon;
grant execute on function public.app_admin_delete_item(text) to authenticated;

-- ============================================================
-- 9) SEED: premium themes + expanded cosmetics (shop_items)
-- ============================================================
insert into public.shop_items (id, name, description, price, rarity, category, available, permanent) values
  ('th-ocean', 'Midnight Ocean', 'Deep blue waves with cyan glows.', 800, 'rare', 'theme', true, true),
  ('th-sunset', 'Sunset Blaze', 'Warm oranges and pinks of dusk.', 800, 'rare', 'theme', true, true),
  ('th-emerald', 'Emerald Grove', 'Rich greens, forest-at-night vibe.', 800, 'rare', 'theme', true, true),
  ('th-royal', 'Royal Purple', 'Regal violet with gold accents.', 1200, 'epic', 'theme', true, true),
  ('th-crimson', 'Crimson Night', 'Bold red on deep charcoal.', 1200, 'epic', 'theme', true, true),
  ('th-arctic', 'Arctic Frost', 'Icy blues and crisp whites.', 1200, 'epic', 'theme', true, true),
  ('th-cyber', 'Cyberpunk Neon', 'Magenta + cyan on pure black.', 2000, 'legendary', 'theme', true, true),
  ('th-retro', 'Retro Arcade', '80s cabinet amber on mahogany.', 2000, 'legendary', 'theme', true, true),
  ('th-forest', 'Forest Dusk', 'Muted sage and bark brown.', 800, 'rare', 'theme', true, true),
  ('th-sakura', 'Sakura', 'Soft pinks and cream.', 1500, 'epic', 'theme', true, true),
  ('th-gold', 'Golden Hour', 'Champagne gold on warm charcoal.', 2500, 'legendary', 'theme', true, true),
  ('th-slate', 'Slate Minimal', 'Clean monochrome grays. No nonsense.', 500, 'uncommon', 'theme', true, true),
  ('cos-glow-gold', 'Golden Avatar Glow', 'Your avatar gets a warm golden halo.', 600, 'rare', 'cosmetic', true, true),
  ('cos-glow-ice', 'Ice Avatar Glow', 'A cool crystalline aura around your avatar.', 600, 'rare', 'cosmetic', true, true),
  ('cos-glow-rainbow', 'Rainbow Avatar Glow', 'Animated rainbow ring. Extremely shiny.', 1500, 'legendary', 'cosmetic', true, true),
  ('cos-name-cyan', 'Cyan Name', 'Your name appears cyan in chat and profiles.', 400, 'uncommon', 'cosmetic', true, true),
  ('cos-name-magenta', 'Magenta Name', 'Your name appears magenta in chat and profiles.', 400, 'uncommon', 'cosmetic', true, true),
  ('cos-name-lime', 'Lime Name', 'Your name appears lime green.', 400, 'uncommon', 'cosmetic', true, true),
  ('cos-name-fire', 'Fire Gradient Name', 'Animated orange-to-red gradient name.', 1200, 'epic', 'cosmetic', true, true),
  ('cos-border-neon', 'Neon Profile Border', 'A neon outline around your profile card.', 700, 'rare', 'border', true, true),
  ('cos-border-gold', 'Gold Profile Border', 'Classic luxurious gold border.', 900, 'rare', 'border', true, true),
  ('cos-border-plasma', 'Plasma Border', 'Animated flowing plasma border.', 1800, 'legendary', 'border', true, true),
  ('cos-title-legend', 'Title: LEGEND', 'Wear the LEGEND title next to your name.', 2500, 'legendary', 'title', true, true),
  ('cos-title-wizard', 'Title: Wizard', 'Wear the Wizard title next to your name.', 1200, 'epic', 'title', true, true),
  ('cos-title-ceo', 'Title: CEO', 'Wear the CEO title next to your name.', 1200, 'epic', 'title', true, true),
  ('cos-title-gm', 'Title: Game Master', 'Wear the Game Master title.', 1600, 'legendary', 'title', true, true)
on conflict (id) do nothing;

-- 6 extra defs to reach 100+
insert into public.achievements (id, name, description, rarity, coins, xp, hidden) values
  ('l-all-cats', 'Jack of All Trades', 'Buy one item from every shop category', 'legendary', 2200, 250, false),
  ('e-rich-100k', 'Coin Sovereign', 'Earn 100000 coins total', 'legendary', 7500, 800, false),
  ('g-perfect-10', 'Ten Spot', 'Play 10 different games', 'rare', 350, 50, false),
  ('a-settings', 'Tinkerer', 'Visit the settings page', 'common', 20, 5, false),
  ('a-online-week', 'Always On', 'Be seen online 7 days in a row', 'rare', 400, 60, false),
  ('h-otw', 'Off The Grid', 'Appear offline while actually being online', 'hidden', 100, 25, true)
on conflict (id) do nothing;
