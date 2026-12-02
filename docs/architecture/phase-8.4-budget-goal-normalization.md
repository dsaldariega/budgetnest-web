# Phase 8.4 — Budget and savings-goal normalization

Budgets are canonicalized with stable IDs, account/category IDs, period, start/end dates, integer minor-unit limit, rollover flag and currency. Web category names must resolve to exactly one expense category. Mobile IDs are preserved. Web currently has no rollover setting, so its canonical export explicitly uses false; mobile preserves its configured flag.

Savings goals preserve stable IDs, account, target, current aggregate balance, target date and lifecycle status. Mobile computes current balance as legacy baseline plus non-deleted contribution records. Goal contributions are exported separately with their own IDs and timestamps. A web aggregate balance is preserved as-is; no contribution history is inferred or fabricated from it.

The canonical currentAmountMinor is a point-in-time aggregate. It must not be added to contribution rows again during import. Import must reconcile the aggregate and history deliberately. Web statuses (active/completed/paused) and mobile archived/active state are not perfectly equivalent; the canonical status field preserves the source value rather than pretending they are interchangeable.

Budget and goal amounts are converted using the linked account currency exponent and rejected if precision would be lost. Snapshots require account dependencies; budgets also require categories. This phase adds export normalization only: no import, conflict resolution, or live sync.
