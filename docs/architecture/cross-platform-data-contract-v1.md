# BudgetNest Cross-Platform Data Contract — v1

## Purpose and compatibility boundary

This is the portable logical contract shared by BudgetNest Web (IndexedDB/Dexie) and BudgetNest Mobile (SQLite). It is not either platform's physical database schema. Platform adapters MUST map their local records to this contract before encryption, export, merge, or restore.

- Protocol version: `1`
- Snapshot schema version: `1`
- Snapshot format: `budgetnest.sync-snapshot`
- Encrypted transport envelope remains independently versioned as `budgetnest.encrypted-backup` v1. Do not conflate envelope version, protocol version, snapshot schema version, or a local database migration version.
- IDs are stable UUID strings across devices. Never regenerate an ID while adapting or restoring a record.
- Timestamps are ISO-8601 UTC instants. Date-only business fields (budget periods, due dates, billing dates) remain `YYYY-MM-DD` and must not be timezone-shifted.
- Money is a non-negative safe integer in currency minor units. Every monetary record carries an ISO 4217 currency code or inherits it from its owning account under an explicitly documented rule. The adapter must use the currency exponent (PHP = 2) and must not serialize binary floating-point amounts.
- Deletes are represented by `deletedAt` tombstones. Adapters must preserve tombstones during sync and must not physically purge records until a future retention/compaction protocol is specified.
- Canonical serialization sorts collection names, records by ID, and object keys. This is required for deterministic hashes and equality checks.

## Portable collection names

The contract uses the existing mobile SQLite/backup table vocabulary to minimize mobile migration churn:

| Contract collection | Meaning | Web local source | Mobile SQLite source |
| --- | --- | --- | --- |
| accounts | Financial accounts | accounts | accounts |
| categories | Income/expense categories | category fields/settings (adapter required) | categories |
| recurring_rules | Recurring income/expense schedules | not yet a first-class local collection | recurring_rules |
| transactions | Income, expense, and paired transfer entries | transactions | transactions |
| budgets | Budget plans | budgets | budgets |
| savings_goals | Goal definitions | goals | savings_goals |
| goal_contributions | Goal contribution history | currently represented by goal current amount (lossless adapter required before sync) | goal_contributions |
| subscriptions | Recurring subscription definitions | subscriptions | subscriptions |
| subscription_payments | Subscription payment history | subscriptionPayments | subscription_payments |
| loans | Loan definitions | loans | loans |
| loan_payments | Loan payment history | loanPayments | loan_payments |
| activity_logs | User-visible activity history | activity | activity_logs |
| app_settings | Portable user preferences | settings / guestState (allowlist only) | app_settings |

A missing local source is not an empty collection. Until a lossless adapter exists, the corresponding collection must be omitted from that device's snapshot and must not be interpreted as a request to delete remote records.

## Canonical field rules

- Canonical fields use `camelCase`; physical SQLite and IndexedDB naming is adapter-specific.
- Monetary fields use `*Minor` integer values: `openingBalanceMinor`, `amountMinor`, `targetAmountMinor`, `principalMinor`, `principalPaidMinor`, and `interestPaidMinor`.
- Transfer pairs retain the same `transferGroupId` and complementary `transferDirection` values (`in` / `out`). A transfer is not a new income or expense.
- Transaction types are `income`, `expense`, or `transfer`.
- Account type aliases must be normalized explicitly: web `credit` maps to mobile `credit_card`; preserve the original source type in adapter metadata if a future distinction is needed.
- Goal contribution history is authoritative when present. A legacy aggregate `current_amount` must not be converted into a fabricated contribution event. Such legacy goals need a one-time migration decision before cross-device sync is enabled.
- Loan interest rates use basis points in the contract (`monthlyInterestRateBps`), not floating percentage values. Example: 1.5% = 150 bps.
- Subscription and recurring schedule dates are local calendar dates, not UTC instants.
- Settings are allowlisted. Never sync OAuth access tokens, encryption keys, passphrases, recovery keys, or device-only preferences.

## Snapshot envelope

A v1 logical snapshot has `format`, `protocolVersion`, `schemaVersion`, `exportedAt`, `deviceId`, and a `collections` object keyed by the names above. Every record has a stable `id`, `createdAt`, `updatedAt`, and optional `deletedAt`. The collections are partial: omitted means unsupported/not exported by that adapter, while an explicit empty array means the adapter supports the collection and currently has no records.

## Compatibility gates before enabling cross-device writes

1. Implement lossless Web and Mobile adapters for every collection being synchronized.
2. Add round-trip fixtures from both physical schemas and prove Web -> contract -> Mobile and Mobile -> contract -> Web equivalence.
3. Reconcile goal contribution history, categories, recurring rules, account type aliases, loan rate units, and settings allowlists.
4. Confirm all currency conversions use minor units and all IDs/tombstones survive round trips.
5. Keep cloud sync disabled for any collection that fails round-trip validation. Do not infer deletes from omitted collections.
6. Introduce future contract changes with a new schema version and explicit migration functions. Never mutate v1 meaning in place.

## Current status

Phase 8 establishes the v1 contract, structural validator, canonical serializer, and money conversion primitives in the web repository. It does not yet claim full data parity or enable all cross-platform collections. The next implementation work is the pair of platform adapters and shared golden fixtures; those must pass before mobile and web are allowed to exchange live snapshots.
