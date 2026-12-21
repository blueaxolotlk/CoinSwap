-- ============================================================
-- Coin Swap — game progress saves (per player, per game)
-- ============================================================
create table if not exists public.game_saves (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_id text not null,
  save_data jsonb not null default '{}'::jsonb,
  bytes int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);
alter table public.game_saves enable row level security;
drop policy if exists "saves_own" on public.game_saves;
create policy "saves_own" on public.game_saves
  for select using (user_id = public.my_profile_id());
drop policy if exists "saves_own_ins" on public.game_saves;
create policy "saves_own_ins" on public.game_saves for insert with check (
  user_id = public.my_profile_id() and public.me_active()
);
drop policy if exists "saves_own_upd" on public.game_saves;
create policy "saves_own_upd" on public.game_saves for update using (
  user_id = public.my_profile_id()
) with check (user_id = public.my_profile_id());

-- server-side save with hard size clamp (protects the database)
create or replace function public.app_game_save(p_game_id text, p_data jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_profile_id();
  size int;
  already boolean;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if not public.me_active() then raise exception 'Account pending approval'; end if;
  size := octet_length(coalesce(p_data::text, ''));
  if size > 100000 then raise exception 'Save too large (max 100 KB)'; end if;
  select exists (select 1 from public.game_saves where user_id = me and game_id = p_game_id)
    into already;
  insert into public.game_saves (user_id, game_id, save_data, bytes, updated_at)
  values (me, left(p_game_id, 60), coalesce(p_data, '{}'::jsonb), size, now())
  on conflict (user_id, game_id) do update
    set save_data = excluded.save_data, bytes = excluded.bytes, updated_at = now();
  -- log only the FIRST time a player saves a given game (autosaves stay out of the log)
  if not already then
    perform public.app_log('game_save_started', 'Started saving game progress for "' || left(p_game_id, 60) || '" (' || size || ' bytes)', left(p_game_id, 60), 'games');
  end if;
  return json_build_object('ok', true, 'bytes', size);
end $$;
revoke execute on function public.app_game_save(text, jsonb) from public, anon;
grant execute on function public.app_game_save(text, jsonb) to authenticated;
