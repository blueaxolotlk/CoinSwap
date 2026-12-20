-- ============================================================
-- Coin Swap — server-authoritative economy RPCs
-- Clients can NEVER write balances directly (protected-columns trigger);
-- all money/XP movement happens here, validated server-side.
-- ============================================================

-- extra profile state for daily rewards
alter table public.profiles
  add column if not exists last_daily date,
  add column if not exists daily_streak integer default 0;

-- marketplace orders need both sides
alter table public.orders
  add column if not exists buyer_id uuid,
  add column if not exists seller_id uuid;

-- helper: recompute level from xp (curve: level n->n+1 needs 100 + 50*(n-1))
create or replace function public.level_from_xp(p_xp int) returns int
language plpgsql immutable as $$
declare lvl int := 1; cum int := 0; need int := 100;
begin
  while p_xp >= cum + need loop
    cum := cum + need; lvl := lvl + 1; need := 100 + 50 * (lvl - 1);
  end loop;
  return lvl;
end $$;

-- ---------- award coins / xp (per-call clamps = anti-cheat) ----------
create or replace function public.app_award(p_coins int, p_xp int, p_type text, p_reason text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record;
  nc int; nx int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  -- clamp: no single call may mint more than a game session could earn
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

-- ---------- daily reward (server-deduped, streak tracked server-side) ----------
create or replace function public.app_claim_daily()
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record; streak int; amt int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = me;
  if p.last_daily = current_date then
    raise exception 'Daily reward already claimed today';
  end if;
  if p.last_daily = current_date - 1 then
    streak := coalesce(p.daily_streak, 0) + 1;
  else
    streak := 1;
  end if;
  amt := 25 + least(5, streak - 1) * 10;
  update public.profiles set
    coins = coins + amt,
    xp = xp + 10,
    level = public.level_from_xp(xp + 10),
    last_daily = current_date,
    daily_streak = streak,
    total_coins_earned = total_coins_earned + amt
  where id = me;
  insert into public.transactions (user_id, amount, type, description)
  values (me, amt, 'daily', 'Daily reward (streak ' || streak || ')');
  insert into public.xp_events (user_id, amount) values (me, 10);
  return json_build_object('coins', p.coins + amt, 'xp', p.xp + 10,
    'level', public.level_from_xp(p.xp + 10), 'streak', streak, 'amount', amt);
end $$;

-- ---------- shop purchase (server validates price + ownership) ----------
create or replace function public.app_purchase_item(p_item_id text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  item record; p record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into item from public.shop_items where id = p_item_id and available;
  if not found then raise exception 'Item not found'; end if;
  select * into p from public.profiles where id = me;
  if exists (select 1 from public.inventory where user_id = me and item_id = p_item_id) then
    raise exception 'You already own this item';
  end if;
  if p.coins < item.price then raise exception 'Not enough coins'; end if;
  update public.profiles set coins = coins - item.price where id = me;
  insert into public.orders (user_id, item_id, total, status)
    values (me, item.id, item.price, 'completed');
  insert into public.transactions (user_id, amount, type, description)
    values (me, -item.price, 'purchase', 'Bought ' || item.name);
  insert into public.inventory (user_id, item_id) values (me, item.id);
  return json_build_object('coins', p.coins - item.price, 'item', item.name);
end $$;

-- ---------- marketplace purchase (atomic coin transfer) ----------
create or replace function public.app_buy_listing(p_listing_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  l record; buyer record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into l from public.listings where id = p_listing_id;
  if not found or l.status <> 'open' then raise exception 'Listing is no longer available'; end if;
  if l.seller = me then raise exception 'You cannot buy your own listing'; end if;
  select * into buyer from public.profiles where id = me;
  if buyer.coins < l.price then raise exception 'Not enough coins'; end if;
  update public.profiles set coins = coins - l.price where id = me;
  update public.profiles
    set coins = coins + l.price, total_coins_earned = total_coins_earned + l.price
    where id = l.seller;
  update public.listings set status = 'sold' where id = l.id;
  insert into public.orders (user_id, item_id, total, status, buyer_id, seller_id) values
    (me, l.id, l.price, 'awaiting_delivery', me, l.seller),
    (l.seller, l.id, l.price, 'awaiting_delivery', me, l.seller);
  insert into public.transactions (user_id, amount, type, description) values
    (me, -l.price, 'marketplace_buy', 'Bought ' || l.title),
    (l.seller, l.price, 'marketplace_sale', 'Sold ' || l.title);
  perform public.app_notify(l.seller, 'sale', 'Your listing "' || l.title || '" sold for ' || l.price || ' coins');
  return json_build_object('coins', buyer.coins - l.price);
end $$;

-- ---------- username change (cost enforced server-side) ----------
create or replace function public.app_set_username(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record; c int := 500;
begin
  if me is null then raise exception 'Sign in required'; end if;
  p_username := coalesce(trim(p_username), '');
  if p_username !~ '^[A-Za-z0-9_\-]{3,20}$' then
    raise exception 'Username must be 3-20 letters, numbers, - or _';
  end if;
  select * into p from public.profiles where id = me;
  if lower(p_username) = lower(p.username) then raise exception 'That is already your username'; end if;
  if exists (select 1 from public.profiles where lower(username) = lower(p_username)) then
    raise exception 'Username already taken';
  end if;
  if p.coins < c then raise exception 'Username changes cost 500 coins'; end if;
  update public.profiles set coins = coins - c, username = p_username where id = me;
  insert into public.transactions (user_id, amount, type, description)
    values (me, -c, 'username_change', 'Changed username to ' || p_username);
  return json_build_object('username', p_username, 'coins', p.coins - c);
end $$;

-- ---------- friends (cross-user, by username) ----------
create or replace function public.app_friend_request(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  target record; my_name text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into target from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if not found then raise exception 'No player with that username'; end if;
  if target.id = me then raise exception 'That is you'; end if;
  if exists (
    select 1 from public.friends
    where ((user_id = me and other_id = target.id) or (user_id = target.id and other_id = me))
      and status in ('pending', 'accepted')
  ) then raise exception 'Request already exists or you are already friends'; end if;
  insert into public.friends (user_id, other_id, status) values (me, target.id, 'pending');
  select username into my_name from public.profiles where id = me;
  perform public.app_notify(target.id, 'friend_request', my_name || ' sent you a friend request');
  return json_build_object('ok', true, 'target', target.username);
end $$;

create or replace function public.app_friend_respond(p_row_id uuid, p_accept boolean)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  r record; my_name text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into r from public.friends where id = p_row_id;
  if not found or r.other_id <> me then raise exception 'Request not found'; end if;
  update public.friends set status = case when p_accept then 'accepted' else 'rejected' end where id = r.id;
  select username into my_name from public.profiles where id = me;
  if p_accept then
    perform public.app_notify(r.user_id, 'friend_accepted', my_name || ' accepted your friend request');
  end if;
  return json_build_object('ok', true);
end $$;

-- ---------- notifications for another user (friend flows only) ----------
create or replace function public.app_notify(p_target uuid, p_type text, p_text text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_profile_id() is null and coalesce(current_setting('request.jwt.claims', true)::json->>'role', '') <> 'authenticated' then
    -- allow: called by other definer RPCs (no direct client use)
    null;
  end if;
  insert into public.notifications (user_id, type, text) values (p_target, coalesce(p_type, 'info'), coalesce(p_text, ''));
end $$;

-- ---------- permissions ----------
revoke execute on function public.app_award(int, int, text, text) from public, anon;
revoke execute on function public.app_claim_daily() from public, anon;
revoke execute on function public.app_purchase_item(text) from public, anon;
revoke execute on function public.app_buy_listing(uuid) from public, anon;
revoke execute on function public.app_set_username(text) from public, anon;
revoke execute on function public.app_friend_request(text) from public, anon;
revoke execute on function public.app_friend_respond(uuid, boolean) from public, anon;
revoke execute on function public.app_notify(uuid, text, text) from public, anon, authenticated;
grant execute on function public.app_award(int, int, text, text) to authenticated;
grant execute on function public.app_claim_daily() to authenticated;
grant execute on function public.app_purchase_item(text) to authenticated;
grant execute on function public.app_buy_listing(uuid) to authenticated;
grant execute on function public.app_set_username(text) to authenticated;
grant execute on function public.app_friend_request(text) to authenticated;
grant execute on function public.app_friend_respond(uuid, boolean) to authenticated;

-- extend the protected-columns guard to the new server-owned state
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  caller_role text;
begin
  caller_role := coalesce(
    current_setting('request.jwt.claims', true)::json->>'role',
    'service_role'
  );
  if caller_role in ('service_role', 'supabase_admin', 'postgres') then
    return new;
  end if;
  if new.coins    is distinct from old.coins
  or new.xp       is distinct from old.xp
  or new.level    is distinct from old.level
  or new.is_admin is distinct from old.is_admin
  or new.email    is distinct from old.email
  or new.user_id  is distinct from old.user_id
  or new.username is distinct from old.username
  or new.total_coins_earned   is distinct from old.total_coins_earned
  or new.total_playtime_minutes is distinct from old.total_playtime_minutes
  or new.total_games_played   is distinct from old.total_games_played
  or new.last_daily           is distinct from old.last_daily
  or new.daily_streak         is distinct from old.daily_streak
  or new.created_at           is distinct from old.created_at then
    raise exception 'Protected columns can only be changed by the server';
  end if;
  return new;
end $$;
