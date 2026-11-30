-- STUDYFLOW live Supabase RLS integration test.
-- Run against the target Supabase database as a privileged SQL editor role.
-- Every inserted row and test Auth user is rolled back; this script leaves no test data.
-- The fixed UUIDs are deliberately reserved for this transaction only.

BEGIN;

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  created_at, updated_at, raw_app_meta_data, raw_user_meta_data
) VALUES
  ('a1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated',
   'rls-a-test@studyflow.invalid', 'test-only', now(), now(), now(),
   '{"provider":"email","providers":["email"]}', '{}'),
  ('b2222222-2222-4222-8222-222222222222', 'authenticated', 'authenticated',
   'rls-b-test@studyflow.invalid', 'test-only', now(), now(), now(),
   '{"provider":"email","providers":["email"]}', '{}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.notifications (
  user_id, event_key, type, title, message, created_at
) VALUES (
  'b2222222-2222-4222-8222-222222222222',
  'rls-cross-user-test', 'system', 'RLS test', 'temporary test row',
  extract(epoch FROM now())::bigint
);

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
  affected integer;
BEGIN
  -- User A can create and read their own row.
  PERFORM set_config('request.jwt.claim.sub',
    'a1111111-1111-4111-8111-111111111111', true);
  INSERT INTO public.study_records (
    id, user_id, kind, data, created_at, updated_at
  ) VALUES (
    'rls-cross-user-test', 'a1111111-1111-4111-8111-111111111111',
    'task', '{"test":true}', 1, 1
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.study_records WHERE id = 'rls-cross-user-test'
  ) THEN
    RAISE EXCEPTION 'FAIL: owner cannot read own study record';
  END IF;

  -- A cannot reassign their own row to B.
  BEGIN
    UPDATE public.study_records
      SET user_id = 'b2222222-2222-4222-8222-222222222222'
      WHERE id = 'rls-cross-user-test';
    RAISE EXCEPTION 'FAIL: user_id reassignment was allowed';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- A cannot forge a privacy-consent evidence row.
  BEGIN
    INSERT INTO public.privacy_consents(user_id, purpose, version, granted_at)
    VALUES ('a1111111-1111-4111-8111-111111111111', 'core_service', 'rls-test', 1);
    RAISE EXCEPTION 'FAIL: client inserted privacy consent';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  -- A cannot read or alter B's study records or notifications.
  PERFORM set_config('request.jwt.claim.sub',
    'b2222222-2222-4222-8222-222222222222', true);
  IF EXISTS (
    SELECT 1 FROM public.study_records WHERE id = 'rls-cross-user-test'
  ) THEN
    RAISE EXCEPTION 'FAIL: B can read A study record';
  END IF;
  UPDATE public.study_records SET data = '{"tampered":true}'
    WHERE id = 'rls-cross-user-test';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN
    RAISE EXCEPTION 'FAIL: B updated A study record';
  END IF;
  DELETE FROM public.study_records WHERE id = 'rls-cross-user-test';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN
    RAISE EXCEPTION 'FAIL: B deleted A study record';
  END IF;

  -- B can read their own notification; A cannot.
  IF NOT EXISTS (
    SELECT 1 FROM public.notifications WHERE event_key = 'rls-cross-user-test'
  ) THEN
    RAISE EXCEPTION 'FAIL: B cannot read own notification';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',
    'a1111111-1111-4111-8111-111111111111', true);
  IF EXISTS (
    SELECT 1 FROM public.notifications WHERE event_key = 'rls-cross-user-test'
  ) THEN
    RAISE EXCEPTION 'FAIL: A can read B notification';
  END IF;
END
$test$;

RESET ROLE;
ROLLBACK;

SELECT 'RLS_CROSS_USER_TESTS_PASSED' AS result;
