-- ============================================================
-- v5.1 — user feedback round
--  1) staff message deletion (owners/admins delete anyone's messages)
--  2) owner deletes accounts (requires owner's OWN password)
--  3) self-service account deletion (password confirmation)
--  4) self-service password change (current password required)
--  5) announcements: images, polls, comments, reactions + toggles
-- ============================================================

-- ---------- 1) staff message deletion ----------
create or replace function public.app_staff_delete_msg(p_id uuid, p_is_global boolean default false)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not (public.has_perm('chat.moderate')
          or (select role from public.profiles where id = me) in ('owner','admin')) then
    raise exception 'Only staff can delete other people''s messages';
  end if;
  if p_is_global then
    delete from public.messages where id = p_id;
    if not found then raise exception 'Message not found'; end if;
  else
    delete from public.chat_msgs where id = p_id;
    if not found then raise exception 'Message not found'; end if;
  end if;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'msg_deleted', 'Staff deleted message ' || p_id, '', 'chat:global');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_staff_delete_msg(uuid, boolean) from public, anon;
grant execute on function public.app_staff_delete_msg(uuid, boolean) to authenticated;

-- ---------- 2/3/4) password helpers ----------
-- verify a password against auth.users.encrypted_password (bcrypt)
create or replace function public.app_verify_password(p_user_id uuid, p_password text)
returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (
    select 1 from auth.users u
    where u.id = p_user_id
      and u.encrypted_password is not null
      and u.encrypted_password <> ''
      and extensions.crypt(p_password, u.encrypted_password) = u.encrypted_password
  )
$$;

-- self-service password change (current password required)
create or replace function public.app_change_password(p_current text, p_new text)
returns json
language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := public.my_profile_id(); au uuid;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if length(p_new) < 1 or length(p_new) > 72 then raise exception 'New password must be 1-72 characters'; end if;
  select user_id into au from public.profiles where id = me;
  if not public.app_verify_password(au, p_current) then
    raise exception 'Current password is incorrect';
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_new, extensions.gen_salt('bf', 10))
    where id = au;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_change_password(text, text) from public, anon;
grant execute on function public.app_change_password(text, text) to authenticated;

-- delete own account (password confirmation)
create or replace function public.app_delete_self(p_password text)
returns json
language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := public.my_profile_id(); au uuid; uname text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select user_id, username into au, uname from public.profiles where id = me;
  if not public.app_verify_password(au, p_password) then
    raise exception 'Password is incorrect';
  end if;
  delete from auth.users where id = au;
  if not found then raise exception 'Account could not be deleted'; end if;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_delete_self(text) from public, anon;
grant execute on function public.app_delete_self(text) to authenticated;

-- owner deletes another account (owner's OWN password required)
create or replace function public.app_owner_delete_user(p_username text, p_owner_password text)
returns json
language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := public.my_profile_id(); target record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if (select role from public.profiles where id = me) <> 'owner' then
    raise exception 'Only the owner can delete accounts';
  end if;
  if not public.app_verify_password((select user_id from public.profiles where id = me), p_owner_password) then
    raise exception 'Your password is incorrect';
  end if;
  select * into target from public.profiles where lower(username) = lower(p_username);
  if target.id is null then raise exception 'User not found'; end if;
  if target.role = 'owner' then raise exception 'The owner account cannot be deleted this way'; end if;
  delete from auth.users where id = target.user_id;
  if not found then raise exception 'Account could not be deleted'; end if;
  insert into public.activity_log (actor, name, username, action, description, target, link)
  values (me, (select display_name from public.profiles where id = me), (select username from public.profiles where id = me),
    'account_deleted', 'Owner deleted account @' || target.username, target.username, 'admin:users');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_owner_delete_user(text, text) from public, anon;
grant execute on function public.app_owner_delete_user(text, text) to authenticated;

-- ---------- 5) announcements: images, polls, comments, reactions ----------
alter table public.announcements
  add column if not exists images text[] not null default '{}',
  add column if not exists poll_options text[] not null default '{}',
  add column if not exists allow_comments boolean not null default true,
  add column if not exists allow_reactions boolean not null default true;

create table if not exists public.announcement_votes (
  announcement_id bigint not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  option_idx int not null,
  voted_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcement_votes enable row level security;
drop policy if exists "ann_votes_rw" on public.announcement_votes;
create policy "ann_votes_rw" on public.announcement_votes for all
  using (user_id = public.my_profile_id()) with check (user_id = public.my_profile_id());
drop policy if exists "ann_votes_read" on public.announcement_votes;
create policy "ann_votes_read" on public.announcement_votes for select using (true);

create table if not exists public.announcement_comments (
  id bigint generated always as identity primary key,
  announcement_id bigint not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.announcement_comments enable row level security;
drop policy if exists "ann_comments_read" on public.announcement_comments;
create policy "ann_comments_read" on public.announcement_comments for select using (true);
drop policy if exists "ann_comments_rw" on public.announcement_comments;
create policy "ann_comments_rw" on public.announcement_comments for all
  using (user_id = public.my_profile_id() or exists (
    select 1 from public.profiles p where p.id = public.my_profile_id() and p.role in ('owner','admin')
  )) with check (user_id = public.my_profile_id());

create table if not exists public.announcement_reactions (
  announcement_id bigint not null references public.announcements(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  reacted_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
alter table public.announcement_reactions enable row level security;
drop policy if exists "ann_react_rw" on public.announcement_reactions;
create policy "ann_react_rw" on public.announcement_reactions for all
  using (user_id = public.my_profile_id()) with check (user_id = public.my_profile_id());
drop policy if exists "ann_react_read" on public.announcement_reactions;
create policy "ann_react_read" on public.announcement_reactions for select using (true);

-- extended create (images, poll, toggles)
create or replace function public.app_create_announcement(
  p_title text, p_body text, p_popup boolean,
  p_target_role text default 'all', p_target_usernames text[] default null,
  p_images text[] default null, p_poll_options text[] default null,
  p_allow_comments boolean default true, p_allow_reactions boolean default true
) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); ids uuid[]; aid bigint;
begin
  if me is null or not public.has_perm('announcements.create') then raise exception 'Not allowed'; end if;
  if p_target_role not in ('all','owner','admin','member') then raise exception 'Bad target role'; end if;
  if p_target_usernames is not null and array_length(p_target_usernames, 1) > 0 then
    select array_agg(id) into ids from public.profiles
      where lower(username) = any(select lower(u) from unnest(p_target_usernames) u);
  end if;
  if p_images is null then p_images := '{}'; end if;
  if p_poll_options is null then p_poll_options := '{}'; end if;
  -- sanitize images: only https URLs, max 4
  p_images := coalesce((select array_agg(distinct x) from (
    select u as x from unnest(p_images) u
    where u ilike 'https://%' and length(u) <= 500 limit 4
  ) q), '{}');
  if array_length(p_poll_options, 1) > 6 then
    p_poll_options := coalesce((select array_agg(u) from (select u from unnest(p_poll_options) u limit 6) z), '{}');
  end if;
  insert into public.announcements (title, body, popup, target_role, target_users, images, poll_options, allow_comments, allow_reactions)
  values (left(p_title, 120), left(coalesce(p_body, ''), 4000), coalesce(p_popup, false), p_target_role,
    coalesce(ids, '{}'), p_images, p_poll_options, coalesce(p_allow_comments, true), coalesce(p_allow_reactions, true))
  returning id into aid;
  return json_build_object('ok', true, 'id', aid);
end $$;

-- poll vote (one per user, changeable)
create or replace function public.app_vote_announcement(p_id bigint, p_option_idx int)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); a record; my int;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into a from public.announcements where id = p_id;
  if a.id is null then raise exception 'Not found'; end if;
  if a.poll_options is null or array_length(a.poll_options, 1) is null then raise exception 'No poll'; end if;
  if p_option_idx < 1 or p_option_idx > array_length(a.poll_options, 1) then raise exception 'Bad option'; end if;
  select option_idx into my from public.announcement_votes
    where announcement_id = p_id and user_id = me;
  if my is not null and my = p_option_idx then return json_build_object('ok', true, 'changed', false); end if;
  insert into public.announcement_votes (announcement_id, user_id, option_idx) values (p_id, me, p_option_idx)
  on conflict (announcement_id, user_id) do update set option_idx = excluded.option_idx, voted_at = now();
  return json_build_object('ok', true, 'changed', my is not null);
end $$;
revoke execute on function public.app_vote_announcement(bigint, int) from public, anon;
grant execute on function public.app_vote_announcement(bigint, int) to authenticated;

create or replace function public.app_unvote_announcement(p_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  delete from public.announcement_votes where announcement_id = p_id and user_id = me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_unvote_announcement(bigint) from public, anon;
grant execute on function public.app_unvote_announcement(bigint) to authenticated;

-- poll results (counts + my vote) — anyone signed in can view
create or replace function public.app_poll_results(p_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select poll_options into a from public.announcements where id = p_id;
  if a.poll_options is null then return json_build_object('options', '{}'); end if;
  return json_build_object(
    'options', a.poll_options,
    'counts', coalesce((
      select json_agg(c) from (
        select count(v.user_id)::int as c from generate_subscripts(a.poll_options, 1) i
        left join public.announcement_votes v on v.announcement_id = p_id and v.option_idx = i
        group by i order by i
      ) q
    ), '[]'),
    'total', (select count(*)::int from public.announcement_votes where announcement_id = p_id)
  );
end $$;
revoke execute on function public.app_poll_results(bigint) from public, anon;
grant execute on function public.app_poll_results(bigint) to authenticated;

-- comment
create or replace function public.app_comment_announcement(p_id bigint, p_body text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); a record; my record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  select * into a from public.announcements where id = p_id;
  if a.id is null then raise exception 'Not found'; end if;
  if not a.allow_comments then raise exception 'Comments are off for this announcement'; end if;
  select * into my from public.profiles where id = me;
  p_body := left(trim(coalesce(p_body, '')), 400);
  if p_body = '' then raise exception 'Comment cannot be empty'; end if;
  insert into public.announcement_comments (announcement_id, user_id, body) values (p_id, me, p_body);
  -- notify the announcement author (if not self commenting)
  insert into public.notifications (user_id, type, text, link)
  select p2.user_id, 'announcement', left('New comment on "' || a.title || '" from ' || my.username, 200), 'announcements'
  from public.profiles p2
  where p2.id = a.created_by and p2.id <> me;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_comment_announcement(bigint, text) from public, anon;
grant execute on function public.app_comment_announcement(bigint, text) to authenticated;

create or replace function public.app_list_announcement_comments(p_id bigint)
returns json
language sql security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]') from (
    select c.id, c.body, c.created_at, p.username, p.display_name, p.role, p.hide_admin_badge, p.avatar
    from public.announcement_comments c join public.profiles p on p.id = c.user_id
    where c.announcement_id = p_id order by c.created_at limit 100
  ) x
$$;
revoke execute on function public.app_list_announcement_comments(bigint) from public, anon;
grant execute on function public.app_list_announcement_comments(bigint) to authenticated;

create or replace function public.app_delete_announcement_comment(p_comment_id bigint)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); c record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into c from public.announcement_comments where id = p_comment_id;
  if c.id is null then raise exception 'Not found'; end if;
  if c.user_id <> me and (select role from public.profiles where id = me) not in ('owner','admin') then
    raise exception 'Not allowed';
  end if;
  delete from public.announcement_comments where id = p_comment_id;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_delete_announcement_comment(bigint) from public, anon;
grant execute on function public.app_delete_announcement_comment(bigint) to authenticated;

-- reaction (toggle)
create or replace function public.app_react_announcement(p_id bigint, p_emoji text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); a record; existing text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into a from public.announcements where id = p_id;
  if a.id is null then raise exception 'Not found'; end if;
  if not a.allow_reactions then raise exception 'Reactions are off for this announcement'; end if;
  if p_emoji not in ('👍','❤️','😂','😮','😢','🔥') then raise exception 'Bad reaction'; end if;
  select emoji into existing from public.announcement_reactions
    where announcement_id = p_id and user_id = me;
  if existing = p_emoji then
    delete from public.announcement_reactions where announcement_id = p_id and user_id = me;
    return json_build_object('ok', true, 'removed', true);
  end if;
  insert into public.announcement_reactions (announcement_id, user_id, emoji) values (p_id, me, p_emoji)
  on conflict (announcement_id, user_id) do update set emoji = excluded.emoji, reacted_at = now();
  return json_build_object('ok', true, 'removed', false);
end $$;
revoke execute on function public.app_react_announcement(bigint, text) from public, anon;
grant execute on function public.app_react_announcement(bigint, text) to authenticated;

-- reactions summary for one announcement (counts + my reaction)
create or replace function public.app_announcement_reactions(p_id bigint)
returns json
language sql security definer set search_path = public as $$
  select json_build_object(
    'counts', coalesce((select json_object_agg(emoji, n) from (
      select emoji, count(*)::int as n from public.announcement_reactions
      where announcement_id = p_id group by emoji
    ) q), '{}'),
    'mine', (select emoji from public.announcement_reactions where announcement_id = p_id and user_id = public.my_profile_id())
  )
$$;
revoke execute on function public.app_announcement_reactions(bigint) from public, anon;
grant execute on function public.app_announcement_reactions(bigint) to authenticated;

-- ---------- stricter image limits stored in the cloud ----------
create or replace function public.app_set_avatar(p_data text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_data is null or length(p_data) = 0 then
    update public.profiles set avatar = '' where id = me;
    return json_build_object('ok', true, 'cleared', true);
  end if;
  -- stricter cap: 400 KB stored (client resizes before upload; uploads capped at 2 MB)
  if length(p_data) > 400000 then raise exception 'Avatar too large (max 400 KB after resize)'; end if;
  -- PNG magic in the dataURL header; also check base64-decoded magic bytes
  if left(p_data, 22) <> 'data:image/png;base64,' then raise exception 'Only PNG avatars are supported'; end if;
  if get_byte(decode(substring(p_data from 23 for 16), 'base64'), 0) <> 137
     or get_byte(decode(substring(p_data from 23 for 16), 'base64'), 1) <> 80 then
    raise exception 'File is not a real PNG';
  end if;
  update public.profiles set avatar = p_data where id = me;
  return json_build_object('ok', true);
end $$;
