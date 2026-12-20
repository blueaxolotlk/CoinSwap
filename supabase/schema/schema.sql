-- ============================================================
-- Coin Swap — full Supabase schema (tables + RLS + triggers)
-- Run via Management API or paste into Dashboard > SQL Editor
-- ============================================================

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  username text unique not null,
  email text unique,
  bio text,
  coins integer not null default 500,
  xp integer not null default 0,
  level integer not null default 1,
  is_admin boolean not null default false,
  avatar text,
  created_at timestamptz not null default now()
);

-- ---------- game / content tables ----------
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  url text,
  category text,
  status text default 'active',
  featured boolean default false
);

create table if not exists public.shop_items (
  id text primary key,
  name text not null,
  description text,
  price integer not null,
  rarity text default 'common',
  category text,
  available boolean default true,
  permanent boolean default false
);

create table if not exists public.achievements (
  id text primary key,
  name text not null,
  description text,
  rarity text default 'common',
  coins integer default 0,
  xp integer default 0
);

create table if not exists public.inventory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text,
  acquired_at timestamptz default now(),
  expires timestamptz,
  equipped boolean default false,
  ach_id text
);

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  price integer not null,
  seller uuid not null references public.profiles(id) on delete cascade,
  category text,
  status text default 'open',
  type text default 'fixed',
  created_at timestamptz default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text,
  total integer not null default 0,
  status text default 'completed',
  created_at timestamptz default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  type text not null,
  description text,
  metadata jsonb default '{}',
  created_at timestamptz default now()
);

create table if not exists public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount integer not null,
  created_at timestamptz default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id text not null default 'global',
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender text not null,
  text text not null,
  ts timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text,
  text text,
  read boolean default false,
  ts timestamptz default now()
);

create table if not exists public.friends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  other_id uuid not null references public.profiles(id) on delete cascade,
  status text default 'pending',
  created_at timestamptz default now()
);

create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id text not null,
  score integer not null default 0,
  ts timestamptz default now()
);

-- ---------- helper: profile id of the logged-in user ----------
create or replace function public.my_profile_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles where user_id = auth.uid();
$$;

-- ---------- RLS ----------
alter table public.profiles      enable row level security;
alter table public.games         enable row level security;
alter table public.shop_items    enable row level security;
alter table public.achievements  enable row level security;
alter table public.inventory     enable row level security;
alter table public.listings      enable row level security;
alter table public.orders        enable row level security;
alter table public.transactions  enable row level security;
alter table public.xp_events     enable row level security;
alter table public.messages      enable row level security;
alter table public.notifications enable row level security;
alter table public.friends       enable row level security;
alter table public.game_scores   enable row level security;

-- profiles: everyone reads (leaderboards/friends), you write only you
create policy "profiles_read"  on public.profiles for select using (true);
create policy "profiles_insert" on public.profiles for insert with check (auth.uid() = user_id);
create policy "profiles_update" on public.profiles for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- public catalog: read-only for clients
create policy "games_read"        on public.games        for select using (true);
create policy "shop_read"         on public.shop_items   for select using (true);
create policy "ach_read"          on public.achievements for select using (true);

-- inventory: own rows only
create policy "inv_read"   on public.inventory for select using (user_id = public.my_profile_id());
create policy "inv_insert" on public.inventory for insert with check (user_id = public.my_profile_id());
create policy "inv_update" on public.inventory for update using (user_id = public.my_profile_id());
create policy "inv_delete" on public.inventory for delete using (user_id = public.my_profile_id());

-- marketplace: everyone browses, you manage your own listings
create policy "listings_read"   on public.listings for select using (true);
create policy "listings_insert" on public.listings for insert with check (seller = public.my_profile_id());
create policy "listings_update" on public.listings for update using (seller = public.my_profile_id());
create policy "listings_delete" on public.listings for delete using (seller = public.my_profile_id());

-- economy: audit rows belong to you
create policy "orders_read"    on public.orders       for select using (user_id = public.my_profile_id());
create policy "orders_insert"  on public.orders       for insert with check (user_id = public.my_profile_id());
create policy "tx_read"        on public.transactions for select using (user_id = public.my_profile_id());
create policy "tx_insert"      on public.transactions for insert with check (user_id = public.my_profile_id());
create policy "xp_read"        on public.xp_events    for select using (user_id = public.my_profile_id());
create policy "xp_insert"      on public.xp_events    for insert with check (user_id = public.my_profile_id());

-- chat: global room, any signed-in player can read and post
create policy "chat_read"   on public.messages for select using (true);
create policy "chat_insert" on public.messages for insert with check (user_id = public.my_profile_id());

-- notifications: private
create policy "notif_read"   on public.notifications for select using (user_id = public.my_profile_id());
create policy "notif_insert" on public.notifications for insert with check (user_id = public.my_profile_id());
create policy "notif_update" on public.notifications for update using (user_id = public.my_profile_id());
create policy "notif_delete" on public.notifications for delete using (user_id = public.my_profile_id());

-- friends: private rows
create policy "friends_read"   on public.friends for select using (user_id = public.my_profile_id() or other_id = public.my_profile_id());
create policy "friends_insert" on public.friends for insert with check (user_id = public.my_profile_id());
create policy "friends_update" on public.friends for update using (user_id = public.my_profile_id() or other_id = public.my_profile_id());
create policy "friends_delete" on public.friends for delete using (user_id = public.my_profile_id());

-- scores: everyone reads (leaderboards), you post your own
create policy "scores_read"   on public.game_scores for select using (true);
create policy "scores_insert" on public.game_scores for insert with check (user_id = public.my_profile_id());

-- ---------- auto-create profile on signup ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  base text;
  final_name text;
  n integer := 0;
begin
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
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- seed data (matches js/lib/data.js) ----------
insert into public.shop_items (id, name, description, price, rarity, category, available, permanent) values
  ('i-1', 'Cool Hat', 'A stylish hat for your profile.', 100, 'common', 'cosmetic', true, true),
  ('i-2', 'Golden Frame', 'A luxurious golden profile border.', 400, 'legendary', 'border', true, true),
  ('i-3', 'Speed Title', 'Show off with a special title.', 250, 'rare', 'title', true, true)
on conflict (id) do nothing;

insert into public.achievements (id, name, description, rarity, coins, xp) values
  ('a-1', 'First Steps', 'Play your first game.', 'common', 50, 25),
  ('a-2', 'Collector', 'Purchase your first shop item.', 'uncommon', 30, 20),
  ('a-3', 'Social Butterfly', 'Add your first friend.', 'common', 25, 15)
on conflict (id) do nothing;
