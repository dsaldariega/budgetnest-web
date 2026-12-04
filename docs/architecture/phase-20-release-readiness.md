# Phase 20 — Release readiness and shared UI system

## Shared UI consistency
- MUI theme is the single source for palette, typography, shape, controls, dialogs, tables, and light/dark surfaces.
- Shared global CSS tokens define page gutters, content width, section rhythm, surface radius, and control radius.
- Standard page-header styling is applied to Accounts, Transactions, Budgets, Goals, Loans, Subscriptions, Recurring, Activity, Reports, and Settings through the shared `budgetnest-page-header` class. Dashboard retains its intentional overview/hero composition.
- Card content padding and outlined surface borders are normalized centrally through MUI theme overrides.
- Responsive header behavior is centralized; page actions stack on narrow screens.
- Disabled MUI Tooltip children must be wrapped in a non-disabled element (normally a span).

## Functional and architecture audit
- Financial feature pages use IndexedDB repositories for runtime data.
- Express and Supabase are not required for normal web app usage.
- Google Drive is an optional, user-initiated backup transport, not the runtime database or a live synchronization service.
- Device JSON backups and Google Drive backups use the portable BudgetNest JSON format. These files are not encrypted; users should store them securely.
- Google Drive backups are stored in a normal, user-visible BudgetNest folder in the user's My Drive. The app uses the `drive.file` scope and works with files it creates or files the user explicitly opens/selects.
- Drive restore targets web IndexedDB and is restricted to an empty workspace. Mobile SQLite restore is not claimed as complete parity.
- Existing legacy encrypted Drive backups are not automatically migrated or deleted.
- Recurring schedules do not generate transactions automatically; the user explicitly triggers generation.

## Validation
Run from the repository root on Windows PowerShell:
```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```
Then manually verify offline first launch, account/transaction CRUD and paired transfers, budgets and goal contributions, loan and subscription cashflow ledgers, recurring generation/deduplication, multi-currency reports, local exports, CSV import/export, Drive backup/restore on a fresh browser profile, light/dark/system themes, desktop/tablet/mobile widths, keyboard focus, disabled tooltips, and dialog scrolling.

## Release boundaries
- Tests/build must be run locally; source edits do not prove they pass.
- Visual verification requires running the app at desktop and mobile viewport sizes.
- Mobile SQLite backup restore requires its own adapter and validation before claiming full cross-platform backup parity.
- Google Drive backup is not live sync, automatic backup, or cross-platform synchronization.
