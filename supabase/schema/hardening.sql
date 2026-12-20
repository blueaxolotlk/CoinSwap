-- ============================================================
-- Coin Swap — hardening patch (anti-cheat + anti-abuse)
-- ============================================================

-- ---------- 1. protect server-owned columns on profiles ----------
-- A normal user may only edit their own: username, bio, avatar.
-- coins / xp / level / is_admin / email / user_id can only be changed
-- by the service role (i.e. trusted server code), never by a client token.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  caller_role text;
begin
  caller_role := coalesce(
    current_setting('request.jwt.claims', true)::json->>'role',
    'service_role'  -- no JWT context = direct/privileged connection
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
  or new.created_at is distinct from old.created_at then
    raise exception 'Protected columns (coins/xp/level/admin) can only be changed by the server';
  end if;
  return new;
end $$;

drop trigger if exists trg_protect_profile on public.profiles;
create trigger trg_protect_profile
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- users cannot delete their own profile row via the API either
drop policy if exists "profiles_delete_self" on public.profiles;
drop policy if exists "profiles_delete" on public.profiles;

-- ---------- 2. sanity constraints ----------
alter table public.profiles
  drop constraint if exists profiles_coins_nonneg,
  add constraint profiles_coins_nonneg check (coins >= 0),
  drop constraint if exists profiles_username_len,
  add constraint profiles_username_len check (char_length(username) between 3 and 20),
  drop constraint if exists profiles_xp_nonneg,
  add constraint profiles_xp_nonneg check (xp >= 0),
  drop constraint if exists profiles_level_min,
  add constraint profiles_level_min check (level >= 1);

alter table public.messages
  drop constraint if exists messages_text_len,
  add constraint messages_text_len check (char_length(text) between 1 and 500);

alter table public.listings
  drop constraint if exists listings_price_range,
  add constraint listings_price_range check (price between 0 and 1000000);

alter table public.transactions
  drop constraint if exists tx_amount_not_zero,
  add constraint tx_amount_not_zero check (amount <> 0);

-- ---------- 3. anti-fraud on self-reported rows ----------
-- Game scores: cap at the reward ceiling so a hacked client cannot post 9,999,999.
create or replace function public.clamp_game_score()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.score < 0 then new.score := 0; end if;
  if new.score > 500 then new.score := 500; end if;
  return new;
end $$;

drop trigger if exists trg_clamp_score on public.game_scores;
create trigger trg_clamp_score
  before insert on public.game_scores
  for each row execute function public.clamp_game_score();

-- Chat flood control: max 1 message per 5 seconds per player.
-- NOTE: resolves the profile id itself so trigger ordering cannot bypass it
-- (user_id may still be NULL when this fires — ownership trigger runs after).
create or replace function public.chat_rate_limit()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := coalesce(new.user_id, public.my_profile_id());
begin
  if uid is null then
    raise exception 'Sign in required';
  end if;
  if exists (
    select 1 from public.messages
    where user_id = uid
      and ts > now() - interval '5 seconds'
  ) then
    raise exception 'Slow down — one message every 5 seconds';
  end if;
  return new;
end $$;

drop trigger if exists trg_chat_rate on public.messages;
create trigger trg_chat_rate
  before insert on public.messages
  for each row execute function public.chat_rate_limit();

-- ---------- 4. harden the security-definer helpers ----------
-- (already have fixed search_path; revoke execute from anon where sensible)
revoke execute on function public.my_profile_id() from anon;
revoke execute on function public.set_profile_owner() from anon, authenticated, public;
revoke execute on function public.handle_new_user() from anon, authenticated, public;

-- ---------- 5. lock down schema changes ----------
-- Clients should not be able to create/replace functions or tamper with schema.
revoke create on schema public from anon, authenticated;
