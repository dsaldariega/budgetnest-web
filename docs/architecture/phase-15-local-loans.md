# Phase 15 — Local-first loans and payment ledger

The Loans screen reads and writes only the browser's IndexedDB repositories. Its runtime no longer bootstraps loan data from Express or Supabase.

## Behavior

- Loans and repayment history persist locally and remain available offline.
- Loan categories match mobile: Personal / Cash, Car / Auto, Housing / Mortgage, and Other.
- Personal / Cash and Other create a linked income transaction for the original principal. Car / Auto and Housing / Mortgage financing do not create a cash inflow.
- Each repayment creates a linked expense transaction on the loan's linked account. Linked transactions affect account balances, dashboard cash flow, budgets, and reports, but are hidden from the manually managed Transactions list.
- Loan deletion tombstones the loan, payment history, principal inflow, and linked repayment expenses together.
- Payment deletion tombstones its linked expense and recalculates subsequent payment allocations and loan status.
- Once payments exist, principal, interest terms, term, start date, linked account, and category cannot be changed. Descriptive fields and due date remain editable.
- Existing IndexedDB loan records receive the personal_cash category during the v6 migration. The migration also backfills missing principal inflows and repayment expenses for existing local loans without duplicating existing linked transactions.
- Existing reducing-balance support is retained for compatibility with web loan records; the current mobile creation flow uses flat-rate interest.

The sync snapshot adapter now includes the loan category. No server, API, Express, Supabase, or mandatory account is required for this workflow.
