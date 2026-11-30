# STUDYFLOW Deployment Readiness

Last repository review: 30 November 2026

## Current status

**Not approved for public production deployment yet.** The `feature/supabase-runtime-migration` branch now contains a selectable Supabase runtime, Supabase Auth cookie/session handling, PostgREST-backed profile/data/consent/notification/challenge controllers, and additive schema migrations. The legacy SQLite runtime remains the default. The Supabase runtime CI has passed on Node.js 22 and 24 (automated tests and dependency audit). A live end-to-end smoke test has not yet been run, and existing SQLite account/data import is not implemented. Do not merge or deploy the Supabase runtime until live integration checks and the remaining release gates pass.

## Verified implementation

- Express 5 application with a static HTML/CSS/JavaScript frontend.
- SQLite persistence through `better-sqlite3`; schema is created at application startup.
- Passwords use salted PBKDF2-HMAC-SHA256; session tokens are stored as hashes.
- HttpOnly, SameSite=Lax cookies; Secure is enabled for HTTPS origins.
- Mutating API requests are checked against `APP_ORIGIN`.
- Login, signup, and AI endpoints have rate limits.
- `GET /api/healthz` checks database connectivity.
- Automated tests are present under `tests/`.
- AI student-content processing is intentionally blocked while provider/category approval remains pending.

## Release blockers

1. **Supabase runtime verification:** CI passed on Node.js 22 and 24, including automated tests and dependency audit. Still required: live Auth signup/confirmation/login/refresh/logout tests, CRUD tests for every endpoint, cross-user isolation tests, challenge concurrency/replay tests, and production config verification. Existing SQLite account/data migration is not implemented. PBKDF2 hashes cannot be copied directly into Supabase Auth; use a verified password-reset/re-registration process and a separate tested data import.
2. **Student and child-user safeguards:** signup supports classes 7–12, but the application does not collect age or implement guardian verification/consent. Decide the intended eligibility with qualified counsel and implement the required safeguards before admitting minors in a public service.
3. **Legal/operator details:** the privacy and terms pages are explicitly drafts. Supply the operator identity, service address, privacy/support contact, grievance contact where applicable, retention schedule, request process, and obtain qualified legal review.
4. **AI provider approvals:** provider/category statuses are pending. Keep student prompts, images, and document content blocked until vendor terms, processing locations, retention/training settings, and user disclosures have been reviewed and approved.
5. **Production operations:** configure production secrets and origin, backups and restore tests, log retention/access, monitoring, incident response, and account recovery. Email verification and password reset are not implemented.
6. **Browser verification:** run full desktop/mobile, keyboard, screen-reader, upload, account lifecycle, and cross-browser checks. The existing test report says browser UI automation was not performed.

## Deployment architecture warning

The current SQLite database is stored at `data/studyflow.db` by default. A hosting platform with an ephemeral filesystem will lose this data on restart/redeploy. If temporarily deploying the SQLite version, it requires a persistent volume and a single application instance; this introduces platform-specific availability and backup constraints. Do not attach a persistent volume or expose the app publicly until the operator has accepted those trade-offs and tested backup restoration.

The next engineering milestone is to run CI and complete authenticated Supabase integration tests. After that, implement a verified SQLite export/import for user data, complete password recovery, and move profile photos to Supabase Storage if retaining uploads.

## Release gate

A release is ready for public deployment only when:

- [x] CI passes on Node.js 22 and 24, including automated tests and dependency audit.
- [ ] Live Supabase Auth, CRUD, cross-user isolation, and challenge integration tests pass.
- [x] Initial Supabase/Postgres schema migrations applied and committed.
- [x] Supabase Auth, profile, study-record, consent, notification and challenge route implementations added on feature branch.
- [ ] Existing SQLite account/data import strategy implemented and verified.
- [ ] Password recovery and email-confirmation UX completed.
- [ ] Supabase Storage migration for profile images evaluated and tested.
- [ ] Database access/authorization tests pass for cross-user isolation.
- [ ] Student eligibility and guardian controls are implemented as required.
- [ ] Privacy notice, terms, retention and operational contacts are finalized and reviewed.
- [ ] AI processing remains blocked unless each provider/data category has documented approval.
- [ ] HTTPS, production origin, secrets, backups, restore, monitoring and incident procedures are verified.
- [ ] Browser and accessibility checks are completed.
- [ ] A production smoke test and rollback procedure are documented.


## Supabase security note

The original `private.challenge_sessions` table still appears in Supabase's security advisor as RLS-disabled. The `private` schema has been revoked from `PUBLIC`, `anon`, and `authenticated`, and the new runtime uses a separate `public.challenge_sessions` table with RLS enabled and no client-role grants. The advisor warning on the old private table remains unresolved; do not expose that schema or grant client access. Review its lifecycle and decide a safe cleanup migration only after confirming no data depends on it.

The server-only `SUPABASE_SECRET_KEY` must remain in hosting secrets. It must never be added to browser code, checked into Git, or placed in a `NEXT_PUBLIC_*`/client-visible variable.
