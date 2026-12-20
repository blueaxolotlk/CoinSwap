-- Patch: auto-fill user_id on insert so clients never need to pass profile ids
create or replace function public.set_profile_owner()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then
    new.user_id := public.my_profile_id();
  end if;
  if new.user_id is null then
    raise exception 'Sign in required';
  end if;
  return new;
end $$;

create trigger trg_owner_inventory     before insert on public.inventory     for each row execute function public.set_profile_owner();
create trigger trg_owner_listings      before insert on public.listings      for each row execute function public.set_profile_owner();
create trigger trg_owner_orders        before insert on public.orders        for each row execute function public.set_profile_owner();
create trigger trg_owner_transactions  before insert on public.transactions  for each row execute function public.set_profile_owner();
create trigger trg_owner_xp_events     before insert on public.xp_events     for each row execute function public.set_profile_owner();
create trigger trg_owner_messages      before insert on public.messages      for each row execute function public.set_profile_owner();
create trigger trg_owner_notifications before insert on public.notifications for each row execute function public.set_profile_owner();
create trigger trg_owner_friends       before insert on public.friends       for each row execute function public.set_profile_owner();
create trigger trg_owner_game_scores   before insert on public.game_scores   for each row execute function public.set_profile_owner();
