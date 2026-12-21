-- ============================================================
-- Coin Swap — v3.1 fixes
-- ============================================================

-- fix: plpgsql variable `ip` collided with the login_attempts.ip column
create or replace function public.app_login_lookup(p_username text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_ip text := coalesce(
    current_setting('request.headers', true)::json->>'x-forwarded-for',
    current_setting('request.headers', true)::json->>'x-real-ip',
    current_setting('request.headers', true)::json->>'cf-connecting-ip', '');
  recent int;
  u record;
begin
  select count(*) into recent from public.login_attempts
    where ip = left(v_ip, 60) and at > now() - interval '60 seconds';
  if recent >= 20 then raise exception 'Too many attempts — wait a minute'; end if;
  insert into public.login_attempts (ip) values (left(coalesce(v_ip, 'unknown'), 60));
  delete from public.login_attempts where at < now() - interval '1 day';
  select email into u from public.profiles
    where lower(username) = lower(coalesce(p_username, '')) and status = 'active' limit 1;
  if not found then raise exception 'No account found with that username'; end if;
  return u.email;
end $$;

-- fix: better IP fallback chain everywhere (GoTrue signup events too)
create or replace function public.request_ip()
returns text
language sql stable as $$
  select left(coalesce(
    current_setting('request.headers', true)::json->>'x-forwarded-for',
    current_setting('request.headers', true)::json->>'x-real-ip',
    current_setting('request.headers', true)::json->>'cf-connecting-ip',
    'unavailable'), 60)
$$;

-- the client passes real JSON arrays (not strings) for jsonb args
create or replace function public.app_chat_create_group(p_title text, p_members jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  sid uuid; n int := 0; m text;
  t record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  if jsonb_typeof(coalesce(p_members, '[]'::jsonb)) <> 'array' then
    p_members := '[]'::jsonb;
  end if;
  if jsonb_array_length(p_members) > 9 then
    raise exception 'Groups are limited to 10 people (you + 9)';
  end if;
  insert into public.chat_spaces (kind, title, created_by)
  values ('group', left(coalesce(p_title, 'New group'), 40), me)
  returning id into sid;
  insert into public.chat_members (space_id, user_id) values (sid, me);
  for m in select jsonb_array_elements_text(p_members) loop
    select * into t from public.profiles where lower(username) = lower(m);
    if found and t.id <> me then
      insert into public.chat_members (space_id, user_id) values (sid, t.id) on conflict do nothing;
      n := n + 1;
    end if;
  end loop;
  perform public.app_log('group_created', 'Created group chat "' || left(coalesce(p_title, 'New group'), 40) || '" with ' || n || ' member(s)', coalesce(p_title, ''), 'chat:' || sid);
  return json_build_object('ok', true, 'space_id', sid, 'members', n + 1);
end $$;

create or replace function public.app_owner_create_fictional(p_coins int, p_level int, p_friends jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  uname text; tries int := 0;
begin
  if me is null or coalesce(public.my_role(), '') <> 'owner' then
    raise exception 'Owner only';
  end if;
  if jsonb_typeof(coalesce(p_friends, '[]'::jsonb)) <> 'array' then
    p_friends := '[]'::jsonb;
  end if;
  loop
    uname := 'Guest' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 4));
    tries := tries + 1;
    exit when not exists (select 1 from public.fictional_members where username = uname) or tries > 20;
  end loop;
  insert into public.fictional_members (username, coins, xp, level, friends, created_by)
  values (uname,
    greatest(0, least(1000000, coalesce(p_coins, 0))),
    0,
    greatest(1, least(999, coalesce(p_level, 1))),
    p_friends, me);
  perform public.app_log('fictional_created', 'Owner created fictional member "' || uname || '" with ' ||
    greatest(0, least(1000000, coalesce(p_coins, 0))) || ' coins, level ' || greatest(1, least(999, coalesce(p_level, 1))) ||
    ', hidden-from-friends list: ' || p_friends::text, uname, 'admin:owner');
  return json_build_object('ok', true, 'username', uname);
end $$;

-- cleanup the duplicate legacy protect trigger (zz_ version is canonical)
drop trigger if exists trg_protect_profile on public.profiles;
