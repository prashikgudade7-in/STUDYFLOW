-- Atomic challenge submission: consume an attempt and persist its official score
-- in one transaction, so concurrent/replayed submissions cannot double-score.
CREATE OR REPLACE FUNCTION public.submit_studyflow_challenge_attempt(
  p_attempt_id uuid,
  p_user_id uuid,
  p_timestamp bigint,
  p_day_key text,
  p_week_key text,
  p_month_key text,
  p_band text,
  p_correct integer,
  p_total integer,
  p_elapsed integer,
  p_official boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_attempt public.challenge_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt
  FROM public.challenge_sessions
  WHERE attempt_id = p_attempt_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND OR v_attempt.status <> 'pending' THEN
    RAISE EXCEPTION 'Challenge attempt unavailable' USING ERRCODE = '23505';
  END IF;

  IF v_attempt.expires_at <= p_timestamp OR v_attempt.day_key <> p_day_key THEN
    UPDATE public.challenge_sessions
      SET status = 'expired'
      WHERE attempt_id = p_attempt_id;
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  IF v_attempt.band <> p_band OR v_attempt.official <> p_official THEN
    RAISE EXCEPTION 'Challenge attempt context changed' USING ERRCODE = '22023';
  END IF;

  IF p_total <= 0 OR p_correct < 0 OR p_correct > p_total
     OR p_elapsed < 1 OR p_elapsed > 120 THEN
    RAISE EXCEPTION 'Invalid challenge score' USING ERRCODE = '22023';
  END IF;

  UPDATE public.challenge_sessions
    SET status = 'consumed', submitted_at = p_timestamp
    WHERE attempt_id = p_attempt_id;

  IF p_official THEN
    INSERT INTO public.challenge_attempts (
      user_id, band, day_key, week_key, month_key,
      score, correct, total, elapsed, official, created_at
    ) VALUES (
      p_user_id, p_band, p_day_key, p_week_key, p_month_key,
      p_correct, p_correct, p_total, p_elapsed, true, p_timestamp
    );

    INSERT INTO public.challenge_daily_claims(user_id, day_key, claimed_at)
      VALUES (p_user_id, p_day_key, p_timestamp)
      ON CONFLICT (user_id, day_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('status', 'submitted');
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_studyflow_challenge_attempt(
  uuid,uuid,bigint,text,text,text,text,integer,integer,integer,boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_studyflow_challenge_attempt(
  uuid,uuid,bigint,text,text,text,text,integer,integer,integer,boolean
) TO service_role;
