# Phase 8.5–8.8: Complete cross-platform export coverage

Adds read-only complete snapshot wrappers for all 13 canonical collections: accounts, categories, recurring_rules, transactions, budgets, savings_goals, goal_contributions, loans, loan_payments, subscriptions, subscription_payments, activity_logs, and app_settings.

## Safeguards
- No import, merge, writes, or live synchronization.
- Monetary values remain integer minor units.
- Web loan monthly percentage converts to basis points only when exact.
- Missing linked records and invalid references fail export.
- Mobile payment/activity/settings rows without independent update timestamps use created_at as updatedAt; this is an explicit schema limitation.
- Mobile custom subscription billing cycles are preserved; no schedule is inferred.
- Activity metadata and setting values are parsed as JSON where possible and otherwise retained as source strings.
- Mobile records whose nullable account reference is absent fail closed because currency cannot be established.

## Validation status
Focused tests are added but have not been executed in this GitHub-only workflow. This phase does not enable imports or Drive synchronization.
