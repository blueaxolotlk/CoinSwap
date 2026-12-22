-- ============================================================
-- Coin Swap — v3 systems
-- roles, referrals, signup lockdown, activity log, chat overhaul,
-- gifts, selling, owner disguise, login lookup (email-or-username)
-- ============================================================

-- ============================================================
-- 1) PROFILES: roles + identity + status
-- ============================================================
alter table public.profiles
  add column if not exists role text default 'member',
  add column if not exists display_name text default '',
  add column if not exists display_mode text default 'name',
  add column if not exists hide_admin_badge boolean default false,
  add column if not exists status text default 'active',
  add column if not exists disguise_as uuid;

-- bootstrap: exactly one owner (oldest admin), admins keep admin role
update public.profiles p
set role = 'owner'
where p.id = (select id from public.profiles where is_admin order by created_at asc limit 1)
  and not exists (select 1 from public.profiles where role = 'owner');

-- keep is_admin consistent with role (runs BEFORE the protect trigger)
create or replace function public.aa_sync_role()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.is_admin := (new.role in ('owner', 'admin'));
  return new;
end $$;
drop trigger if exists trg_aa_sync_role on public.profiles;
create trigger trg_aa_sync_role before insert or update on public.profiles
  for each row execute function public.aa_sync_role();

-- helper: caller role
create or replace function public.my_role()
returns text
language sql security definer set search_path = public stable as $$
  select role from public.profiles where user_id = auth.uid() limit 1
$$;

-- helper: caller account is fully active (not pending lockdown approval)
create or replace function public.me_active()
returns boolean
language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid() and status = 'active'
  )
$$;

-- ============================================================
-- 2) PROTECT COLUMNS — final version (definer-safe + new columns)
--    Runs LAST (z-names sort last among before-triggers).
-- ============================================================
drop trigger if exists trg_protect_profile_columns on public.profiles;
drop trigger if exists zz_protect_profile_columns on public.profiles;
drop trigger if exists protect_profile_columns_trigger on public.profiles;

create or replace function public.zz_protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  caller text := current_user;
  role_changed boolean := new.role is distinct from old.role;
begin
  if caller in ('postgres', 'supabase_admin', 'supabase_storage_admin') or caller like 'supabase_%' then
    return new; -- definer RPCs / server code may manage protected state
  end if;
  if new.coins    is distinct from old.coins
  or new.xp       is distinct from old.xp
  or new.level    is distinct from old.level
  or new.email    is distinct from old.email
  or new.user_id  is distinct from old.user_id
  or new.username is distinct from old.username
  or new.total_coins_earned     is distinct from old.total_coins_earned
  or new.total_playtime_minutes is distinct from old.total_playtime_minutes
  or new.total_games_played     is distinct from old.total_games_played
  or new.last_daily             is distinct from old.last_daily
  or new.daily_streak           is distinct from old.daily_streak
  or new.created_at             is distinct from old.created_at
  or new.disguise_as            is distinct from old.disguise_as
  or new.status                 is distinct from old.status
  or (new.is_admin is distinct from old.is_admin and not role_changed) then
    raise exception 'Protected columns can only be changed by the server';
  end if;
  return new;
end $$;
create trigger zz_protect_profile_columns before update on public.profiles
  for each row execute function public.zz_protect_profile_columns();

-- ============================================================
-- 3) SITE SETTINGS (lockdown etc.)
-- ============================================================
create table if not exists public.site_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
drop policy if exists "settings_read" on public.site_settings;
create policy "settings_read" on public.site_settings for select using (true);
insert into public.site_settings (key, value) values ('signup_lockdown', 'off')
  on conflict (key) do nothing;

-- ============================================================
-- 4) ACTIVITY LOG (admin-only, no client policies = fully shielded)
-- ============================================================
create table if not exists public.activity_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  name text,
  username text,
  email text,
  action text not null,
  description text not null default '',
  target text not null default '',
  link text not null default '',
  ip text not null default ''
);
alter table public.activity_log enable row level security;
-- deliberately NO policies: only security-definer code can touch it.

-- core logging function (definer-only use)
create or replace function public.app_log(
  p_action text, p_description text, p_target text default null, p_link text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record;
  ip text := coalesce(
    current_setting('request.headers', true)::json->>'x-forwarded-for',
    current_setting('request.headers', true)::json->>'x-real-ip', '');
begin
  if me is null then return; end if; -- anonymous events are not logged
  select * into p from public.profiles where id = me;
  insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
  values (me, coalesce(p.display_name, ''), p.username, p.email,
          left(p_action, 40), left(coalesce(p_description, ''), 500),
          left(coalesce(p_target, ''), 120), left(coalesce(p_link, ''), 200),
          left(coalesce(ip, ''), 60));
end $$;

-- client-facing logging (signed-in users log their own meaningful actions)
create or replace function public.app_client_log(p_action text, p_description text, p_target text, p_link text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.me_active() then return; end if;
  perform public.app_log(p_action, p_description, p_target, p_link);
end $$;
revoke execute on function public.app_client_log(text, text, text, text) from public, anon;
grant execute on function public.app_client_log(text, text, text, text) to authenticated;

-- admin reader with filtering + sorting + paging (admin only)
create or replace function public.app_admin_get_log(
  p_limit int default 300, p_offset int default 0,
  p_action text default null, p_query text default null,
  p_from text default null, p_to text default null,
  p_sort text default 'at', p_dir text default 'desc'
)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  sqltext text;
  ord text;
  rows json;
begin
  if me is null or coalesce(public.my_role(), '') not in ('owner', 'admin') then
    raise exception 'Admin only';
  end if;
  p_limit := least(1000, greatest(10, coalesce(p_limit, 300)));
  p_offset := greatest(0, coalesce(p_offset, 0));
  ord := case p_sort
    when 'at' then 'at' when 'action' then 'action' when 'name' then 'name'
    when 'username' then 'username' when 'email' then 'email' when 'ip' then 'ip'
    else 'at' end;
  p_dir := case when p_dir = 'asc' then 'asc' else 'desc' end;
  sqltext := 'select coalesce(json_agg(x), ''[]''::json) from (
    select * from public.activity_log where true';
  if p_action is not null and p_action <> '' and p_action <> 'all' then
    sqltext := sqltext || format(' and action = %L', p_action);
  end if;
  if p_query is not null and p_query <> '' then
    sqltext := sqltext || format(
      ' and (name ilike %1$L or username ilike %1$L or email ilike %1$L or ip ilike %1$L or description ilike %1$L or target ilike %1$L)',
      '%' || p_query || '%');
  end if;
  if p_from is not null and p_from <> '' then
    sqltext := sqltext || format(' and at >= %L::timestamptz', p_from);
  end if;
  if p_to is not null and p_to <> '' then
    sqltext := sqltext || format(' and at <= (%L::timestamptz + interval ''1 day'')', p_to);
  end if;
  sqltext := sqltext || format(' order by %I %s limit %s offset %s ) x', ord, p_dir, p_limit, p_offset);
  execute sqltext into rows;
  return coalesce(rows, '[]'::json);
end $$;
revoke execute on function public.app_admin_get_log(int, int, text, text, text, text, text, text) from public, anon;
grant execute on function public.app_admin_get_log(int, int, text, text, text, text, text, text) to authenticated;

-- ============================================================
-- 5) REFERRAL SYSTEM
-- ============================================================
create table if not exists public.referral_codes (
  code text primary key,
  owner uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'auto', -- 'auto' | 'custom'
  approved boolean not null default false, -- custom codes await owner approval
  uses integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
drop policy if exists "codes_read_own" on public.referral_codes;
create policy "codes_read_own" on public.referral_codes
  for select using (owner = public.my_profile_id());

-- every user gets a random 6-char code (letters+digits) automatically
create or replace function public.app_get_my_referral_code()
returns text
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  existing text;
  newcode text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select code into existing from public.referral_codes
    where owner = me and kind = 'auto' limit 1;
  if found then return existing; end if;
  loop
    newcode := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.referral_codes where code = newcode);
  end loop;
  insert into public.referral_codes (code, owner, kind, approved) values (newcode, me, 'auto', true);
  return newcode;
end $$;

-- custom codes need owner approval
create or replace function public.app_request_custom_code(p_code text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  p_code := upper(coalesce(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'), ''));
  if length(p_code) < 3 or length(p_code) > 15 then
    raise exception 'Custom code must be 3-15 letters/numbers';
  end if;
  if exists (select 1 from public.referral_codes where code = p_code) then
    raise exception 'That code is already taken';
  end if;
  if exists (select 1 from public.referral_codes where owner = me and kind = 'custom') then
    raise exception 'You already have a custom code pending or approved';
  end if;
  insert into public.referral_codes (code, owner, kind, approved) values (p_code, me, 'custom', false);
  perform public.app_log('referral_custom_request', 'Requested custom referral code "' || p_code || '"', p_code, 'admin:referrals');
  return json_build_object('ok', true, 'code', p_code);
end $$;

-- admin lists + approves/rejects custom codes
create or replace function public.app_admin_list_codes()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select c.*, p.username as owner_username from public.referral_codes c
    left join public.profiles p on p.id = c.owner
    order by c.created_at desc limit 300
  ) x
$$;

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
  update public.referral_codes set approved = p_ok where code = c.code;
  perform public.app_log('referral_' || case when p_ok then 'approved' else 'rejected' end,
    (case when p_ok then 'Approved' else 'Rejected' end) || ' custom referral code "' || c.code || '" (owner: ' || c.owner::text || ')',
    c.code, 'admin:referrals');
  return json_build_object('ok', true);
end $$;

revoke execute on function public.app_get_my_referral_code() from public, anon;
revoke execute on function public.app_request_custom_code(text) from public, anon;
revoke execute on function public.app_admin_list_codes() from public, anon;
revoke execute on function public.app_admin_set_code_approval(text, boolean) from public, anon;
grant execute on function public.app_get_my_referral_code() to authenticated;
grant execute on function public.app_request_custom_code(text) to authenticated;
grant execute on function public.app_admin_list_codes() to authenticated;
grant execute on function public.app_admin_set_code_approval(text, boolean) to authenticated;

-- ============================================================
-- 6) LOGIN LOOKUP (email OR username) with IP rate limit
-- ============================================================
create table if not exists public.login_attempts (
  ip text not null,
  at timestamptz not null default now()
);
create index if not exists login_attempts_ip_idx on public.login_attempts (ip, at);
alter table public.login_attempts enable row level security;
-- no policies: definer-only

create or replace function public.app_login_lookup(p_username text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  ip text := coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', '');
  recent int;
  u record;
begin
  -- flood guard: 20 lookups / minute / ip
  select count(*) into recent from public.login_attempts
    where ip = left(ip, 60) and at > now() - interval '60 seconds';
  if recent >= 20 then raise exception 'Too many attempts — wait a minute'; end if;
  insert into public.login_attempts (ip) values (left(ip, 60));
  delete from public.login_attempts where at < now() - interval '1 day';
  select email into u from public.profiles
    where lower(username) = lower(coalesce(p_username, '')) and status = 'active' limit 1;
  if not found then raise exception 'No account found with that username'; end if;
  return u.email;
end $$;
revoke execute on function public.app_login_lookup(text) from public, anon;
grant execute on function public.app_login_lookup(text) to authenticated, anon;

-- ============================================================
-- 7) GIFTS + SELLING (economy interconnect)
-- ============================================================
create or replace function public.app_gift_coins(p_target text, p_amount int, p_message text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  sender record; recv record; amt int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  amt := greatest(1, least(10000, coalesce(p_amount, 0)));
  select * into sender from public.profiles where id = me;
  select * into recv from public.profiles where lower(username) = lower(coalesce(p_target, ''));
  if not found then raise exception 'No player with that username'; end if;
  if recv.id = me then raise exception 'You cannot gift yourself'; end if;
  if sender.coins < amt then raise exception 'Not enough coins'; end if;
  update public.profiles set coins = coins - amt where id = me;
  update public.profiles set coins = coins + amt, total_coins_earned = total_coins_earned + amt where id = recv.id;
  insert into public.transactions (user_id, amount, type, description) values
    (me, -amt, 'gift_sent', 'Gifted ' || amt || ' coins to ' || recv.username),
    (recv.id, amt, 'gift_received', 'Gift from ' || sender.username || ': ' || coalesce(p_message, 'no message'));
  perform public.app_notify(recv.id, 'gift', sender.username || ' gifted you ' || amt || ' coins!');
  perform public.app_log('gift_sent', 'Gifted ' || amt || ' coins to ' || recv.username || ' — message: "' || coalesce(p_message, '') || '"',
    recv.username, 'profile:' || recv.username);
  perform public.app_notify(me, 'info', 'You gifted ' || amt || ' coins to ' || recv.username);
  return json_build_object('ok', true, 'coins', sender.coins - amt);
end $$;

create or replace function public.app_sell_item(p_inventory_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  inv record; item record; refund int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  select * into inv from public.inventory where id = p_inventory_id and user_id = me and item_id is not null;
  if not found then raise exception 'Item not in your inventory'; end if;
  select * into item from public.shop_items where id = inv.item_id;
  if not found then raise exception 'Original item no longer exists'; end if;
  refund := greatest(1, floor(item.price * 0.7)); -- 70% buy-back
  delete from public.inventory where id = inv.id;
  update public.profiles set coins = coins + refund where id = me;
  insert into public.transactions (user_id, amount, type, description)
    values (me, refund, 'sell', 'Sold ' || item.name || ' back to shop');
  perform public.app_log('item_sold', 'Sold "' || item.name || '" back to the shop for ' || refund || ' coins (bought at ' || item.price || ')',
    item.name, 'inventory');
  return json_build_object('ok', true, 'refund', refund, 'item', item.name);
end $$;

revoke execute on function public.app_gift_coins(text, int, text) from public, anon;
revoke execute on function public.app_sell_item(uuid) from public, anon;
grant execute on function public.app_gift_coins(text, int, text) to authenticated;
grant execute on function public.app_sell_item(uuid) to authenticated;

-- active-status gate on the core economy RPCs (pending accounts cannot function)
create or replace function public.app_award(p_coins int, p_xp int, p_type text, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record;
  nc int; nx int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  p_coins := greatest(-500, least(500, coalesce(p_coins, 0)));
  p_xp    := greatest(0,    least(25,  coalesce(p_xp, 0)));
  select * into p from public.profiles where id = me;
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
-- 8) SIGNUP LOCKDOWN
-- ============================================================
create or replace function public.app_admin_set_lockdown(p_on boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  deleted int := 0;
  pend record;
begin
  if me is null or coalesce(public.my_role(), '') not in ('owner', 'admin') then
    raise exception 'Admin only';
  end if;
  insert into public.site_settings (key, value) values ('signup_lockdown', case when p_on then 'on' else 'off' end)
    on conflict (key) do update set value = excluded.value, updated_at = now();
  if not p_on then
    -- lockdown OFF: pending accounts that were NEVER approved are deleted
    for pend in select user_id, username, email from public.profiles where status = 'pending' loop
      delete from public.profiles where user_id = pend.user_id and status = 'pending';
      begin
        delete from auth.users where id = pend.user_id;
      exception when others then null; -- profile gone is enough if auth row missing
      end;
      deleted := deleted + 1;
    end loop;
  end if;
  perform public.app_log('lockdown_' || case when p_on then 'enabled' else 'disabled' end,
    case when p_on
      then 'Enabled signup lockdown — new accounts now require manual approval'
      else 'Disabled signup lockdown — deleted ' || deleted || ' pending (never approved) account(s)' end,
    null, 'admin:lockdown');
  return json_build_object('ok', true, 'lockdown', p_on, 'deleted_pending', deleted);
end $$;
revoke execute on function public.app_admin_set_lockdown(boolean) from public, anon;
grant execute on function public.app_admin_set_lockdown(boolean) to authenticated;

-- ============================================================
-- 9) ADMIN: user list / roles / delete
-- ============================================================
create or replace function public.app_admin_users()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select p.id, p.user_id, p.username, p.display_name, p.email, p.coins, p.xp, p.level,
           p.role, p.status, p.created_at
    from public.profiles p order by p.created_at asc limit 500
  ) x
$$;

create or replace function public.app_admin_set_role(p_username text, p_role text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  t record;
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then
    raise exception 'Owner only';
  end if;
  if p_role not in ('member', 'admin') then raise exception 'Invalid role'; end if;
  select * into t from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if not found then raise exception 'No player with that username'; end if;
  if t.role = 'owner' then raise exception 'The owner role cannot be changed'; end if;
  update public.profiles set role = p_role where id = t.id;
  perform public.app_notify(t.id, 'moderation', 'Your role is now: ' || p_role);
  perform public.app_log('role_changed', 'Set role of "' || t.username || '" to ' || p_role, t.username, 'admin:users');
  return json_build_object('ok', true);
end $$;

create or replace function public.app_admin_delete_user(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  t record;
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then
    raise exception 'Owner only';
  end if;
  select * into t from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if not found then raise exception 'No player with that username'; end if;
  if t.role = 'owner' then raise exception 'The owner account cannot be deleted'; end if;
  perform public.app_log('account_deleted', 'Deleted account "' || t.username || '" (' || coalesce(t.email, 'no email') || ')', t.username, 'admin:users');
  delete from public.profiles where id = t.id;
  begin
    delete from auth.users where id = t.user_id;
  exception when others then null;
  end;
  return json_build_object('ok', true);
end $$;

revoke execute on function public.app_admin_users() from public, anon;
revoke execute on function public.app_admin_set_role(text, text) from public, anon;
revoke execute on function public.app_admin_delete_user(text) from public, anon;
grant execute on function public.app_admin_users() to authenticated;
grant execute on function public.app_admin_set_role(text, text) to authenticated;
grant execute on function public.app_admin_delete_user(text) to authenticated;

-- ============================================================
-- 10) OWNER: disguise + fictional members
-- ============================================================
create table if not exists public.fictional_members (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  display_name text default '',
  coins int default 0,
  xp int default 0,
  level int default 1,
  friends jsonb not null default '[]'::jsonb, -- usernames chosen as "real" friends
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.fictional_members enable row level security;
-- no policies: owner reads/writes through definer RPCs only

create or replace function public.app_owner_disguise(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  t record;
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then
    raise exception 'Owner only';
  end if;
  if coalesce(p_username, '') = '' then
    update public.profiles set disguise_as = null where id = me;
    perform public.app_log('disguise_off', 'Owner turned off disguise', null, 'admin:owner');
    return json_build_object('ok', true, 'disguised', false);
  end if;
  select * into t from public.profiles where lower(username) = lower(p_username);
  if not found then raise exception 'No player with that username'; end if;
  if t.id = me then raise exception 'You cannot disguise as yourself'; end if;
  update public.profiles set disguise_as = t.id where id = me;
  perform public.app_log('disguise_on', 'Owner disguised as user "' || t.username || '"', t.username, 'admin:owner');
  return json_build_object('ok', true, 'disguised', true, 'as', t.username);
end $$;

create or replace function public.app_owner_create_fictional(p_coins int, p_level int, p_friends jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  uname text; tries int := 0;
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then
    raise exception 'Owner only';
  end if;
  loop
    uname := 'Guest' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
    tries := tries + 1;
    exit when not exists (select 1 from public.fictional_members where username = uname) or tries > 20;
  end loop;
  insert into public.fictional_members (username, coins, xp, level, friends, created_by)
  values (uname,
    greatest(0, least(1000000, coalesce(p_coins, 0))),
    0,
    greatest(1, least(999, coalesce(p_level, 1))),
    coalesce(p_friends, '[]'::jsonb), me);
  perform public.app_log('fictional_created', 'Owner created fictional member "' || uname || '" with ' ||
    greatest(0, least(1000000, coalesce(p_coins, 0))) || ' coins, level ' || greatest(1, least(999, coalesce(p_level, 1))) ||
    ', hidden-from-friends list: ' || coalesce(p_friends::text, '[]'), uname, 'admin:owner');
  return json_build_object('ok', true, 'username', uname);
end $$;

create or replace function public.app_owner_list_fictional()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select * from public.fictional_members order by created_at desc limit 100
  ) x
$$;

create or replace function public.app_owner_delete_fictional(p_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then
    raise exception 'Owner only';
  end if;
  delete from public.fictional_members where id = p_id;
  perform public.app_log('fictional_deleted', 'Owner deleted fictional member ' || coalesce(p_id::text, ''), null, 'admin:owner');
  return json_build_object('ok', true);
end $$;

revoke execute on function public.app_owner_disguise(text) from public, anon, authenticated;
revoke execute on function public.app_owner_create_fictional(int, int, jsonb) from public, anon, authenticated;
revoke execute on function public.app_owner_list_fictional() from public, anon, authenticated;
revoke execute on function public.app_owner_delete_fictional(uuid) from public, anon, authenticated;
grant execute on function public.app_owner_disguise(text) to authenticated;
grant execute on function public.app_owner_create_fictional(int, int, jsonb) to authenticated;
grant execute on function public.app_owner_list_fictional() to authenticated;
grant execute on function public.app_owner_delete_fictional(uuid) to authenticated;

-- ============================================================
-- 11) CHAT OVERHAUL: groups (max 10) + DMs, replies, edits, deletes
-- ============================================================
create table if not exists public.chat_spaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dm', 'group')),
  title text default '',
  pair_key text unique,
  created_by uuid,
  created_at timestamptz not null default now()
);
create table if not exists public.chat_members (
  space_id uuid not null references public.chat_spaces(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
create table if not exists public.chat_msgs (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.chat_spaces(id) on delete cascade,
  sender uuid not null references public.profiles(id) on delete cascade,
  body text not null default '',
  reply_to uuid,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted boolean not null default false
);
create index if not exists chat_msgs_space_idx on public.chat_msgs (space_id, created_at);

alter table public.chat_spaces enable row level security;
alter table public.chat_members enable row level security;
alter table public.chat_msgs enable row level security;

drop policy if exists "spaces_read" on public.chat_spaces;
create policy "spaces_read" on public.chat_spaces for select using (
  exists (select 1 from public.chat_members m where m.space_id = id and m.user_id = public.my_profile_id())
);
drop policy if exists "members_read" on public.chat_members;
create policy "members_read" on public.chat_members for select using (
  exists (select 1 from public.chat_members m2 where m2.space_id = space_id and m2.user_id = public.my_profile_id())
);
drop policy if exists "msgs_read" on public.chat_msgs;
create policy "msgs_read" on public.chat_msgs for select using (
  exists (select 1 from public.chat_members m where m.space_id = space_id and m.user_id = public.my_profile_id())
);
drop policy if exists "msgs_insert" on public.chat_msgs;
create policy "msgs_insert" on public.chat_msgs for insert with check (
  sender = public.my_profile_id()
  and public.me_active()
  and exists (select 1 from public.chat_members m where m.space_id = space_id and m.user_id = public.my_profile_id())
);
drop policy if exists "msgs_update" on public.chat_msgs;
create policy "msgs_update" on public.chat_msgs for update using (
  sender = public.my_profile_id()
  and exists (select 1 from public.chat_members m where m.space_id = space_id and m.user_id = public.my_profile_id())
) with check (sender = public.my_profile_id());

-- membership guard: DMs are exactly 2 people, groups max 10
create or replace function public.chat_member_guard()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  kind text; cnt int;
begin
  select s.kind into kind from public.chat_spaces s where s.id = new.space_id;
  if kind = 'group' then
    select count(*) into cnt from public.chat_members where space_id = new.space_id;
    if cnt >= 10 then raise exception 'Groups are limited to 10 people'; end if;
  elsif kind = 'dm' then
    select count(*) into cnt from public.chat_members where space_id = new.space_id;
    if cnt >= 2 then raise exception 'A DM has exactly 2 people'; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_chat_member_guard on public.chat_members;
create trigger trg_chat_member_guard before insert on public.chat_members
  for each row execute function public.chat_member_guard();

-- chat RPCs
create or replace function public.app_chat_create_dm(p_target_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  t record; existing uuid; sid uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  select * into t from public.profiles where lower(username) = lower(coalesce(p_target_username, ''));
  if not found then raise exception 'No player with that username'; end if;
  if t.id = me then raise exception 'You cannot DM yourself'; end if;
  select s.id into existing from public.chat_spaces s
  where s.kind = 'dm' and s.pair_key = least(me::text, t.id::text) || '|' || greatest(me::text, t.id::text);
  if found then return json_build_object('ok', true, 'space_id', existing, 'existing', true); end if;
  insert into public.chat_spaces (kind, title, pair_key, created_by)
  values ('dm', '', least(me::text, t.id::text) || '|' || greatest(me::text, t.id::text), me)
  returning id into sid;
  insert into public.chat_members (space_id, user_id) values (sid, me), (sid, t.id);
  return json_build_object('ok', true, 'space_id', sid, 'existing', false);
end $$;

create or replace function public.app_chat_create_group(p_title text, p_members jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  sid uuid; n int := 0; m text;
  t record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  if jsonb_array_length(coalesce(p_members, '[]'::jsonb)) > 9 then
    raise exception 'Groups are limited to 10 people (you + 9)';
  end if;
  insert into public.chat_spaces (kind, title, created_by)
  values ('group', left(coalesce(p_title, 'New group'), 40), me)
  returning id into sid;
  insert into public.chat_members (space_id, user_id) values (sid, me);
  for m in select jsonb_array_elements_text(coalesce(p_members, '[]'::jsonb)) loop
    select * into t from public.profiles where lower(username) = lower(m);
    if found and t.id <> me then
      insert into public.chat_members (space_id, user_id) values (sid, t.id) on conflict do nothing;
      n := n + 1;
    end if;
  end loop;
  perform public.app_log('group_created', 'Created group chat "' || left(coalesce(p_title, 'New group'), 40) || '" with ' || n || ' member(s)', coalesce(p_title, ''), 'chat:' || sid);
  return json_build_object('ok', true, 'space_id', sid, 'members', n + 1);
end $$;

create or replace function public.app_chat_my_spaces()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select s.id, s.kind, s.title, s.pair_key, s.created_at,
      (select json_agg(json_build_object('username', p.username, 'display_name', p.display_name,
                                         'role', p.role, 'hide_admin_badge', p.hide_admin_badge))
       from public.chat_members cm join public.profiles p on p.id = cm.user_id
       where cm.space_id = s.id) as members,
      (select body from public.chat_msgs m2 where m2.space_id = s.id order by created_at desc limit 1) as last_body,
      (select created_at from public.chat_msgs m3 where m3.space_id = s.id order by created_at desc limit 1) as last_at
    from public.chat_spaces s
    where exists (select 1 from public.chat_members cm2 where cm2.space_id = s.id and cm2.user_id = public.my_profile_id())
    order by coalesce((select max(created_at) from public.chat_msgs m4 where m4.space_id = s.id), s.created_at) desc
  ) x
$$;

revoke execute on function public.app_chat_create_dm(text) from public, anon;
revoke execute on function public.app_chat_create_group(text, jsonb) from public, anon;
revoke execute on function public.app_chat_my_spaces() from public, anon;
grant execute on function public.app_chat_create_dm(text) to authenticated;
grant execute on function public.app_chat_create_group(text, jsonb) to authenticated;
grant execute on function public.app_chat_my_spaces() to authenticated;

-- ============================================================
-- 12) CHAT LOGGING (everything EXCEPT sending in global chat)
-- ============================================================
-- group/DM sends, replies, edits, deletes are logged automatically
create or replace function public.log_chat_msg()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s record; r record; kind text; place text; verb text; ip text;
begin
  select * into s from public.chat_spaces where id = new.space_id;
  kind := coalesce(s.kind, 'group');
  if kind = 'dm' then
    select username into place from public.profiles
      where id = (select user_id from public.chat_members where space_id = s.id and user_id <> new.sender limit 1);
    place := 'DM with ' || coalesce(place, 'unknown');
  else
    place := 'group "' || coalesce(s.title, 'Unnamed') || '"';
  end if;
  ip := coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', '');
  if new.reply_to is not null then
    select username into r from public.profiles where id = (select sender from public.chat_msgs where id = new.reply_to);
    verb := 'Replied to ' || coalesce(r, 'a message') || ' in ' || place;
  else
    verb := 'Sent a message in ' || place;
  end if;
  insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
  select new.sender, p.display_name, p.username, p.email,
    case kind when 'dm' then 'dm_message' else 'group_message' end,
    left(verb || ' saying "' || new.body || '"', 500),
    left(place, 120), 'chat:' || s.id::text, left(ip, 60)
  from public.profiles p where p.id = new.sender;
  return new;
end $$;
drop trigger if exists trg_log_chat_insert on public.chat_msgs;
create trigger trg_log_chat_insert after insert on public.chat_msgs
  for each row execute function public.log_chat_msg();

create or replace function public.log_chat_msg_edit()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s record; place text; ip text;
begin
  select * into s from public.chat_spaces where id = new.space_id;
  place := case when s.kind = 'dm' then 'a DM' else 'group "' || coalesce(s.title, 'Unnamed') || '"' end;
  ip := coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', '');
  if new.deleted and not old.deleted then
    insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
    select new.sender, p.display_name, p.username, p.email, 'message_deleted',
      left('Deleted a message in ' || place || ' (originally: "' || old.body || '")', 500),
      left(place, 120), 'chat:' || s.id::text, left(ip, 60)
    from public.profiles p where p.id = new.sender;
  elsif new.edited_at is distinct from old.edited_at and not new.deleted then
    insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
    select new.sender, p.display_name, p.username, p.email, 'message_edited',
      left('Edited a message in ' || place || ': "' || old.body || '" -> "' || new.body || '"', 500),
      left(place, 120), 'chat:' || s.id::text, left(ip, 60)
    from public.profiles p where p.id = new.sender;
  end if;
  return new;
end $$;
drop trigger if exists trg_log_chat_update on public.chat_msgs;
create trigger trg_log_chat_update after update on public.chat_msgs
  for each row execute function public.log_chat_msg_edit();

-- global chat: sending is NOT logged; editing and deleting ARE
create or replace function public.log_global_msg_edit()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  ip text := coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', '');
begin
  if new.deleted and not old.deleted then
    insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
    select new.user_id, p.display_name, p.username, p.email, 'message_deleted',
      left('Deleted a global chat message (originally: "' || old.text || '")', 500),
      'global chat', 'chat:global', left(ip, 60)
    from public.profiles p where p.id = new.user_id;
  elsif new.edited_at is distinct from old.edited_at and not new.deleted then
    insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
    select new.user_id, p.display_name, p.username, p.email, 'message_edited',
      left('Edited a global chat message: "' || old.text || '" -> "' || new.text || '"', 500),
      'global chat', 'chat:global', left(ip, 60)
    from public.profiles p where p.id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_log_global_edit on public.messages;
create trigger trg_log_global_edit after update on public.messages
  for each row execute function public.log_global_msg_edit();

-- global messages need edit/delete support
alter table public.messages
  add column if not exists edited_at timestamptz,
  add column if not exists deleted boolean not null default false;
drop policy if exists "chat_update" on public.messages;
create policy "chat_update" on public.messages for update
  using (user_id = public.my_profile_id()) with check (user_id = public.my_profile_id());

-- active gate on global chat + listings
drop policy if exists "chat_insert" on public.messages;
create policy "chat_insert" on public.messages for insert with check (
  user_id = public.my_profile_id() and public.me_active()
);
drop policy if exists "listings_insert" on public.listings;
create policy "listings_insert" on public.listings for insert with check (
  seller = public.my_profile_id() and public.me_active()
);

-- ============================================================
-- 13) REGISTRATION: lockdown-aware, roles, referrals, logged
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text; final_name text; n integer := 0;
  first_user boolean := false;
  lockdown boolean := false;
  refcode text; ref record;
  ip text := public.request_ip();
begin
  first_user := not exists (select 1 from public.profiles);
  select coalesce(value, 'off') into lockdown from public.site_settings where key = 'signup_lockdown';
  base := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'player');
  base := left(regexp_replace(base, '[^a-zA-Z0-9_\-]', '', 'g'), 20);
  if base = '' then base := 'player'; end if;
  final_name := base;
  while exists (select 1 from public.profiles where username = final_name) loop
    n := n + 1;
    final_name := base || '_' || n::text;
  end loop;
  insert into public.profiles (user_id, username, email, is_admin, role,
      display_name, display_mode, status)
  values (new.id, final_name, new.email, first_user, case when first_user then 'owner' else 'member' end,
      left(coalesce(new.raw_user_meta_data->>'name', ''), 24), 'name',
      case when lockdown then 'pending' else 'active' end);

  -- referral processing (optional at signup; custom codes must be approved)
  refcode := coalesce(new.raw_user_meta_data->>'referral', '');
  if refcode <> '' then
    select * into ref from public.referral_codes
      where code = upper(refcode) and (kind = 'auto' or approved) limit 1;
    if found then
      update public.referral_codes set uses = uses + 1 where code = ref.code;
      update public.profiles set coins = coins + 250, total_coins_earned = total_coins_earned + 250
        where id = ref.owner;
      insert into public.transactions (user_id, amount, type, description)
        values (ref.owner, 250, 'referral', 'Referral bonus: new member ' || final_name);
      perform public.app_notify(ref.owner, 'referral', 'New member ' || final_name || ' joined with your referral code! +250 coins');
      insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
      select ref.owner, p.display_name, p.username, p.email,
        'referral_used',
        'Account "' || final_name || '" registered using referral code "' || ref.code || '" — referrer earned 250 coins',
        final_name, 'profile:' || final_name, ip
      from public.profiles p where p.id = ref.owner;
    end if;
  end if;

  -- account creation is always logged
  insert into public.activity_log (actor, name, username, email, action, description, target, link, ip)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''), final_name, new.email,
    'account_created',
    case when lockdown
      then 'Account created during signup lockdown — waiting for approval'
      else 'Account created' end || ' (referral code: ' || coalesce(nullif(refcode, ''), 'none') || ')',
    final_name, 'profile:' || final_name, left(ip, 60));
  return new;
end $$;

-- ============================================================
-- 14) DISPLAY / BADGE SETTINGS (logged)
-- ============================================================
create or replace function public.app_set_display(p_mode text, p_display_name text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = me;
  if coalesce(p_mode, p.display_mode) not in ('name', 'username') then raise exception 'Invalid display mode'; end if;
  if p_display_name is not null then
    p_display_name := left(trim(p_display_name), 24);
    update public.profiles set display_name = p_display_name where id = me;
  end if;
  update public.profiles set display_mode = p_mode where id = me;
  perform public.app_log('settings_changed', 'Changed identity display setting to show ' ||
    (case when p_mode = 'name' then 'display name' else 'username' end) ||
    coalesce(' (display name: "' || p_display_name || '")', ''), null, 'profile');
  return json_build_object('ok', true, 'mode', p_mode);
end $$;

create or replace function public.app_set_hide_badge(p_hide boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
begin
  if me is null or coalesce(public.my_role(), '') not in ('owner', 'admin') then
    raise exception 'Admin only';
  end if;
  update public.profiles set hide_admin_badge = coalesce(p_hide, false) where id = me;
  perform public.app_log('settings_changed', 'Admin badge display turned ' || case when coalesce(p_hide, false) then 'OFF (hidden)' else 'ON (visible)' end, null, 'profile');
  return json_build_object('ok', true);
end $$;

revoke execute on function public.app_set_display(text, text) from public, anon;
revoke execute on function public.app_set_hide_badge(boolean) from public, anon;
grant execute on function public.app_set_display(text, text) to authenticated;
grant execute on function public.app_set_hide_badge(boolean) to authenticated;

-- ============================================================
-- 15) PROFILE POPUP DATA (view any user's public info)
-- ============================================================
create or replace function public.app_profile_card(p_username text)
returns json
language sql security definer set search_path = public as $$
  select to_json(x) from (
    select p.username, p.display_name, p.display_mode, p.role, p.hide_admin_badge,
           p.coins, p.xp, p.level, p.created_at,
           (select count(*) from public.follows f where f.target = p.id) as followers,
           (select count(*) from public.follows f2 where f2.follower = p.id) as following
    from public.profiles p
    where lower(p.username) = lower(coalesce(p_username, '')) limit 1
  ) x
$$;
revoke execute on function public.app_profile_card(text) from public, anon;
grant execute on function public.app_profile_card(text) to authenticated;

-- ============================================================
-- 4b) ACTIVITY LOG DELETION (admin only)
-- ============================================================
-- delete specific rows by id (admin only)
create or replace function public.app_admin_delete_log(p_ids bigint[])
returns integer
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  n integer;
begin
  if me is null or coalesce(public.my_role(), '') not in ('owner', 'admin') then
    raise exception 'Admin only';
  end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    raise exception 'No rows selected';
  end if;
  delete from public.activity_log where id = any(p_ids);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.app_admin_delete_log(bigint[]) from public, anon;
grant execute on function public.app_admin_delete_log(bigint[]) to authenticated;

-- clear the whole log, or only rows matching the current filter (admin only)
create or replace function public.app_admin_clear_log(
  p_action text default null, p_query text default null,
  p_from text default null, p_to text default null
)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  sqltext text;
  n integer;
begin
  if me is null or coalesce(public.my_role(), '') not in ('owner', 'admin') then
    raise exception 'Admin only';
  end if;
  sqltext := 'delete from public.activity_log where true';
  if p_action is not null and p_action <> '' and p_action <> 'all' then
    sqltext := sqltext || format(' and action = %L', p_action);
  end if;
  if p_query is not null and p_query <> '' then
    sqltext := sqltext || format(
      ' and (name ilike %1$L or username ilike %1$L or email ilike %1$L or ip ilike %1$L or description ilike %1$L or target ilike %1$L)',
      '%' || p_query || '%');
  end if;
  if p_from is not null and p_from <> '' then
    sqltext := sqltext || format(' and at >= %L::timestamptz', p_from);
  end if;
  if p_to is not null and p_to <> '' then
    sqltext := sqltext || format(' and at <= (%L::timestamptz + interval ''1 day'')', p_to);
  end if;
  execute sqltext;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.app_admin_clear_log(text, text, text, text) from public, anon;
grant execute on function public.app_admin_clear_log(text, text, text, text) to authenticated;
