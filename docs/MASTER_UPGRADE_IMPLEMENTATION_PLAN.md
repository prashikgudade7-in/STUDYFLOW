# STUDYFLOW Upgrade — Repository Inspection and Implementation Plan

**Target branch:** `feature/supabase-runtime-migration`  
**Target PR:** #1 (draft)  
**Status:** Planning baseline created; implementation proceeds in gated phases.  
**Rule:** The default branch is not modified directly. All changes are committed to the feature branch for review.

## 1. Repository inspection

The existing application is an Express 5 + static HTML/CSS/vanilla JavaScript application. The feature branch contains a selectable Supabase runtime, Supabase Auth cookie/session handling, PostgREST-backed profile/data/consent/notification/challenge services, SQL migrations, and automated tests. SQLite remains the default runtime. The existing UI is a single-page application in `public/index.html`, `public/app.js`, and `public/styles.css`.

The current Supabase migration is intentionally incomplete for production. It does not yet provide a verified SQLite import, complete password recovery, profile-photo Storage migration, or full browser-level end-to-end coverage. Existing project data must not be deleted or silently replaced.

## 2. Implementation phases

### Phase 0 — Baseline and safeguards
- Preserve current default branch and all existing functionality.
- Keep changes on the migration feature branch and use additive SQL migrations.
- Capture the current tests/CI state and maintain an auditable implementation report.
- Treat screenshots referenced in the brief as unavailable until supplied; do not guess exact visual details.

### Phase 1 — Brand, navigation, and UI foundation
- Standardize visible product branding to **STUDYFLOW** (including document title, metadata, auth, navigation, settings, footer, and visible notices).
- Remove only the CURRENT STREAK three-dot affordance; retain unrelated streak functionality.
- Separate AI ASSISTANT and DICTIONARY into independent navigation/pages while retaining existing learning features.
- Improve settings action spacing, hover/focus states, and responsive behavior.
- Apply the requested profile-banner gradient and pencil/notepad visuals only after locating the existing components; preserve the existing visual system.

### Phase 2 — Supabase schema and data services
- Inspect existing tables, constraints, indexes, RLS, and route contracts before adding schema.
- Add only missing entities and constraints for notes, timetable activity completion, academic/institution metadata, holidays, and future donation/advertisement configuration.
- Use owner-scoped RLS and server-side authorization. Never grant administrator rights from client-controlled profile fields.
- Add integration tests for owner isolation and data integrity.
- Keep donation/payment/advertising integrations in a disabled/configuration-required state until a provider and verified credentials are supplied.

### Phase 3 — Study records, timetable, calendar, and notes
- Enforce the two-minute minimum using server-recorded start/end timestamps; client timer values are informational only.
- Make session submission idempotent and resilient to refresh/network retries.
- Implement timetable statuses and server-backed completion records with accurate progress calculations.
- Enforce past-date restrictions on both client and server while permitting note edits on past dates.
- Add owner-only, cross-device Supabase notepad CRUD with safe autosave behavior.
- Verify dashboard metrics derive from persisted records.

### Phase 4 — Challenges, notifications, and education profiles
- Verify daily challenge assignment, group consistency, timezone behavior, replay protection, and concurrency.
- Unify notification creation and preference handling.
- Expand academic levels/fields and institution labels with level-dependent validation and migrations.
- Add editable holiday data, distinguishing official national holidays from observances and using Asia/Kolkata date handling.

### Phase 5 — Focus assistance and AI
- Keep camera use opt-in, visible, immediately stoppable, and local/on-device where feasible.
- Do not add face recognition, identity inference, psychological/medical judgments, or webcam upload/retention.
- Preserve manual focus mode.
- Keep student-content AI requests blocked until provider terms, data handling, retention, age suitability, and required approvals are reviewed.

### Phase 6 — Donations, advertisements, and administration
- Build administrator-configurable structures without invented bank details, QR codes, payment states, or ad completions.
- Verify payment events server-side using an approved gateway and signed webhooks before recording donations.
- Show only verified donations in history/leaderboards; support privacy/anonymous settings.
- Ads must never gate core learning access and must respect provider rules and age restrictions.
- Enforce admin roles using trusted server-side claims/database authorization, never frontend flags.

### Phase 7 — Data migration and production readiness
- Implement a documented SQLite export/import with deterministic mapping, validation, reconciliation, and restore testing.
- Do not migrate PBKDF2 password hashes as Supabase Auth passwords; require a safe account recovery/re-registration path.
- Complete password recovery, Storage evaluation, backups/restore, monitoring, HTTPS, secret configuration, incident response, and rollback plan.
- Complete browser, accessibility, mobile, and security testing before production approval.

## 3. Required external inputs / blockers

- The three visual reference screenshots mentioned in the brief are not present in the repository inspection context.
- Bank details and official donation QR are intentionally not available; no payment configuration will be fabricated.
- Payment gateway and advertising provider selection/credentials are required before live transactions or ads can be enabled.
- AI provider approval and policy review are required before sending student content to external AI services.
- Public use by minors requires a documented eligibility, privacy, and guardian-consent decision with qualified legal review. The current signup flow includes school classes 7–12 and does not yet implement age/guardian verification.
- Production operator identity, support/privacy contacts, retention schedule, and final legal notices are required.

## 4. Verification and reporting rules

Every phase must record:
- Files and migrations changed.
- Tests actually run and their exact result.
- PASS / FAIL / NOT TESTED / BLOCKED status.
- Any external setup still required.

A feature is not marked PASS merely because code was committed. Live integrations, browser behavior, payments, ads, camera behavior, and production deployment remain NOT TESTED until exercised in their real environment.

## 5. Current release position

**NOT APPROVED FOR PUBLIC PRODUCTION DEPLOYMENT.** The existing migration branch is a development baseline. Keep PR #1 in draft until the required implementation, integration tests, privacy safeguards, and data-migration gates have been completed.
