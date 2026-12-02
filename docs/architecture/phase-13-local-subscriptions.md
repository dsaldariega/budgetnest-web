# Phase 13 — Local subscriptions and payment ledger

Subscriptions and their payment history now run entirely from IndexedDB. The subscriptions screen no longer bootstraps from the Express API.

## Subscription behavior
- Create, edit, pause, resume, search, and filter subscriptions locally.
- Validate positive amounts, real date-only values, and an available linked account.
- Keep the linked account and category stable after payment history exists.
- Preserve weekly, monthly, quarterly, and yearly billing cadence, including month-end clamping.

## Payment behavior
- Recording a payment creates a subscription payment history row and a linked expense transaction in one IndexedDB transaction.
- The expense is posted to the linked account and category using the scheduled billing date, matching mobile behavior.
- The next billing date advances by one billing cycle.
- Removing a payment tombstones both the payment and linked expense. The billing date rolls back only when removing the immediately preceding processed cycle.
- Deleting a subscription tombstones its payment history and all linked expense transactions.
- Paused subscriptions cannot accept payments.

## Ledger visibility
Linked subscription expenses are included in account balances, cash flow, budgets, and dashboard calculations. They remain hidden from the ordinary manual Transactions list to avoid exposing system-generated payment rows as independently editable transactions.

## Boundaries
No Express or Supabase request is used by the Subscriptions screen. Subscription data and payment history remain local. Recurring income/expense schedules are a separate workflow and will be migrated in a subsequent phase.
