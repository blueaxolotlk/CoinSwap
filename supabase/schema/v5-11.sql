-- ============================================================
-- Coin Swap v5.11 — fixes & improvements
--  1) Delete-all notifications: record notifs_cleared_at on the profile so
--     wiped notifications can never resurrect from any sync
--  2) Servers: admins (not just owner) can create servers
--  3) Referral milestones: bonus payouts at 5/10/25 referrals
--  4) chat cleanup: drop spaces that lost every member
-- ============================================================

-- ---------- 1) notification wipe marker ----------
alter table public.profiles add column if not exists notifs_cleared_at timestamptz;

create or replace function public.app_clear_all_notifications()
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); n int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  delete from public.notifications where user_id = me;
  get diagnostics n = row_count;
  -- marker: sync never re-pulls anything created before this moment
  update public.profiles set notifs_cleared_at = now() where id = me;
  return json_build_object('ok', true, 'deleted', n);
end $$;

revoke execute on function public.app_clear_all_notifications() from public, anon;
grant execute on function public.app_clear_all_notifications() to authenticated;

-- ---------- 2) admins can create servers ----------
create or replace function public.app_owner_create_server(p_title text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); sid uuid; cid uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) not in ('owner', 'admin') then
    raise exception 'Only admins can create servers';
  end if;
  p_title := left(trim(p_title), 40);
  if p_title = '' then raise exception 'Server name required'; end if;
  insert into public.chat_spaces (kind, title, created_by) values ('server', p_title, me) returning id into sid;
  insert into public.chat_spaces (kind, title, parent_id, created_by) values ('channel', 'general', sid, me) returning id into cid;
  insert into public.chat_members (space_id, user_id) values (sid, me), (cid, me);
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'server_created', 'Created server "' || p_title || '"', sid);
  return json_build_object('ok', true, 'space_id', sid);
end $$;

revoke execute on function public.app_owner_create_server(text) from public, anon;
grant execute on function public.app_owner_create_server(text) to authenticated;

-- ---------- 3) referral milestones ----------
-- referrer bonus when their referred-player count hits 5 / 10 / 25
alter table public.profiles add column if not exists referral_milestone_paid int not null default 0;

create or replace function public.app_referral_milestone_check(p_referrer uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  cnt int; prof record; bonus int; next_ms int;
begin
  if p_referrer is null then return; end if;
  select * into prof from public.profiles where id = p_referrer;
  if not found then return; end if;
  select count(*) into cnt from public.profiles r2 where r2.referred_by = p_referrer;
  next_ms := 0; bonus := 0;
  if cnt >= 25 and prof.referral_milestone_paid < 25 then next_ms := 25; bonus := 10000;
  elsif cnt >= 10 and prof.referral_milestone_paid < 10 then next_ms := 10; bonus := 2000;
  elsif cnt >= 5 and prof.referral_milestone_paid < 5 then next_ms := 5; bonus := 500;
  end if;
  if next_ms = 0 then return; end if;
  update public.profiles set referral_milestone_paid = next_ms, coins = coins + bonus,
    total_coins_earned = total_coins_earned + bonus
  where id = p_referrer and referral_milestone_paid < next_ms;
  if found and bonus > 0 then
    insert into public.transactions (user_id, amount, type, description)
      values (p_referrer, bonus, 'referral', 'Referral milestone: ' || next_ms || ' players referred');
    insert into public.notifications (user_id, type, text, link)
      values (p_referrer, 'referral', 'Milestone reached! ' || next_ms || ' players joined with your code — +' || bonus || ' coins bonus!', 'page:profile');
  end if;
end $$;

-- hook the milestone check into the heartbeat referral accrual against the
-- LIVE definition of app_heartbeat (whatever version is deployed)
DO $$
DECLARE fn text;
BEGIN
  EXECUTE 'SELECT pg_get_functiondef(''app_heartbeat(text,text,int,text)''::regprocedure)' INTO fn;
  IF fn LIKE '%app_referral_milestone_check(%' THEN RETURN; END IF;
  fn := replace(fn,
    'if p.referred_by is not null and addm > 0 then',
    'if p.referred_by is not null and addm > 0 then' || chr(10) ||
    '    perform public.app_referral_milestone_check(p.referred_by);');
  EXECUTE fn;
END $$;

-- ---------- 4) drop spaces that lost every member ----------
delete from public.chat_spaces s
where not exists (select 1 from public.chat_members m where m.space_id = coalesce(s.parent_id, s.id));
