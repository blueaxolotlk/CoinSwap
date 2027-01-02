-- ============================================================
-- Coin Swap v5.12.1 — economy consistency + faster enforcement
--  1) Referrals made consistent with the rest of the economy:
--     welcome 100 → 50, referrer signup 75 → 25, playtime 25/hr → 5/hr,
--     milestones 500/2000/10000 → 250/750/2500, custom code price capped 500
--  2) Banned accounts detected instantly by the heartbeat (client signs out)
-- ============================================================

-- ---------- 1a) welcome reward default + existing auto codes ----------
alter table public.referral_codes alter column reward set default 50;
update public.referral_codes set reward = 50 where kind = 'auto' and reward > 50;
update public.referral_codes set reward = 500 where kind = 'custom' and reward > 500;

-- cap custom code price (both admin functions)
create or replace function public.app_admin_set_code_reward(p_code text, p_reward int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then raise exception 'Owner only'; end if;
  p_reward := greatest(0, least(500, coalesce(p_reward, 50)));
  update public.referral_codes set reward = p_reward where code = upper(p_code);
  if not found then raise exception 'Code not found'; end if;
  return json_build_object('ok', true, 'reward', p_reward);
end $$;
revoke execute on function public.app_admin_set_code_reward(text, int) from public, anon;
grant execute on function public.app_admin_set_code_reward(text, int) to authenticated;

create or replace function public.app_admin_set_code_price(p_code text, p_reward int)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then raise exception 'Owner only'; end if;
  p_reward := greatest(0, least(500, coalesce(p_reward, 50)));
  update public.referral_codes set reward = p_reward where code = upper(p_code);
  if not found then raise exception 'Code not found'; end if;
  insert into public.activity_log (actor, name, username, action, description, target)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'code_price', 'Set welcome bonus for code ' || upper(p_code) || ' to ' || p_reward, upper(p_code));
  return json_build_object('ok', true, 'reward', p_reward);
end $$;
revoke execute on function public.app_admin_set_code_price(text, int) from public, anon;
grant execute on function public.app_admin_set_code_price(text, int) to authenticated;

-- ---------- 1b) referrer signup bonus 75 → 25 (live trigger function) ----------
DO $$
DECLARE fn text;
BEGIN
  EXECUTE 'SELECT pg_get_functiondef(''public.handle_new_user()''::regprocedure)' INTO fn;
  IF fn LIKE '%coins = coins + 25, total_coins_earned = total_coins_earned + 25%' THEN RETURN; END IF;
  fn := replace(fn, 'coins = coins + 75, total_coins_earned = total_coins_earned + 75',
                       'coins = coins + 25, total_coins_earned = total_coins_earned + 25');
  fn := replace(fn, 'values (ref.owner, 75, ''referral'', ''Referral signup bonus: ''',
                       'values (ref.owner, 25, ''referral'', ''Referral signup bonus: ''');
  fn := replace(fn, '+75 coins now, +25/hr of their playtime', '+25 coins now, +5/hr of their playtime');
  fn := replace(fn, '+75 signup bonus', '+25 signup bonus');
  EXECUTE fn;
END $$;

-- ---------- 1c) referrer playtime 25/hr → 5/hr (live heartbeat) ----------
DO $$
DECLARE fn text;
BEGIN
  EXECUTE 'SELECT pg_get_functiondef(''public.app_heartbeat(text,text,int,text)''::regprocedure)' INTO fn;
  IF fn NOT LIKE '%coins = coins + 25, total_coins_earned = total_coins_earned + 25%' THEN
    RAISE NOTICE 'heartbeat referral payout already updated';
  END IF;
  fn := replace(fn, 'coins = coins + 25, total_coins_earned = total_coins_earned + 25',
                       'coins = coins + 5, total_coins_earned = total_coins_earned + 5');
  fn := replace(fn, 'values (p.referred_by, 25, ''referral'',', 'values (p.referred_by, 5, ''referral'',');
  -- ban detection: if the account is banned/pending, tell the client instantly
  IF fn NOT LIKE '%banned%' THEN
    fn := replace(fn, 'if me is null then raise exception ''Sign in required''; end if;',
      'if me is null then raise exception ''Sign in required''; end if;' || chr(10) ||
      '  if exists (select 1 from public.profiles pr where pr.id = me and pr.status not in (''active'', ''pending''))' || chr(10) ||
      '     or exists (select 1 from public.punishments pu where pu.user_id = me and pu.type = ''ban'' and pu.active = true and (pu.permanent or pu.expires_at is null or pu.expires_at > now())) then' || chr(10) ||
      '    return json_build_object(''ok'', false, ''banned'', true);' || chr(10) ||
      '  end if;');
  END IF;
  EXECUTE fn;
END $$;

-- ---------- 1d) referral milestones 500/2000/10000 → 250/750/2500 ----------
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
  if cnt >= 25 and prof.referral_milestone_paid < 25 then next_ms := 25; bonus := 2500;
  elsif cnt >= 10 and prof.referral_milestone_paid < 10 then next_ms := 10; bonus := 750;
  elsif cnt >= 5 and prof.referral_milestone_paid < 5 then next_ms := 5; bonus := 250;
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

-- keep the Profile milestone UI in sync with the new values
update public.profiles set referral_milestone_paid = 5 where referral_milestone_paid between 1 and 4;
update public.profiles set referral_milestone_paid = 10 where referral_milestone_paid between 6 and 9;
update public.profiles set referral_milestone_paid = 25 where referral_milestone_paid between 11 and 24;

-- referral achievements tuned to match (they used to outpay the milestones)
update public.achievements set coins = 50, xp = 20 where id = 'soc-referral' and coins > 50;
update public.achievements set coins = 150, xp = 60 where id = 'soc-referral-5' and coins > 150;
