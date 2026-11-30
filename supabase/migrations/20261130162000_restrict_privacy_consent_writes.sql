-- Consent evidence is written only by the trusted server after an explicit user action.
-- Authenticated users may read their own consent, but cannot forge or backdate consent rows.
DROP POLICY IF EXISTS privacy_consents_insert_own ON public.privacy_consents;
REVOKE INSERT, UPDATE, DELETE ON public.privacy_consents FROM anon, authenticated;
GRANT SELECT ON public.privacy_consents TO authenticated;
