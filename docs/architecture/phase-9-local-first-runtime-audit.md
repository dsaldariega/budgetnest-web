# Phase 9 — Local-first runtime audit

**Audit date:** 2026-12-02  
**Reference implementation:** `dsaldariega/budgetnest-mobile` on `dev`  
**Audited target:** `dsaldariega/budgetnest-web` on `dev`  
**Scope:** Runtime data access and feature parity. This is an audit only; it does not change runtime behavior.

## Decision

The mobile app is the functional reference. The target web architecture is browser-local persistence with IndexedDB (Dexie), plus optional encrypted Google Drive backup/sync. Express and Supabase are not target runtime dependencies. The legacy backend is not required for new functionality; it is only relevant if a deliberate one-time import of existing server-held user data is still required.

Do not delete the legacy backend or Supabase code in this audit phase. First remove runtime dependencies in controlled feature phases, validate local behavior and backup/restore, and then remove obsolete infrastructure once no supported path references it.

## Executive findings

- The web app has a Dexie database and local repositories, but several screens still invoke API endpoints during first-load migration.
- The API helper falls back to an in-memory guest store when Supabase is not configured or there is no signed-in session. That store is not durable across reloads and is separate from IndexedDB.
- Dashboard notifications still load through API-shaped requests rather than the Dexie repositories.
- Authentication and the main Settings screen still depend on Supabase and backend endpoints.
- Accounts, transactions, budgets, goals, loans, and subscriptions have local read/write paths, but their migration/bootstrap and some actions remain mixed with the old API.
- The mobile app already has SQLite repositories for recurring rules, goal contributions, reports, settings, activity, loans, subscriptions, accounts, and transactions. Several of these behaviors are not yet exposed or equivalent in the web app.

## Feature-by-feature status

| Feature | Web implementation observed | Mobile reference | Audit result |
|---|---|---|---|
| Dashboard | App shell builds notifications by calling `/budgets`, `/goals`, and `/subscriptions` through `apiRequest`. | Dashboard reads local app data and summary/repository services. | **Not local-first yet.** Replace API requests with IndexedDB-backed selectors and local notification derivation. |
| Accounts | Reads Dexie after `ensureLocalFinancialData`; create, edit, and archive use local repository functions. Initial migration calls `/accounts`. Delete still calls `apiRequest DELETE /accounts/:id`, despite a local remove function being imported. | SQLite account repository includes balance calculation, archive, delete-impact inspection, and related-record cleanup. | **Partially local.** Remove remote bootstrap and API delete; implement safe local delete-impact/cascade semantics consistent with mobile. |
| Transactions | Reads/writes Dexie. Initial migration calls `/transactions` or `/accounts`. | SQLite transaction repository validates account/category references, handles paired transfers, history filtering, and soft-deletes transfer pairs together. | **Partially local.** Remove remote bootstrap and compare validation, category references, transfer integrity, and linked-transaction behavior. |
| Categories | Dexie category table exists; web transaction records currently store category text. Sync adapter resolves text to category IDs and fails on ambiguous/missing matches. | SQLite category IDs and repository validation are used by transactions, budgets, recurring rules, and subscriptions. | **Parity gap.** Establish local category CRUD/seed behavior and migrate web records to stable category references without losing existing names. |
| Budgets | Dexie CRUD exists; first load calls `/accounts` and `/budgets` to populate local data. | SQLite budget repository calculates period spending against local transactions and category/account references. | **Partially local.** Remove remote bootstrap; compare period boundaries, rollover, spending totals, and account/category validation. |
| Savings goals | Dexie CRUD exists; first load calls `/accounts` and `/goals`. Current web form edits an aggregate saved amount and explicitly says it does not create a transaction or affect account balance. | SQLite goal repository supports contributions, contribution history, linked cash-outflow transactions, archive, and delete impact. | **Partially local; material behavior gap.** Implement contribution records and their linked transaction/account effects using mobile rules. Do not fabricate historical contribution records from aggregate balances. |
| Loans | Dexie loans/payments CRUD and calculations exist; first load imports from `/loans` through API. | SQLite loan repository handles loan creation, linked cash inflow, payment allocation, repayment transactions, status, and deletion/recalculation. | **Partially local.** Remove remote bootstrap and compare all financial calculations, linked transactions, payment edits/deletes, and status transitions against mobile. |
| Subscriptions | Dexie subscriptions/payments CRUD exists; first load imports from `/subscriptions` through API. | SQLite repository handles billing cycles, payment history, linked expense transactions, next billing date updates, pause/resume, and payment deletion. | **Partially local.** Remove remote bootstrap and align billing-cycle and linked-transaction behavior. |
| Recurring rules | Dexie table and record type exist, but no recurring route/manager was found in the web app route/component inventory. | SQLite recurring repository supports create/update, activate/pause, delete, due generation, and duplicate-safe transaction creation. | **Missing web feature parity.** Add a web recurring-rules screen and generation workflow based on mobile behavior. |
| Activity | Local activity repository is used for display, but first load calls `/activity` to import history. | SQLite activity repository reads locally generated audit entries and supports date/entity filters and counts. | **Partially local.** Generate all new activity locally and remove remote bootstrap; decide explicitly whether legacy activity import is needed. |
| Settings | The active Settings manager uses Supabase auth/profile and backend profile, backup, and transaction-import endpoints. A local settings manager and Dexie settings table also exist, but are not the active route implementation observed in this audit. | SQLite settings repository stores theme and default currency locally; backup/restore is a local database workflow with optional Google account/Drive integration. | **Not local-first yet.** Replace active settings route with local preferences, local export/import, and optional encrypted Drive backup; remove profile/login requirement. |
| Reports | No dedicated web reports route was found in the audited route inventory. | Mobile has a reports screen and local report repository. | **Missing web feature parity.** Port report definitions/calculations using local transactions and account data. |
| Authentication | App shell restores Supabase session, exposes login/register/sign-out, and Settings gates features on login. | Mobile app does not require a BudgetNest account; Google authentication is optional for Drive backup. | **Target mismatch.** Remove mandatory Supabase auth from app shell and feature gates; keep optional Google connection only for backup. |
| Backup/restore | Current active Settings export/import calls backend endpoints; a Google Drive encrypted sync module exists separately. | Mobile backup/restore is local-first and Google Drive is optional transport. | **Not complete.** Make local full-data backup/restore authoritative, validate encrypted round trips, then wire optional Drive transport. |

## Confirmed legacy runtime references

- `frontend/src/components/app-shell.tsx`: Supabase session restoration/sign-out and API requests for dashboard notifications.
- `frontend/src/components/auth-form.tsx`: Supabase sign-up/sign-in and backend username login.
- `frontend/src/components/accounts-manager.tsx`: API-backed first-load import and API account deletion.
- `frontend/src/components/transactions-manager.tsx`: API-backed first-load import.
- `frontend/src/components/budgets-manager.tsx`: API-backed account/transaction/budget import.
- `frontend/src/components/goals-manager.tsx`: API-backed account/goal import.
- `frontend/src/components/loans-manager.tsx`: API-backed loan/payment import.
- `frontend/src/components/subscriptions-manager.tsx`: API-backed subscription/payment import.
- `frontend/src/components/activity-manager.tsx`: API-backed activity import.
- `frontend/src/components/settings-manager.tsx`: Supabase user/profile calls and backend profile, backup, and transaction-import endpoints.
- `frontend/src/lib/api.ts`: chooses between authenticated backend requests and `guestApiRequest`.
- `frontend/src/lib/guest-store.ts`: guest data is held in module-level in-memory arrays; it is not durable IndexedDB storage.
- `frontend/src/database/migration.ts`: each `ensureLocal*` migration calls a supplied remote loader before writing a one-time marker.

## Recommended migration order

1. **Phase 10 — Remove API bootstrap from core financial screens.** Make accounts and transactions fully IndexedDB-native; fix account deletion to use local data and mobile-equivalent integrity rules. Preserve any explicit legacy import only as a separate, user-triggered migration tool if required.
2. **Phase 11 — Local dashboard and activity.** Derive dashboard summaries/notifications and activity from IndexedDB; remove guest-store/API dependence.
3. **Phase 12 — Budget and goal parity.** Align budget calculations and implement savings-goal contributions plus linked transaction semantics.
4. **Phase 13 — Loan parity.** Port and test mobile loan rules, allocations, linked cashflow, and recalculation behavior.
5. **Phase 14 — Subscription and recurring parity.** Align subscription payment behavior and add recurring rules UI/generation.
6. **Phase 15 — Local settings, reports, and data tools.** Remove profile/login gating; port reports; implement local full-data export/import.
7. **Phase 16 — Optional Google Drive backup/sync integration.** Validate encrypted backup/restore, recovery, and conflict behavior before enabling automatic sync.
8. **Final decommission phase.** Search for remaining API/Supabase imports and environment variables, remove obsolete runtime packages/routes/backend only after all web features and backup/restore pass regression checks.

## Validation required per migration phase

- Compare web behavior and calculations with the mobile repository/domain behavior for the same fixture data.
- Add tests for create, read, update, delete, archived/paused/completed states, invalid references, and linked records.
- Test reload persistence (close/reopen browser) to prove data is in IndexedDB, not module memory.
- Test account deletion impact and referential integrity.
- Test transfer pairs and generated/linked transactions are not double-counted.
- Run root scripts: `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test`, and `npm.cmd run build`.
- Do not enable live sync or remove legacy infrastructure until local data integrity and backup/restore are verified.

## Files reviewed

Web: `frontend/src/database/local-database.ts`, `frontend/src/database/repository.ts`, `frontend/src/database/migration.ts`, the accounts/transactions/budgets/goals/loans/subscriptions/activity/settings/auth managers, `frontend/src/components/app-shell.tsx`, `frontend/src/lib/api.ts`, `frontend/src/lib/guest-store.ts`, and `frontend/src/proxy.ts`.

Mobile: SQLite account, transaction, budget, goal, loan, subscription, recurring, activity, and settings repositories, plus the existing local database/domain architecture.
