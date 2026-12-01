# Web Migration and Cleanup Plan

## Current state
The web repository currently contains:
- Next.js frontend using Supabase browser/server clients for authentication/session behavior.
- Express API using Supabase for accounts, transactions, budgets, goals, loans, subscriptions, settings, and activity.
- Supabase SQL migrations defining ownership, RLS, transfer constraints, loan/payment tracking, subscription/payment tracking, profiles, and feedback.
- An in-memory guest store that differs from authenticated behavior and is not durable across reloads.
- No dedicated recurring-management or reports route in the inspected web route tree, while mobile has both.

This inventory is based on source review of the dev branch. It does not prove the live production database matches every migration or that every runtime path has been exercised.

## Supabase/API removal inventory
Do not delete these until each replacement has shipped and passed migration tests.

| Existing area | Current responsibility | Target replacement |
| --- | --- | --- |
| frontend/src/lib/supabase/* | Browser/server auth and session clients | Remove after auth/session dependencies are removed |
| frontend/src/proxy.ts | Session refresh / protected routing | Replace with local-first routing and optional Google connection state |
| frontend/src/lib/api.ts | API calls and Supabase bearer token handling | Local use cases and repositories |
| backend/src/routes/accounts.ts | Account CRUD | IndexedDB repository/use cases |
| backend/src/routes/transactions.ts | Transactions and paired transfers | Shared domain + IndexedDB transaction repository |
| backend/src/routes/budgets.ts | Budget CRUD and calculations | Shared domain + local repository |
| backend/src/routes/goals.ts | Goals and contributions | Shared domain + local repository |
| backend/src/routes/loans.ts | Loan and payment workflows | Shared domain + local repository |
| backend/src/routes/subscriptions.ts | Subscriptions and payment history | Shared domain + local repository |
| backend/src/routes/activity.ts | Activity history | Local activity repository |
| backend/src/routes/settings.ts | Profile/preferences/export/import | Local settings and portable backup/CSV services |
| backend/src/routes/auth.ts | BudgetNest registration/login | Remove mandatory app auth; Google OAuth remains optional for Drive only |
| backend/src/routes/feedback.ts | Feedback submission | Decide separately; use a privacy-conscious opt-in feedback destination, never financial data |
| supabase/migrations/* | Historical schema and deployed migration history | Retain for provenance and data export; do not delete as ordinary cleanup |

## Data migration safeguards
1. Export existing user data through an authenticated, owner-scoped path while the current system is available.
2. Preserve UUIDs and foreign-key relationships.
3. Normalize amounts into integer minor units without changing currency semantics.
4. Map web account types explicitly; never silently discard unsupported types.
5. Preserve paired transfer groups and directions.
6. Preserve loan terms, payment dates, principal/interest allocation, and status.
7. Preserve subscription billing cadence and payment history.
8. Preserve goal balances and contribution history without double-counting.
9. Reconcile record counts, account balances, and cash-flow totals before switching a user to local storage.
10. Keep original Supabase data untouched until the user verifies the local import and a rollback window has passed.

Export/import must be all-or-nothing per user. A partial import must not be presented as complete.

## Known parity gaps from source review
- Web has no dedicated recurring-management or reports route in the inspected page tree.
- Guest data is volatile and has materially weaker validation than authenticated API behavior.
- Guest loan and subscription date/payment logic diverges from authenticated backend behavior.
- Loan and subscription payment histories are separate tables in the web data model; mobile's linked cash-flow design must be reconciled deliberately, not by blindly copying rows.
- Current web backup export is a server-side JSON export with user identity and no reviewed restore path, encryption, or portable identity-remapping flow.
- Feedback is non-financial and requires a separate decision before removing the Express backend entirely.

## Cleanup policy
Safe cleanup is limited to confirmed unused code after import/call-site analysis and passing tests. Do not delete:
- Supabase migration history before migration is verified;
- API routes before local replacements cover all callers;
- guest-mode files before their migration/compatibility role is resolved;
- environment examples until all required external services are removed;
- tests, fixtures, assets, or docs merely because a folder appears old.

Generated node_modules, .next, Expo export directories, and local environment files remain ignored runtime/build artifacts, not source files to commit.


## Migration execution status

### Phase 1 — Web local persistence foundation (started)
- [x] Add Dexie as the IndexedDB adapter for the web application.
- [x] Define a versioned local database with tables for current financial entities.
- [x] Define common record metadata, sync change journal, tombstones, and conflict records.
- [x] Establish domain/, database/, and features/ ownership boundaries.
- [x] Add feature repositories and transactional use cases for accounts and transactions.
- [ ] Add import/export migration from the current guest/API data contracts.
- [x] Switch Accounts and Transactions UI workflows to local repositories after one-time remote hydration.
- [ ] Verify financial parity before retiring backend routes.

The database foundation is intentionally not wired into the UI yet. Existing API and Supabase behavior remains the compatibility path until each feature has a tested local replacement and a verified data migration.
