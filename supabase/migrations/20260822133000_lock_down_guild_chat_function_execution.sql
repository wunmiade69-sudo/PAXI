-- Guild Chat functions independently validate auth.uid() and membership. Removing
-- default PUBLIC execution makes that authenticated boundary explicit and avoids
-- exposing security-definer entry points to anonymous callers.

REVOKE ALL ON FUNCTION public.get_guild_chat_messages(uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.post_guild_chat_message(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_guild_members(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_guild_chat_unread_count(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_guild_chat_read(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_guild_announcement(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_guild_message(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_guild_member_role(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mute_guild_member(uuid, uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unmute_guild_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.kick_guild_member(uuid, uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_guild_chat_messages(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_guild_chat_message(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_guild_members(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_guild_chat_unread_count(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_guild_chat_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_guild_announcement(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_guild_message(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_guild_member_role(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mute_guild_member(uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unmute_guild_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.kick_guild_member(uuid, uuid, text) TO authenticated;
