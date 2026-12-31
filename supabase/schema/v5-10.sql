-- ============================================================================
-- Coin Swap v5.10 referral system upgrade
--  1) app_referral_stats(): referrer dashboard — who joined, what you earned,
--     who is still active, your custom code status
--  2) app_referral_leaderboard(): top referrers by referral coins earned
--  3) one-time notification to the referrer when the 2-week payout window ends
-- ============================================================================

alter table public.profiles add column if not exists referral_end_notified boolean not null default false;

-- ---------- 1) referrer dashboard ----------
create or replace function public.app_referral_stats()
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  total int; active int; earned int;
  custom record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select count(*) into total from public.profiles where referred_by = me;
  select count(*) into active from public.profiles
    where referred_by = me and referred_at > now() - interval '14 days';
  select coalesce(sum(amount), 0) into earned from public.transactions
    where user_id = me and type = 'referral';
  select code, approved, rejected into custom from public.referral_codes
    where owner = me and kind = 'custom' order by created_at desc limit 1;
  return json_build_object(
    'total_referred', total,
    'active_referred', active,
    'coins_earned', earned,
    'custom_code', case when custom.code is null then json_build_object('none', true)
      else json_build_object('code', custom.code, 'approved', custom.approved, 'rejected', custom.rejected) end,
    'referred', coalesce((
      select json_agg(x.j) from (
        select json_build_object(
          'username', r.username,
          'joined', r.referred_at,
          'active', r.referred_at > now() - interval '14 days',
          'paid', coalesce((select sum(t.amount) from public.transactions t
            where t.user_id = me and t.type = 'referral'
              and (t.description like '%: ' || r.username or t.description like '% from ' || r.username)), 0)) as j
        from public.profiles r where r.referred_by = me
        order by r.referred_at desc limit 50
      ) x), '[]')
  );
end $$;
revoke execute on function public.app_referral_stats() from public, anon;
grant execute on function public.app_referral_stats() to authenticated;

-- ---------- 2) referral leaderboard (top referrers) ----------
create or replace function public.app_referral_leaderboard()
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select p.username, p.display_name, p.display_mode,
      sum(t.amount)::int as coins_earned,
      (select count(*) from public.profiles r where r.referred_by = p.id)::int as referred
    from public.transactions t
    join public.profiles p on p.id = t.user_id
    where t.type = 'referral' and t.amount > 0
    group by p.id, p.username, p.display_name, p.display_mode
    having sum(t.amount) > 0
    order by coins_earned desc
    limit 25
  ) x
$$;
revoke execute on function public.app_referral_leaderboard() from public, anon;
grant execute on function public.app_referral_leaderboard() to authenticated;

-- ---------- 3) end-of-window notification (piggybacks the heartbeat) --------
-- heartbeat is recreated here so the referral-expiry notice fires once when
-- the 14-day payout window for a referred player closes.
create or replace function public.app_heartbeat(
  p_seen text default 'online', p_activity text default null, p_minutes int default 0, p_ip text default ''
) returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id(); p record;
  addm int; today date := public.est_day(); paidm int; broke_streak boolean; total_ref int;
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
  if p.referred_by is not null and addm > 0 then
    if p.referred_at > now() - interval '14 days' then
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
    -- the 2-week window just closed: tell the referrer what they made (once)
    elsif not coalesce(p.referral_end_notified, false) then
      select coalesce(sum(amount), 0) into total_ref from public.transactions
        where user_id = p.referred_by and type = 'referral';
      perform public.app_notify(p.referred_by, 'referral',
        'Referral earnings from @' || p.username || ' just ended — you made ' || total_ref || ' coins over the 2 weeks');
      update public.profiles set referral_end_notified = true where id = me;
    end if;
  end if;
  return json_build_object('ok', true,
    'today_minutes', coalesce((select minutes from public.playtime_days where user_id = me and day = today), 0),
    'total_minutes', (select total_playtime_minutes from public.profiles where id = me),
    'streak', (select daily_streak from public.profiles where id = me),
    'epoch', (select session_epoch from public.profiles where id = me));
end $$;
revoke execute on function public.app_heartbeat(text, text, int, text) from public, anon;
grant execute on function public.app_heartbeat(text, text, int, text) to authenticated;
