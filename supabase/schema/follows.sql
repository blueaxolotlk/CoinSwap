-- ---------- one-way follows ----------
create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower uuid not null references public.profiles(id) on delete cascade,
  target uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (follower, target)
);
alter table public.follows enable row level security;
create policy "follows_read"   on public.follows for select using (true);
create policy "follows_insert" on public.follows for insert with check (follower = public.my_profile_id());
create policy "follows_delete" on public.follows for delete using (follower = public.my_profile_id());

create or replace function public.app_follow(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  target record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into target from public.profiles where lower(username) = lower(coalesce(p_username, ''));
  if not found then raise exception 'No player with that username'; end if;
  if target.id = me then raise exception 'You cannot follow yourself'; end if;
  if exists (select 1 from public.follows where follower = me and target = target.id) then
    raise exception 'Already following';
  end if;
  insert into public.follows (follower, target) values (me, target.id);
  perform public.app_notify(target.id, 'follow', (select username from public.profiles where id = me) || ' started following you');
  return json_build_object('ok', true, 'target', target.username);
end $$;

create or replace function public.app_unfollow(p_username text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
begin
  if me is null then raise exception 'Sign in required'; end if;
  delete from public.follows
  where follower = me
    and target = (select id from public.profiles where lower(username) = lower(coalesce(p_username, '')));
  if not found then raise exception 'Not following that player'; end if;
  return json_build_object('ok', true);
end $$;

revoke execute on function public.app_follow(text) from public, anon;
revoke execute on function public.app_unfollow(text) from public, anon;
grant execute on function public.app_follow(text) to authenticated;
grant execute on function public.app_unfollow(text) to authenticated;
