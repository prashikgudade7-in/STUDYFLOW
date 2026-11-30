# STUDYFLOW Deployment Readiness

Last repository review: 30 November 2026

## Current status

**Not approved for public production deployment yet.** The application runtime remains Node.js 20+ / Express 5 / SQLite. An initial Supabase/Postgres schema migration has now been applied to the connected Supabase project and committed under `supabase/migrations/`. This is database foundation work only: the application controllers, authentication, and runtime queries still use SQLite. A CI workflow has been added to run the test suite and dependency audit on Node.js 22 and 24; CI results must pass before a release is considered.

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

1. **Supabase runtime migration:** core Postgres tables and ownership policies are staged, but the app still imports `better-sqlite3` throughout its controllers/services. Replace SQLite reads/writes, migrate authentication to Supabase Auth, add private challenge RPC/Edge Function logic, migrate file storage where needed, and add integration tests. Existing SQLite account/data migration is not implemented. Do not claim that the app is running fully on Supabase.
2. **Student and child-user safeguards:** signup supports classes 7–12, but the application does not collect age or implement guardian verification/consent. Decide the intended eligibility with qualified counsel and implement the required safeguards before admitting minors in a public service.
3. **Legal/operator details:** the privacy and terms pages are explicitly drafts. Supply the operator identity, service address, privacy/support contact, grievance contact where applicable, retention schedule, request process, and obtain qualified legal review.
4. **AI provider approvals:** provider/category statuses are pending. Keep student prompts, images, and document content blocked until vendor terms, processing locations, retention/training settings, and user disclosures have been reviewed and approved.
5. **Production operations:** configure production secrets and origin, backups and restore tests, log retention/access, monitoring, incident response, and account recovery. Email verification and password reset are not implemented.
6. **Browser verification:** run full desktop/mobile, keyboard, screen-reader, upload, account lifecycle, and cross-browser checks. The existing test report says browser UI automation was not performed.

## Deployment architecture warning

The current SQLite database is stored at `data/studyflow.db` by default. A hosting platform with an ephemeral filesystem will lose this data on restart/redeploy. If temporarily deploying the SQLite version, it requires a persistent volume and a single application instance; this introduces platform-specific availability and backup constraints. Do not attach a persistent volume or expose the app publicly until the operator has accepted those trade-offs and tested backup restoration.

The preferred next engineering milestone is to replace the SQLite runtime with Supabase Auth and Postgres access, then add protected challenge execution and Supabase Storage as needed. Select a hosting platform only after the runtime migration and tests pass.

## Release gate

A release is ready for public deployment only when:

- [ ] CI passes on supported Node.js versions.
- [ ] Supabase runtime adapter replaces all SQLite persistence and authentication.
- [x] Initial Supabase/Postgres schema migration applied and committed.
- [ ] Private challenge operations and all remaining data flows migrated and tested.
- [ ] Database access/authorization tests pass for cross-user isolation.
- [ ] Student eligibility and guardian controls are implemented as required.
- [ ] Privacy notice, terms, retention and operational contacts are finalized and reviewed.
- [ ] AI processing remains blocked unless each provider/data category has documented approval.
- [ ] HTTPS, production origin, secrets, backups, restore, monitoring and incident procedures are verified.
- [ ] Browser and accessibility checks are completed.
- [ ] A production smoke test and rollback procedure are documented.
