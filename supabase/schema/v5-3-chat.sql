-- ============================================================
-- v5.3 — chat overhaul
--  1) replies + image attachments on global messages
--  2) message reactions (toggle per user, public read)
--  3) chat image storage bucket
-- ============================================================

alter table messages add column if not exists reply_to uuid;
alter table messages add column if not exists images text[] not null default '{}';
alter table chat_msgs add column if not exists images text[] not null default '{}';

create table if not exists public.message_reactions (
  scope text not null,
  message_id text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  primary key (scope, message_id, user_id)
);
alter table public.message_reactions enable row level security;
drop policy if exists "msg_react_read" on public.message_reactions;
create policy "msg_react_read" on public.message_reactions for select using (true);
drop policy if exists "msg_react_write" on public.message_reactions;
create policy "msg_react_write" on public.message_reactions for insert to authenticated
  with check (user_id = public.my_profile_id());
drop policy if exists "msg_react_delete" on public.message_reactions;
create policy "msg_react_delete" on public.message_reactions for delete to authenticated
  using (user_id = public.my_profile_id());

create or replace function public.app_msg_react(p_scope text, p_message_id text, p_emoji text)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); existing text;
begin
  if me is null then raise exception 'Sign in required'; end if;
  if p_scope not in ('global','space') then raise exception 'Bad scope'; end if;
  if p_emoji not in ('👍','❤️','😂','😮','😢','🔥','🎉','👀') then raise exception 'Bad reaction'; end if;
  select emoji into existing from public.message_reactions
    where scope = p_scope and message_id = p_message_id and user_id = me;
  if existing = p_emoji then
    delete from public.message_reactions where scope = p_scope and message_id = p_message_id and user_id = me;
    return json_build_object('ok', true, 'removed', true);
  end if;
  insert into public.message_reactions (scope, message_id, user_id, emoji)
  values (p_scope, p_message_id, me, p_emoji)
  on conflict (scope, message_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  return json_build_object('ok', true, 'removed', false);
end $$;
revoke execute on function public.app_msg_react(text, text, text) from public, anon;
grant execute on function public.app_msg_react(text, text, text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', true, 5242880, array['image/png','image/jpeg','image/webp','image/gif'])
on conflict (id) do update set public = true, file_size_limit = 5242880;

drop policy if exists "chat public read" on storage.objects;
create policy "chat public read" on storage.objects for select
  using (bucket_id = 'chat');
drop policy if exists "chat auth write" on storage.objects;
create policy "chat auth write" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat');
drop policy if exists "chat auth update" on storage.objects;
create policy "chat auth update" on storage.objects for update to authenticated
  using (bucket_id = 'chat');
drop policy if exists "chat auth delete" on storage.objects;
create policy "chat auth delete" on storage.objects for delete to authenticated
  using (bucket_id = 'chat');
