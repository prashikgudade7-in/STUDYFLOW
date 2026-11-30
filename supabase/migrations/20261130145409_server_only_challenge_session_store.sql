-- Server-only challenge attempt store.
-- RLS is enabled; anon/authenticated receive no table grants or policies.
CREATE TABLE IF NOT EXISTS public.challenge_sessions (
  attempt_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  band text NOT NULL CHECK (band IN ('7-8','9-10','11-12')),
  day_key text NOT NULL,
  week_key text NOT NULL,
  month_key text NOT NULL,
  questions_json jsonb NOT NULL CHECK (jsonb_typeof(questions_json)='array'),
  official boolean NOT NULL DEFAULT true,
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','consumed','expired')),
  submitted_at bigint
);
CREATE INDEX IF NOT EXISTS challenge_sessions_user_status_expiry
  ON public.challenge_sessions(user_id,status,expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_challenge_per_user_public
  ON public.challenge_sessions(user_id) WHERE status='pending';
ALTER TABLE public.challenge_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.challenge_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.challenge_sessions TO service_role;
