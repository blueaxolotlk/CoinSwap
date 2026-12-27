-- ============================================================
-- Coin Swap v5.6 — playtime rework, daily rework, referrals,
-- IP bans, appeals, gifts, feature requests, notification deletes.
-- ============================================================

-- ---------- 1) website playtime, per-day (EST) ----------
create table if not exists public.playtime_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  minutes int not null default 0,
  primary key (user_id, day)
);
alter table public.playtime_days enable row level security;
drop policy if exists "ptd_read_own" on public.playtime_days;
create policy "ptd_read_own" on public.playtime_days
  for select using (user_id = public.my_profile_id());

-- EST "today"
create or replace function public.est_day()
returns date language sql immutable as $$
  select (now() at time zone 'America/New_York')::date;
$$;

-- heartbeat: site-wide playtime (min(p_minutes,5) per call), EST day buckets
create or replace function public.app_heartbeat(
  p_seen text default 'online', p_activity text default null, p_minutes int default 0
) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id(); p record;
  addm int; today date := public.est_day(); paidm int; ref record;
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
    'streak', (select daily_streak from public.profiles where id = me));
end $$;

-- my playtime summary (EST buckets)
create or replace function public.app_my_playtime()
returns json language sql security definer set search_path = public as $$
  select json_build_object(
    'today', coalesce((select minutes from public.playtime_days where user_id = public.my_profile_id() and day = public.est_day()), 0),
    'week', coalesce((select sum(minutes) from public.playtime_days where user_id = public.my_profile_id() and day > public.est_day() - 7), 0),
    'month', coalesce((select sum(minutes) from public.playtime_days where user_id = public.my_profile_id() and day > public.est_day() - 30), 0),
    'all', (select total_playtime_minutes from public.profiles where id = public.my_profile_id())
  );
$$;

-- playtime leaderboard: all / daily / weekly / monthly
create or replace function public.app_playtime_leaderboard(p_period text default 'all')
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select pr.username, pr.display_name, pr.display_mode, pr.role, pr.hide_admin_badge, pr.avatar,
      case
        when p_period = 'daily' then coalesce(d.minutes, 0)
        when p_period = 'weekly' then coalesce(w.m, 0)
        when p_period = 'monthly' then coalesce(m.m, 0)
        else pr.total_playtime_minutes
      end as minutes
    from public.profiles pr
    left join public.playtime_days d on d.user_id = pr.id and d.day = public.est_day()
    left join (select user_id, sum(minutes) m from public.playtime_days where day > public.est_day() - 7 group by user_id) w on w.user_id = pr.id
    left join (select user_id, sum(minutes) m from public.playtime_days where day > public.est_day() - 30 group by user_id) m on m.user_id = pr.id
    where (case
        when p_period = 'daily' then coalesce(d.minutes, 0)
        when p_period = 'weekly' then coalesce(w.m, 0)
        when p_period = 'monthly' then coalesce(m.m, 0)
        else pr.total_playtime_minutes end) > 0
    order by case
        when p_period = 'daily' then coalesce(d.minutes, 0)
        when p_period = 'weekly' then coalesce(w.m, 0)
        when p_period = 'monthly' then coalesce(m.m, 0)
        else pr.total_playtime_minutes end desc
    limit 25
  ) t;
$$;

-- ---------- 2) daily rework: EST reset, 5-min gate, 5 prize lists ----------
alter table public.profiles add column if not exists daily_list int;
alter table public.profiles add column if not exists daily_list_day date;
alter table public.profiles add column if not exists referred_by uuid references public.profiles(id);
alter table public.profiles add column if not exists referred_at timestamptz;
alter table public.profiles add column if not exists referral_paid_minutes int not null default 0;

-- deterministic prize schedule: list 1-5, day of streak 1..500
-- base grows with streak; every 7th day is a "big day" (same across lists) + occasional cosmetics
create or replace function public.daily_prize(p_list int, p_streak int)
returns json language sql immutable as $$
  select json_build_object(
    'coins',
    case
      when p_streak % 14 = 0 then 150 + p_list * 10
      when p_streak % 7 = 0 then 80 + p_list * 5
      else 20 + ((p_streak * 7 + p_list * 13) % 31)
    end,
    'xp',
    case
      when p_streak % 14 = 0 then 60
      when p_streak % 7 = 0 then 35
      else 10 + ((p_streak * 3 + p_list * 5) % 13)
    end,
    'item',
    case
      when p_streak % 14 = 0 then (array['th-sunburst','th-oceanic','th-candy','th-mono'])[1 + (p_streak / 14) % 4]
      else null
    end
  );
$$;

create or replace function public.app_claim_daily()
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  p record; streak int; prize json; amt int; xpa int; today date := public.est_day();
  today_mins int; lst int; item text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into p from public.profiles where id = me;
  if p.last_daily = today then
    raise exception 'Daily reward already claimed today';
  end if;
  -- must have played 5 minutes on the site today (EST)
  select coalesce(sum(minutes), 0) into today_mins from public.playtime_days
    where user_id = me and day = today;
  if today_mins < 5 then
    raise exception 'Spend at least 5 minutes on Coin Swap today to claim the daily reward (%/5 min)', today_mins;
  end if;
  -- streak: yesterday (EST) keeps it alive, anything older restarts
  if p.last_daily = today - 1 then
    streak := coalesce(p.daily_streak, 0) + 1;
  else
    streak := 1;
  end if;
  -- everyone gets a random list 1-5 each day (stored, same day = same list)
  if p.daily_list_day = today and p.daily_list is not null then
    lst := p.daily_list;
  else
    lst := 1 + floor(random() * 5)::int;
  end if;
  prize := public.daily_prize(lst, streak);
  amt := prize->>'coins';
  xpa := prize->>'xp';
  item := prize->>'item';
  update public.profiles set
    coins = coins + amt,
    xp = xp + xpa,
    level = public.level_from_xp(xp + xpa),
    last_daily = today,
    daily_streak = streak,
    total_coins_earned = total_coins_earned + amt,
    daily_list = lst,
    daily_list_day = today
  where id = me;
  insert into public.transactions (user_id, amount, type, description)
    values (me, amt, 'daily', 'Daily reward day ' || streak || ' (list ' || lst || ')');
  insert into public.xp_events (user_id, amount) values (me, xpa);
  -- milestone cosmetics: grant the shop item if it exists
  if item is not null and exists (select 1 from public.shop_items where id = item) then
    if not exists (select 1 from public.inventory where user_id = me and item_id = item) then
      insert into public.inventory (user_id, item_id, acquired_at) values (me, item, now());
    end if;
  end if;
  -- streak achievements
  perform public.app_notify(me, 'daily', 'Daily reward claimed — ' || streak || ' day streak!');
  if streak >= 30 then
    insert into public.activity_log (actor, name, username, action, description, target)
    values (me, p.display_name, p.username, 'streak_milestone', 'Reached a ' || streak || ' day streak', p.username);
  end if;
  return json_build_object('coins', p.coins + amt, 'xp', p.xp + xpa,
    'level', public.level_from_xp(p.xp + xpa), 'streak', streak, 'amount', amt,
    'item', item, 'list', lst);
end $$;

-- ---------- 3) delete notifications ----------
drop policy if exists "notif_delete" on public.notifications;
create policy "notif_delete" on public.notifications
  for delete using (user_id = public.my_profile_id());

-- ---------- 4) DMs with deleted accounts show "Deleted User" ----------
create or replace function public.app_chat_my_spaces()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select s.id, s.kind, s.title, s.parent_id,
      (select json_agg(json_build_object(
        'username', coalesce(p2.username, 'Deleted User'), 'display_name', p2.display_name,
        'role', coalesce(p2.role, 'member'), 'hide_admin_badge', coalesce(p2.hide_admin_badge, false)))
       from public.chat_members m2 left join public.profiles p2 on p2.id = m2.user_id
       where m2.space_id = coalesce(s.parent_id, s.id)) as members
    from public.chat_spaces s
    where exists (
      select 1 from public.chat_members m
      where m.space_id = coalesce(s.parent_id, s.id) and m.user_id = public.my_profile_id())
    order by s.created_at
  ) x
$$;

-- ---------- 5) mute gate on announcement comments ----------
create or replace function public.ann_comment_gate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.me_active() then raise exception 'Your account is banned'; end if;
  if not public.me_not_muted() then raise exception 'You are muted'; end if;
  return new;
end $$;
drop trigger if exists trg_ann_comment_gate on public.announcement_comments;
create trigger trg_ann_comment_gate before insert on public.announcement_comments
  for each row execute function public.ann_comment_gate();

-- ---------- 6) IP banning ----------
create table if not exists public.banned_ips (
  ip text primary key,
  reason text not null default '',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
alter table public.banned_ips enable row level security;
-- no policies: definer-only access

create or replace function public.app_admin_ban_ip(p_ip text, p_reason text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or not public.has_perm('users.moderate') then raise exception 'Not allowed'; end if;
  p_ip := left(trim(coalesce(p_ip, '')), 60);
  if p_ip = '' then raise exception 'IP required'; end if;
  insert into public.banned_ips (ip, reason, created_by) values (p_ip, left(coalesce(p_reason, ''), 300), me)
    on conflict (ip) do update set reason = left(coalesce(p_reason, ''), 300);
  insert into public.activity_log (actor, name, username, action, description, target, ip)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'ip_ban', 'Banned IP ' || p_ip || ' — ' || coalesce(p_reason, ''), p_ip, p_ip);
  return json_build_object('ok', true);
end $$;

create or replace function public.app_admin_unban_ip(p_ip text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or not public.has_perm('users.moderate') then raise exception 'Not allowed'; end if;
  delete from public.banned_ips where ip = left(trim(coalesce(p_ip, '')), 60);
  return json_build_object('ok', true);
end $$;

create or replace function public.app_admin_list_banned_ips()
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select ip, reason, created_at from public.banned_ips order by created_at desc limit 200
  ) t;
$$;

-- ---------- 7) clear ALL logs (owner) ----------
create or replace function public.app_admin_clear_log()
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n bigint;
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then raise exception 'Owner only'; end if;
  select count(*) into n from public.activity_log;
  delete from public.activity_log;
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'log_cleared', 'Cleared all ' || n || ' log rows', null);
  return json_build_object('ok', true, 'deleted', n);
end $$;

-- ---------- 8) gift coins ----------
create or replace function public.app_gift_coins(p_username text, p_amount int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); mep record; target record; fee int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Your account is banned'; end if;
  p_amount := coalesce(p_amount, 0);
  if p_amount < 5 then raise exception 'Minimum gift is 5 coins'; end if;
  if p_amount > 10000 then raise exception 'Maximum gift is 10,000 coins'; end if;
  select * into mep from public.profiles where id = me;
  select * into target from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if target.id is null then raise exception 'User not found'; end if;
  if target.id = me then raise exception 'You cannot gift yourself'; end if;
  if mep.coins < p_amount then raise exception 'Not enough coins'; end if;
  update public.profiles set coins = coins - p_amount where id = me;
  update public.profiles set coins = coins + p_amount, total_coins_earned = total_coins_earned + p_amount
    where id = target.id;
  insert into public.transactions (user_id, amount, type, description)
    values (me, -p_amount, 'gift', 'Gifted to @' || target.username);
  insert into public.transactions (user_id, amount, type, description)
    values (target.id, p_amount, 'gift', 'Gift from @' || mep.username);
  perform public.app_notify(target.id, 'gift', '@' || mep.username || ' gifted you ' || p_amount || ' coins!');
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, mep.display_name, mep.username, 'gift_coins', 'Gifted ' || p_amount || ' coins to @' || target.username, target.username);
  return json_build_object('ok', true, 'coins', mep.coins - p_amount);
end $$;

-- ---------- 9) appeals ----------
create table if not exists public.appeals (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  punishment_type text not null default 'ban',
  reason text not null default '',
  status text not null default 'pending', -- pending | accepted | denied
  resolution text not null default '',
  created_at timestamptz not null default now()
);
alter table public.appeals enable row level security;
drop policy if exists "appeals_read_own" on public.appeals;
create policy "appeals_read_own" on public.appeals
  for select using (user_id = public.my_profile_id()
    or exists (select 1 from public.profiles p where p.id = public.my_profile_id() and p.role in ('owner','admin')));

create or replace function public.app_create_appeal(p_reason text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); pun record; pending int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select count(*) into pending from public.appeals
    where user_id = me and status = 'pending';
  if pending > 0 then raise exception 'You already have an appeal waiting for review'; end if;
  select * into pun from public.punishments
    where user_id = me and active = true
      and (permanent or expires_at is null or expires_at > now())
    order by created_at desc limit 1;
  insert into public.appeals (user_id, punishment_type, reason)
  values (me, coalesce(pun.type, 'ban'), left(coalesce(p_reason, ''), 1000));
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'appeal_created', 'Appeal submitted (' || coalesce(pun.type, 'ban') || '): ' || left(coalesce(p_reason, ''), 100), (select username from public.profiles where id = me));
  return json_build_object('ok', true);
end $$;

create or replace function public.app_list_appeals()
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select a.*, p.username from public.appeals a
    join public.profiles p on p.id = a.user_id
    order by a.created_at desc limit 100
  ) t;
$$;

create or replace function public.app_resolve_appeal(p_id bigint, p_action text, p_note text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); a record;
begin
  if me is null or not public.has_perm('users.moderate') then raise exception 'Not allowed'; end if;
  if p_action not in ('accepted', 'denied') then raise exception 'Bad action'; end if;
  select * into a from public.appeals where id = p_id;
  if a.id is null then raise exception 'Not found'; end if;
  update public.appeals set status = p_action, resolution = left(coalesce(p_note, ''), 300) where id = a.id;
  -- accepted ban appeal can convert to a 24h mute or pardon entirely (staff decides via existing tools)
  perform public.app_notify(a.user_id, 'appeal', 'Your appeal was ' || p_action || (case when coalesce(p_note,'') <> '' then ' — ' || p_note else '' end));
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'appeal_' || p_action, 'Appeal #' || a.id || ' from @' || a.username, a.username);
  return json_build_object('ok', true);
end $$;

-- ---------- 10) feature requests (submissions with kind) ----------
alter table public.game_submissions add column if not exists kind text not null default 'game';

create or replace function public.app_submit_feature(p_title text, p_description text)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); today int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  p_title := left(trim(coalesce(p_title, '')), 80);
  if p_title = '' then raise exception 'Title required'; end if;
  select count(*) into today from public.game_submissions
    where user_id = me and kind = 'feature' and created_at > now() - interval '24 hours';
  if today >= 5 then raise exception 'Feature request limit reached for today'; end if;
  insert into public.game_submissions (user_id, username, title, description, kind, status)
  values (me, (select username from public.profiles where id = me), p_title,
    left(coalesce(p_description, ''), 1000), 'feature', 'pending');
  return json_build_object('ok', true);
end $$;

create or replace function public.app_list_submissions(p_status text default 'pending', p_kind text default '', p_search text default '')
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select id, user_id, username, title, description, link, size_bytes, status, review_note, kind,
      length(code) as code_len, created_at
    from public.game_submissions
    where (coalesce(nullif(p_status, ''), '') = '' or status = p_status)
      and (coalesce(nullif(p_kind, ''), '') = '' or kind = p_kind)
      and (coalesce(nullif(p_search, ''), '') = ''
        or title ilike '%' || p_search || '%'
        or description ilike '%' || p_search || '%'
        or username ilike '%' || p_search || '%')
    order by created_at desc limit 100
  ) t;
$$;

-- ---------- 11) referral economy rework ----------
-- referred: fixed reward (default 100) paid once, stored on the code
-- referrer: 75 at signup + 25/hour of the referred's playtime for 2 weeks (heartbeat above)
alter table public.referral_codes add column if not exists reward int not null default 100;

create or replace function public.app_admin_set_code_reward(p_code text, p_reward int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then raise exception 'Owner only'; end if;
  update public.referral_codes set reward = greatest(0, least(10000, coalesce(p_reward, 100)))
    where code = upper(coalesce(p_code, ''));
  if not found then raise exception 'Code not found'; end if;
  return json_build_object('ok', true);
end $$;

-- ---------- 12) 4 new premium themes ----------
insert into public.shop_items (id, name, description, price, rarity, category, available, permanent) values
  ('th-sunburst', 'Sunburst', 'Warm amber gradients with golden highlights.', 1200, 'epic', 'theme', true, true),
  ('th-oceanic', 'Deep Sea', 'Deep-sea blues and bioluminescent teal glows.', 1200, 'epic', 'theme', true, true),
  ('th-candy', 'Candy Pop', 'Playful pinks and pastel purples.', 900, 'rare', 'theme', true, true),
  ('th-mono', 'Monochrome', 'Pure black and white — for the minimalists.', 900, 'rare', 'theme', true, true)
on conflict (id) do nothing;

revoke execute on function public.app_my_playtime() from public, anon;
revoke execute on function public.app_playtime_leaderboard(text) from public, anon;
revoke execute on function public.app_claim_daily() from public, anon;
revoke execute on function public.app_gift_coins(text, int) from public, anon;
revoke execute on function public.app_create_appeal(text) from public, anon;
revoke execute on function public.app_list_appeals() from public, anon;
revoke execute on function public.app_resolve_appeal(bigint, text, text) from public, anon;
revoke execute on function public.app_submit_feature(text, text) from public, anon;
revoke execute on function public.app_list_submissions(text, text, text) from public, anon;
revoke execute on function public.app_admin_ban_ip(text, text) from public, anon;
revoke execute on function public.app_admin_unban_ip(text) from public, anon;
revoke execute on function public.app_admin_list_banned_ips() from public, anon;
revoke execute on function public.app_admin_clear_log() from public, anon;
revoke execute on function public.app_admin_set_code_reward(text, int) from public, anon;
grant execute on function public.app_my_playtime() to authenticated;
grant execute on function public.app_playtime_leaderboard(text) to authenticated;
grant execute on function public.app_claim_daily() to authenticated;
grant execute on function public.app_gift_coins(text, int) to authenticated;
grant execute on function public.app_create_appeal(text) to authenticated;
grant execute on function public.app_list_appeals() to authenticated;
grant execute on function public.app_resolve_appeal(bigint, text, text) to authenticated;
grant execute on function public.app_submit_feature(text, text) to authenticated;
grant execute on function public.app_list_submissions(text, text, text) to authenticated;
grant execute on function public.app_admin_ban_ip(text, text) to authenticated;
grant execute on function public.app_admin_unban_ip(text) to authenticated;
grant execute on function public.app_admin_list_banned_ips() to authenticated;
grant execute on function public.app_admin_clear_log() to authenticated;
grant execute on function public.app_admin_set_code_reward(text, int) to authenticated;

-- ---------- 13) announcement comment likes ----------
alter table public.announcement_comments add column if not exists likes int not null default 0;
create table if not exists public.announcement_comment_likes (
  comment_id bigint not null references public.announcement_comments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (comment_id, user_id)
);
alter table public.announcement_comment_likes enable row level security;

create or replace function public.app_like_ann_comment(p_comment_id bigint)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); liked boolean; owner uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if exists (select 1 from public.announcement_comment_likes where comment_id = p_comment_id and user_id = me) then
    delete from public.announcement_comment_likes where comment_id = p_comment_id and user_id = me;
    update public.announcement_comments set likes = greatest(0, likes - 1) where id = p_comment_id;
    liked := false;
  else
    insert into public.announcement_comment_likes (comment_id, user_id) values (p_comment_id, me);
    update public.announcement_comments set likes = likes + 1 where id = p_comment_id;
    liked := true;
    select user_id into owner from public.announcement_comments where id = p_comment_id;
    if owner is not null and owner <> me then
      perform public.app_notify(owner, 'comment', 'Someone liked your comment');
    end if;
  end if;
  return json_build_object('ok', true, 'liked', liked,
    'likes', (select likes from public.announcement_comments where id = p_comment_id));
end $$;
revoke execute on function public.app_like_ann_comment(bigint) from public, anon;
grant execute on function public.app_like_ann_comment(bigint) to authenticated;

-- include likes in the comment list
create or replace function public.app_list_announcement_comments(p_id bigint)
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select c.id, c.body, c.created_at, c.likes,
      p.username, p.display_name, p.display_mode, p.role, p.hide_admin_badge, p.avatar
    from public.announcement_comments c
    join public.profiles p on p.id = c.user_id
    where c.announcement_id = p_id
    order by c.created_at desc limit 200
  ) t;
$$;
revoke execute on function public.app_list_announcement_comments(bigint) from public, anon;
grant execute on function public.app_list_announcement_comments(bigint) to authenticated;

-- ---------- 14) streak leaderboard ----------
create or replace function public.app_streak_leaderboard()
returns json language sql security definer set search_path = public as $$
  select coalesce(json_agg(row_to_json(t)), '[]'::json) from (
    select username, display_name, display_mode, role, hide_admin_badge, avatar,
      daily_streak as streak
    from public.profiles
    where daily_streak > 0
    order by daily_streak desc, last_daily desc nulls last
    limit 25
  ) t;
$$;
revoke execute on function public.app_streak_leaderboard() from public, anon;
grant execute on function public.app_streak_leaderboard() to authenticated;
