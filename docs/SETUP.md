# Coin Swap — Setup Guide

## 1. Local mode (works immediately)

No accounts or keys needed. Data is stored in the browser's localStorage.

**Just double-click `index.html`.** The app uses classic scripts and runs directly from
the file system in Chrome, Edge and Firefox — no server or install required.

To serve it over http instead (e.g. to test deployment-like conditions):

To reset all local data: run `localStorage.clear()` in the browser console and refresh.

Demo account: `demo@coinswap.local` / `demo123` (or register your own).

## 2. Connect Supabase (shared accounts + secure economy)

### 2.1 Create the project

1. Create a free project at https://supabase.com (Free plan is sufficient to start).
2. Note your **Project URL** and **anon/public key** from Project Settings → API.
   - The **anon key** is designed to be public. The **service_role key** must NEVER be
     placed in the frontend or committed to git.

### 2.2 Create the schema

In the Supabase Dashboard → SQL Editor, run the full contents of
`supabase/schema/schema.sql`. This creates every table the app expects:

`profiles, games, shop_items, inventory, listings, orders, transactions, xp_events,
messages, notifications, friends, achievements, game_scores`

### 2.3 Enable Row Level Security (RLS)

Run these policies after the schema (adjust to your needs; these are sensible defaults):

```sql
alter table profiles enable row level security;
create policy "profiles are readable" on profiles for select using (true);
create policy "users update own profile" on profiles for update
  using (auth.uid() = user_id);

alter table transactions enable row level security;
create policy "read own transactions" on transactions for select
  using (auth.uid() = user_id);
-- NO insert/update policy for clients: balances change only via RPC/Edge Functions.

alter table games enable row level security;
create policy "games readable" on games for select using (true);

alter table shop_items enable row level security;
create policy "shop readable" on shop_items for select using (true);

alter table inventory enable row level security;
create policy "read own inventory" on inventory for select using (auth.uid() = user_id);

alter table listings enable row level security;
create policy "listings readable" on listings for select using (true);
create policy "sellers manage own listings" on listings for insert
  with check (auth.uid() = seller_id);

alter table orders enable row level security;
create policy "parties read own orders" on orders for select
  using (auth.uid() = buyer_id or auth.uid() = seller_id);

alter table messages enable row level security;
create policy "authenticated read messages" on messages for select using (true);

alter table notifications enable row level security;
create policy "read own notifications" on notifications for select
  using (auth.uid() = user_id);
create policy "update own notifications" on notifications for update
  using (auth.uid() = user_id);

alter table friends enable row level security;
create policy "friends visible to parties" on friends for select
  using (auth.uid() = user_id or auth.uid() = other_id);

alter table game_scores enable row level security;
create policy "scores readable" on game_scores for select using (true);
```

### 2.4 Point the frontend at Supabase

In the browser console of your deployed app (once, as the admin):

```js
localStorage.setItem('coinswap.config.v1', JSON.stringify({
  supabaseUrl: 'https://YOURPROJECT.supabase.co',
  supabaseKey: 'YOUR_ANON_KEY',
}));
location.reload();
```

Or hard-code them in `js/lib/config.js` (anon key only — safe with RLS enabled).

### 2.5 Create the owner account

The owner is created through Supabase Auth (Dashboard → Authentication → Add user),
**never** through the public frontend. Then promote the profile:

```sql
update profiles set is_admin = true
where user_id = (select id from auth.users where email = 'owner@example.com');
```

For stricter role separation, extend the schema with a `staff_roles` table and enforce
permissions in policies/Edge Functions (see §2.6).

### 2.6 Server-side economy (recommended)

Never let clients change balances. In production, move all credit/debit operations into
the `transactions`-writing RPCs or Edge Functions:

- `supabase/functions/validate-game-reward/` is included as a template — it verifies a
  reward request server-side before crediting coins/XP.
- Rate-limit and clamp amounts there (see `ECONOMY.gameRewardCap` for the local clamps).

## 3. Deployment (static hosting)

Any static host works since there's no build step.

**GitHub Pages**
```bash
cd CoinSwap
git init && git add -A && git commit -m "Coin Swap"
# push to a GitHub repo, then: Settings → Pages → deploy from branch
```

**Netlify / Vercel / Cloudflare Pages** — drag-and-drop the folder, or point the build
command at nothing with the publish directory = `CoinSwap/`.

## 4. Checklist

- [ ] schema.sql executed
- [ ] RLS policies enabled (above)
- [ ] anon key configured (never service_role)
- [ ] owner account created in Supabase Dashboard
- [ ] validate-game-reward function deployed (for games)
- [ ] test.html shows TESTS_PASSED after deployment

## 5. Honest limitations (by design)

- **Local mode** stores data in one browser only — it is a demo/single-device mode.
- **Image uploads / Storage** are not enabled: Supabase Free storage limits and the young
  audience make it safer to leave uploads off. Cosmetics use emoji/icons today.
- **Realtime chat** polls every 3 s locally; with Supabase, subscribe to the `messages`
  table via `supabase.channel()` for true realtime (the code path is stubbed in api.js).
- **Auctions** currently auto-resolve on purchase. Timed auctions with countdowns are a
  listed extension point (schema has the `bids` table reserved).
