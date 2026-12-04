# Phase 14 — Local recurring income and expense schedules

Recurring rules and generated transactions are stored in IndexedDB. No API, Express, Supabase, or background scheduler is used.

The workflow follows the mobile app: create a weekly, monthly, or yearly rule with an interval from 1 to 120, start date, optional end date, account, category, type, and amount. Rules can be paused, resumed, edited, or deleted. Users explicitly generate all due occurrences through a selected date (defaulting to today).

Generation is idempotent: each occurrence uses the deterministic transaction ID `recurring-<rule-id>-<date>`. Existing IDs, including deleted tombstones, are never recreated. Generated transactions remain in history when a rule is deleted. Completing an end-dated rule automatically pauses it.

Generated entries affect account balances, cash flow, dashboard totals, and budgets. They are hidden from the manually managed Transactions list and must be changed through the recurring workflow where applicable. Generation is transactional across rules and transactions; any invalid linked account/category aborts the operation.

The web recurrence cadence is aligned with mobile's weekly/monthly/yearly options. Monthly and yearly dates clamp to the last valid day of the target month while remaining anchored to the original start date (e.g. Jan 31 → Feb 28/29 → Mar 31).
