-- ============================================================
-- Coin Swap — cloud sync patch 2
-- ============================================================

-- FIX: listings has no user_id column (it's `seller`) — the generic
-- ownership trigger would error. Dedicated seller trigger instead.
drop trigger if exists trg_owner_listings on public.listings;
create or replace function public.set_listing_seller()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.seller is null then
    new.seller := public.my_profile_id();
  end if;
  if new.seller is null then
    raise exception 'Sign in required';
  end if;
  return new;
end $$;
create trigger trg_seller_listings
  before insert on public.listings
  for each row execute function public.set_listing_seller();

-- first registered user becomes admin (bootstraps the staff role)
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  final_name text;
  n integer := 0;
  first_user boolean := false;
begin
  first_user := not exists (select 1 from public.profiles);
  base := coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1), 'player');
  base := left(regexp_replace(base, '[^a-zA-Z0-9_\-]', '', 'g'), 20);
  if base = '' then base := 'player'; end if;
  final_name := base;
  while exists (select 1 from public.profiles where username = final_name) loop
    n := n + 1;
    final_name := base || '_' || n::text;
  end loop;
  insert into public.profiles (user_id, username, email, is_admin)
  values (new.id, final_name, new.email, first_user);
  return new;
end $$;

-- ---------- remove a friend (either side of an accepted pair) ----------
create or replace function public.app_friend_remove(p_row_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  delete from public.friends
  where id = p_row_id and (user_id = me or other_id = me);
  if not found then raise exception 'Friendship not found'; end if;
  return json_build_object('ok', true);
end $$;

-- ---------- admin coin adjustment (requires server-side is_admin) ----------
create or replace function public.app_admin_adjust(p_username text, p_amount int)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  admin record; target record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into admin from public.profiles where id = me;
  if not admin.is_admin then raise exception 'Admin only'; end if;
  p_amount := greatest(-1000000, least(1000000, coalesce(p_amount, 0)));
  if p_amount = 0 then raise exception 'Amount must be non-zero'; end if;
  select * into target from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if not found then raise exception 'No player with that username'; end if;
  update public.profiles
    set coins = greatest(0, coins + p_amount),
        total_coins_earned = total_coins_earned + greatest(p_amount, 0)
    where id = target.id;
  insert into public.transactions (user_id, amount, type, description)
    values (target.id, p_amount, 'admin', 'Admin adjustment');
  return json_build_object('ok', true, 'target', target.username, 'amount', p_amount);
end $$;

revoke execute on function public.app_friend_remove(uuid) from public, anon;
revoke execute on function public.app_admin_adjust(text, int) from public, anon;
grant execute on function public.app_friend_remove(uuid) to authenticated;
grant execute on function public.app_admin_adjust(text, int) to authenticated;
