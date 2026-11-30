-- Keep the Auth-linked email server-managed; client updates are limited to profile fields.
REVOKE INSERT, UPDATE ON public.profiles FROM authenticated;
GRANT INSERT (id, username, display_name, standard, board, school, photo, timezone)
  ON public.profiles TO authenticated;
GRANT UPDATE (username, display_name, standard, board, school, photo, timezone)
  ON public.profiles TO authenticated;

-- Users may change notification state, not rewrite server-generated notification content.
REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (is_read, is_important) ON public.notifications TO authenticated;
