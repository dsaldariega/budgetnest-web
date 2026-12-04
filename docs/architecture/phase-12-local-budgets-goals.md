# Phase 12 — Local budgets and savings goals

Budgets and savings goals now run entirely from IndexedDB in the web app. Their screens no longer bootstrap from the Express API or require Supabase.

## Budgets
- Create, edit, filter, and delete budgets using local records.
- Budget spend is derived from non-deleted expense transactions matching the selected account and category inside the active weekly, monthly, yearly, or custom window.
- Budgets are tracking rules only; creating or editing one does not change an account balance.
- New and updated budgets validate account availability, amount, category, and date-range requirements.

## Savings goals
- Goal records preserve their existing starting balance as a legacy baseline.
- Contributions are separate records in `goal_contributions`; progress is the baseline plus all non-deleted contributions.
- Recording a contribution atomically creates a linked expense transaction against the goal's account, so balances and cash-flow reporting reflect the movement.
- Contribution removal and goal deletion tombstone linked transactions and contribution records together.
- The linked account cannot be changed after contributions exist.
- Goal contributions and goal changes are written to the local activity log.

## Boundaries
No Express, Supabase, authentication, or cloud request is used by the Budgets or Savings Goals screens. Cross-device backup remains a later phase.
