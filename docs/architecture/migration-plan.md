# Web Migration and Cleanup Plan

## Current state
BudgetNest is being migrated to local-first storage. The current 'dev' branch now uses IndexedDB/Dexie for the primary web financial workflows. Supabase and the Express API remain in the repository as compatibility services and as the first-run source for importing existing signed-in data.

The web application still contains:
- Next.js frontend with legacy Supabase authentication/session support.
- Express API and Supabase-backed routes retained for migration, feedback, and rollback compatibility.
- Versioned Supabase SQL migration history, which must remain intact.
- A legacy in-memory guest API adapter. New financial CRUD paths should use IndexedDB; do not add new financial writes to this adapter.
- A local database with accounts, transactions, budgets, goals, loans, loan payments, subscriptions, subscription payments, activity, settings, sync journal, conflicts, and guest-state tables.

This status is based on source inspection of 'dev'. A successful TypeScript build, browser migration, and full runtime regression run have not yet been confirmed for the rebuilt Phase 6 changes.

## Supabase/API removal inventory
Do not delete these until each replacement has shipped and passed migration tests.

| Existing area | Current responsibility | Target replacement |
| --- | --- | --- |
| frontend/src/lib/supabase/* | Legacy browser/server auth and session clients | Remove after auth/session dependencies are removed |
| frontend/src/proxy.ts | Session refresh / protected routing | Replace with local-first routing and optional Google connection state |
| frontend/src/lib/api.ts | First-run remote hydration, legacy API and feedback calls | Local use cases and repositories after migration/feedback parity |
| backend/src/routes/accounts.ts | Legacy account source | IndexedDB repository/use cases |
| backend/src/routes/transactions.ts | Legacy transactions and paired transfers | Shared domain + IndexedDB transaction repository |
| backend/src/routes/budgets.ts | Legacy budget source | IndexedDB repository/use cases |
| backend/src/routes/goals.ts | Legacy goal source | IndexedDB repository/use cases |
| backend/src/routes/loans.ts | Legacy loan source | IndexedDB repository/use cases |
| backend/src/routes/subscriptions.ts | Legacy recurring source | IndexedDB repository/use cases |
| backend/src/routes/activity.ts | Legacy activity source | Local activity repository |
| backend/src/routes/settings.ts | Legacy profile/export/import | Local settings and portable backup/restore |
| backend/src/routes/auth.ts | Legacy BudgetNest registration/login | Remove mandatory app auth; Google OAuth remains optional for Drive only |
| backend/src/routes/feedback.ts | Feedback submission | Decide separately; feedback must never include financial data |
| supabase/migrations/* | Historical schema and deployed migration history | Retain for provenance and data export; do not delete as ordinary cleanup |

## Data migration safeguards
1. Export existing user data through an authenticated, owner-scoped path while the current system is available.
2. Preserve UUIDs and foreign-key relationships.
3. Normalize amounts into integer minor units only through a separately verified domain migration; do not silently change currency semantics.
4. Map web account types explicitly; never silently discard unsupported types.
5. Preserve paired transfer groups and directions.
6. Preserve loan terms, payment dates, principal/interest allocation, and status.
7. Preserve subscription billing cadence and payment history.
8. Preserve goal balances and contribution history without double-counting.
9. Reconcile record counts, account balances, and cash-flow totals before switching a user to local storage.
10. Keep original Supabase data untouched until the user verifies the local import and a rollback window has passed.

Every entity migration is marker-protected and transactional. A failed migration must not set its completion marker. Remote data remains unchanged.

## Phase-by-phase status

### Phase 0 — Architecture and source audit
- [x] Approve local-first IndexedDB (web) and SQLite (mobile) direction.
- [x] Approve optional user-owned Google Drive as encrypted transport, not a database.
- [x] Define no mandatory BudgetNest login for ordinary local use.
- [x] Define explicit financial conflict handling and recovery requirements.

### Phase 1 — Web persistence foundation
- [x] Dexie database, common record metadata, tombstones, and sync-related tables exist in the source tree.
- [x] Domain/database/features ownership boundaries exist.
- [x] Foundation changes are included with the Accounts/Transactions migration commit; the standalone Phase 1 commit is not an ancestor of current 'dev' history.
- [ ] Complete local persistence, migration, and financial parity verification.

### Phase 2 — Accounts and Transactions
- [x] UI reads and writes local accounts and transactions.
- [x] Transfers are stored as paired local records.
- [ ] Verify all account balance and transfer invariants in browser tests.

### Phase 3 — Budgets and Goals
- [x] The original phase commit is present.
- [x] A subsequent restore commit repaired the application tree after the original phase removed tracked files.
- [x] Final local-first Budgets/Goals UI migration is completed in Phase 6 below.
- [ ] Verify period boundaries, goal validation, and migration parity.

### Phase 4 — Loans and Loan Payments
- [x] Local loan and payment repositories and UI workflows exist.
- [x] Schema indexes now match persisted snake_case relationship fields.
- [x] The missing loan rounding-helper import is corrected.
- [ ] Verify all loan allocation, recalculation, and deletion cases with runtime tests.

### Phase 5 — Subscriptions and Recurring Payments
- [x] Local subscription and payment repositories and UI workflows exist.
- [x] Schema indexes now match persisted snake_case relationship fields.
- [ ] Verify billing date advancement and payment-history rollback with runtime tests.

### Phase 6 — Budgets, Goals, Activity, Settings, and Dashboard
- [x] Budgets and Goals now use local repositories after one-time remote hydration.
- [x] Activity history is migrated to and displayed from IndexedDB.
- [x] Local activity events are recorded for local financial mutations.
- [x] Dashboard reads local financial collections.
- [x] Settings stores preferences locally and supports CSV transaction import/export.
- [x] CSV import validates rows and skips duplicates; paired transfers are excluded to prevent broken transfer reconstruction.
- [x] Offline-first startup skips legacy hydration when no API URL is configured.
- [ ] Run the new npm run test:local, frontend lint, and production build in a local Node environment.
- [ ] Verify first-run migration from a real authenticated Supabase account and a guest session.

### Phase 7 — Encrypted Google Drive Backup and Sync
- [x] Implement the web encrypted backup envelope and key wrapping (AES-256-GCM, PBKDF2, independent passphrase/recovery wrappers).
- [x] Add passphrase unlock and downloadable recovery key for the web client.
- [x] Add Google OAuth and user-owned Drive app-data transport for the web client.
- [x] Add manual sync, active-page automatic checks, tombstone-preserving snapshots, and conservative conflict detection; per-field conflict resolution and a durable operation journal remain pending.
- [ ] Verify restore, recovery, multi-device conflict handling, and security behavior with runtime and two-device tests.

## Known remaining gaps
- Phase 7 web encrypted backup/sync implementation is now present; runtime, OAuth, recovery, two-device, and security verification remain pending.
- Google Drive OAuth and encrypted web upload/download are implemented; mobile parity, per-field conflict resolution, recovery E2E, and cross-device verification remain pending.
- Supabase/API code is intentionally retained for first-run migration, legacy authentication, and feedback.
- The legacy guest API adapter remains in the repository for compatibility; local financial CRUD must not fall back to volatile guest writes.
- Mobile SQLite parity, a shared cross-platform domain package, and cross-platform end-to-end tests remain pending.
- The new Phase 6 tests have been added but have not been executed in this environment.

## Cleanup policy
Safe cleanup is limited to confirmed unused code after import/call-site analysis and passing tests. Do not delete:
- Supabase migration history before migration is verified;
- API routes before local replacements cover all callers and migration is verified;
- guest-mode files before their compatibility role is resolved;
- environment examples until all required external services are removed;
- tests, fixtures, assets, or docs merely because a folder appears old.

Generated node_modules, .next, Expo export directories, and local environment files remain ignored runtime/build artifacts, not source files to commit.
