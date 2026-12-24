-- ============================================================
-- v5.4 — chat fixes & polish
--  1) DELETE policies (deletes were silently blocked by RLS!)
--  2) clean up reactions + replies when a message is deleted
--  3) close a DM/group (leave conversation)
-- ============================================================

-- 1) users can hard-delete their own messages
drop policy if exists "chat_delete" on public.messages;
create policy "chat_delete" on public.messages for delete
  using (user_id = public.my_profile_id());

drop policy if exists "cmsgs_delete" on public.chat_msgs;
create policy "cmsgs_delete" on public.chat_msgs for delete
  using (sender = public.my_profile_id());

-- 2) reactions + reply references cleaned up when a message is deleted
create or replace function public.cleanup_deleted_message()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.message_reactions
    where message_id = old.id::text
      and ((tg_table_name = 'messages' and scope = 'global')
        or (tg_table_name = 'chat_msgs' and scope = 'space'));
  update public.messages set reply_to = null where reply_to = old.id;
  update public.chat_msgs set reply_to = null where reply_to = old.id;
  return old;
end $$;

drop trigger if exists trg_cleanup_msg_delete on public.messages;
create trigger trg_cleanup_msg_delete after delete on public.messages
  for each row execute function public.cleanup_deleted_message();

drop trigger if exists trg_cleanup_cmsg_delete on public.chat_msgs;
create trigger trg_cleanup_cmsg_delete after delete on public.chat_msgs
  for each row execute function public.cleanup_deleted_message();

-- 3) close a DM/group: member removes their own membership;
--    a space with no members left is deleted
create or replace function public.app_chat_close_space(p_space_id uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_profile_id(); remaining int; sp record;
begin
  if me is null then raise exception 'Sign in required'; end if;
  select * into sp from public.chat_spaces where id = p_space_id;
  if sp.id is null then raise exception 'Conversation not found'; end if;
  if sp.kind = 'server' then
    raise exception 'Servers cannot be closed here yet';
  end if;
  delete from public.chat_members where space_id = p_space_id and user_id = me;
  if not found then raise exception 'You are not in this conversation'; end if;
  select count(*) into remaining from public.chat_members where space_id = p_space_id;
  if remaining = 0 then
    delete from public.chat_msgs where space_id = p_space_id;
    delete from public.chat_spaces where id = p_space_id;
  end if;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.app_chat_close_space(uuid) from public, anon;
grant execute on function public.app_chat_close_space(uuid) to authenticated;
