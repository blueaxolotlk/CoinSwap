-- ============================================================
-- Coin Swap v5.7 — IP tracking, auth history, security question,
-- danger zone (reset/delete/revoke), marketplace stock+delete,
-- heartbeat returns server playtime (Supabase source of truth).
-- Apply to BOTH prod and staging.
-- ============================================================

-- ---------- 1) associated IPs (per user, with playtime) ----------
create table if not exists public.user_ips (
  user_id uuid not null references public.profiles(id) on delete cascade,
  ip text not null,
  first_seen timestamptz default now(),
  last_seen timestamptz default now(),
  seconds int not null default 0,
  primary key (user_id, ip)
);
alter table public.user_ips enable row level security;

-- ---------- 2) auth history (logins by time + IP) ----------
create table if not exists public.auth_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'login',          -- login | signup | logout
  ip text default '',
  created_at timestamptz default now()
);
alter table public.auth_events enable row level security;

-- ---------- 3) security question + session epoch ----------
alter table public.profiles add column if not exists security_question text default '';
alter table public.profiles add column if not exists security_answer text default '';
alter table public.profiles add column if not exists session_epoch int not null default 0;

-- ---------- 4) marketplace stock ----------
alter table public.listings add column if not exists stock integer; -- null = unlimited

create or replace function public.app_heartbeat(
  p_seen text default 'online', p_activity text default null, p_minutes int default 0, p_ip text default ''
) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id(); p record;
  addm int; today date := public.est_day(); paidm int;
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
  update public.profiles set
    last_seen = now(),
    total_playtime_minutes = p.total_playtime_minutes + addm,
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

-- ---------- 5) admin: associated IPs for a user ----------
create or replace function public.app_admin_user_ips(p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if coalesce(public.my_role(), '') not in ('owner', 'admin') then raise exception 'Admins only'; end if;
  return coalesce((select json_agg(row_to_json(t)) from (
    select ui.ip, ui.seconds, ui.first_seen, ui.last_seen,
      (select count(distinct user_id) from public.user_ips u2 where u2.ip = ui.ip) as users_on_ip
    from public.user_ips ui
    where ui.user_id = p_user
    order by ui.last_seen desc limit 50
  ) t), '[]'::json);
end;
$$;

-- ---------- 6) auth history: log + list ----------
create or replace function public.app_log_auth(p_kind text default 'login', p_ip text default '')
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  insert into public.auth_events (user_id, kind, ip) values (me, left(coalesce(p_kind, 'login'), 20), left(coalesce(p_ip, ''), 45));
  return json_build_object('ok', true);
end $$;

create or replace function public.app_my_auth_events()
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select kind, ip, created_at from public.auth_events
    where user_id = public.my_profile_id()
    order by created_at desc limit 100
  ) t;
$$;

-- ---------- 7) security question ----------
create or replace function public.app_set_security_question(p_question text, p_answer text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if coalesce(trim(p_question), '') = '' or coalesce(trim(p_answer), '') = '' then
    raise exception 'Question and answer are required';
  end if;
  update public.profiles set security_question = left(trim(p_question), 120),
    security_answer = left(trim(p_answer), 120)
  where id = me;
  return json_build_object('ok', true);
end $$;

-- ---------- 8) danger zone ----------
-- revoke all sessions: bump the epoch; every device notices on its next
-- heartbeat and signs out locally
create or replace function public.app_revoke_sessions()
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); ep int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  update public.profiles set session_epoch = session_epoch + 1 where id = me
    returning session_epoch into ep;
  return json_build_object('ok', true, 'epoch', ep);
end $$;

-- reset account: wipe progress but keep role, username, display name
create or replace function public.app_reset_account()
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  update public.profiles set
    coins = 0, xp = 0, level = 1,
    daily_streak = 0, last_daily = null,
    total_playtime_minutes = 0, total_coins_earned = 0,
    referral_paid_minutes = 0, referred_by = null, referred_at = null,
    bio = ''
  where id = me;
  delete from public.inventory where user_id = me;
  delete from public.transactions where user_id = me;
  delete from public.game_saves where user_id = me;
  delete from public.playtime_days where user_id = me;
  delete from public.notifications where user_id = me;
  delete from public.user_ips where user_id = me;
  return json_build_object('ok', true);
end $$;

-- ---------- 9) marketplace: stock + delete (seller or admin) ----------
create or replace function public.app_set_listing_stock(p_listing_id uuid, p_stock int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); l record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into l from public.listings where id = p_listing_id;
  if not found then raise exception 'Listing not found'; end if;
  if l.seller <> me and coalesce((select role from public.profiles where id = me), '') not in ('owner', 'admin') then
    raise exception 'Not your listing';
  end if;
  update public.listings set
    stock = case when coalesce(p_stock, 0) < 1 then null else greatest(1, least(100000, p_stock)) end,
    status = case when l.status = 'sold' and coalesce(p_stock, 0) >= 1 then 'open' else l.status end
  where id = p_listing_id;
  return json_build_object('ok', true);
end $$;

create or replace function public.app_delete_listing(p_listing_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); l record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into l from public.listings where id = p_listing_id;
  if not found then raise exception 'Listing not found'; end if;
  if l.seller <> me and coalesce((select role from public.profiles where id = me), '') not in ('owner', 'admin') then
    raise exception 'Not your listing';
  end if;
  delete from public.listings where id = p_listing_id;
  return json_build_object('ok', true);
end $$;

-- stock-aware buy: decrement stock; mark sold when it runs out
create or replace function public.app_buy_listing(p_listing_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  l record; buyer record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into l from public.listings where id = p_listing_id for update;
  if not found or l.status <> 'open' then raise exception 'Listing is no longer available'; end if;
  if l.stock is not null and l.stock <= 0 then raise exception 'Sold out'; end if;
  if l.seller = me then raise exception 'You cannot buy your own listing'; end if;
  select * into buyer from public.profiles where id = me;
  if buyer.coins < l.price then raise exception 'Not enough coins'; end if;
  update public.profiles set coins = coins - l.price where id = me;
  update public.profiles
    set coins = coins + l.price, total_coins_earned = total_coins_earned + l.price
    where id = l.seller;
  if l.stock is null then
    update public.listings set status = 'sold' where id = l.id;
  elsif l.stock <= 1 then
    update public.listings set stock = 0, status = 'sold' where id = l.id;
  else
    update public.listings set stock = stock - 1 where id = l.id;
  end if;
  insert into public.orders (user_id, item_id, total, status, buyer_id, seller_id) values
    (me, l.id, l.price, 'awaiting_delivery', me, l.seller),
    (l.seller, l.id, l.price, 'awaiting_delivery', me, l.seller);
  insert into public.transactions (user_id, amount, type, description) values
    (me, -l.price, 'marketplace_buy', 'Bought ' || l.title),
    (l.seller, l.price, 'marketplace_sale', 'Sold ' || l.title);
  perform public.app_notify(l.seller, 'sale', 'Your listing "' || l.title || '" sold for ' || l.price || ' coins');
  return json_build_object('coins', buyer.coins - l.price);
end $$;

-- ---------- grants ----------
revoke execute on function public.app_heartbeat(text, text, int, text) from public, anon;
revoke execute on function public.app_admin_user_ips(uuid) from public, anon;
revoke execute on function public.app_log_auth(text, text) from public, anon;
revoke execute on function public.app_my_auth_events() from public, anon;
revoke execute on function public.app_set_security_question(text, text) from public, anon;
revoke execute on function public.app_revoke_sessions() from public, anon;
revoke execute on function public.app_reset_account() from public, anon;
revoke execute on function public.app_set_listing_stock(uuid, int) from public, anon;
revoke execute on function public.app_delete_listing(uuid) from public, anon;
revoke execute on function public.app_buy_listing(uuid) from public, anon;
grant execute on function public.app_heartbeat(text, text, int, text) to authenticated;
grant execute on function public.app_admin_user_ips(uuid) to authenticated;
grant execute on function public.app_log_auth(text, text) to authenticated;
grant execute on function public.app_my_auth_events() to authenticated;
grant execute on function public.app_set_security_question(text, text) to authenticated;
grant execute on function public.app_revoke_sessions() to authenticated;
grant execute on function public.app_reset_account() to authenticated;
grant execute on function public.app_set_listing_stock(uuid, int) to authenticated;
grant execute on function public.app_delete_listing(uuid) to authenticated;
grant execute on function public.app_buy_listing(uuid) to authenticated;
