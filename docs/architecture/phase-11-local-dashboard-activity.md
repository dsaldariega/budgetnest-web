# Phase 11 — Local dashboard and activity runtime

## Scope
The dashboard, activity log, and global notification center now read financial data exclusively from the browser's IndexedDB repositories.

## Changes
- Removed dashboard bootstrap requests to Express for accounts, transactions, budgets, goals, and subscriptions.
- Removed Supabase session lookup and auth-change reload handling from the dashboard data loader.
- Removed the server-backed administrator feedback panel from the dashboard; feedback administration is not part of the offline financial workspace.
- Activity history now reads only local IndexedDB activity records and no longer attempts a remote activity import.
- Global budget, goal, and subscription notifications are derived from local IndexedDB accounts, budgets, goals, subscriptions, and transactions.
- Dashboard and notifications refresh on the existing `budgetnest:data-changed` event.

## Architecture
No Express or Supabase dependency is used by these dashboard/activity runtime paths. This phase does not yet remove the app-wide authentication shell, feedback submission workflow, or legacy migration utilities used by other screens; those are separate migration work and will be removed when their replacement behavior is ready.

## Validation
Automated checks are expected to be run from the repository root using the existing root scripts. No build or test result is claimed by this commit.
