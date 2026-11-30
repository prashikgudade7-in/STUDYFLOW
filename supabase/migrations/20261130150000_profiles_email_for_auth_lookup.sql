-- Supabase Auth profile metadata required by the Express sign-in compatibility layer.
-- Email remains protected by the profiles owner-only RLS policies.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_unique
  ON public.profiles (lower(email))
  WHERE email IS NOT NULL;

COMMENT ON COLUMN public.profiles.email IS
  'Email copied from Supabase Auth for server-side username sign-in lookup; owner-only access via RLS.';
