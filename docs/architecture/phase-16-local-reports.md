# Phase 16 — Local reports and financial summaries

## Scope
- Add a dedicated Reports page matching the mobile reports experience.
- Read accounts and transactions directly from IndexedDB.
- Support current month, trailing three calendar months, and year-to-date summary periods.
- Show income, expenses, net cash flow, expense categories, and year-to-date monthly trends.
- Keep every currency separate.

## Cash-flow rules
- Only income and expense transactions are included; internal transfers are excluded.
- Linked loan proceeds, loan repayments, subscription payments, and savings contributions are included through their single linked transaction record.
- Soft-deleted transactions and transactions whose account is unavailable are excluded.
- Loan repayments are reported as the full cash outflow; principal and interest detail remains available in loan history.
- No FX conversion or cross-currency aggregation is performed.

## UI
- Reports is available as a dedicated navigation destination.
- Refresh and data-change events reload the local report.
- The refresh action is disabled while loading and is not nested inside a Tooltip, avoiding MUI's disabled-child Tooltip warning.
