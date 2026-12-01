# BudgetNest Target Architecture

## Status
The local-first architecture is approved. As of 2026-12-01, the 'dev' branch contains web IndexedDB workflows through Phase 6 and an initial Phase 7 encrypted Google Drive backup/sync implementation. Phase 6 and Phase 7 still require local runtime validation; the current branch must not be described as a fully verified local-first product yet.

## Product decisions
- Mobile and web are local-first and usable without a BudgetNest account.
- Mobile uses SQLite; web uses IndexedDB through Dexie.
- Google Drive is optional user-owned cloud storage, not a database.
- Drive stores encrypted, versioned snapshots and immutable change batches in the user's app-specific Drive storage.
- Financial data is encrypted on-device before upload. No BudgetNest-operated service receives plaintext financial records or recovery secrets.
- Automatic sync runs when Drive is connected, network access is available, and the app is active. Manual Sync is always available.
- Local use continues when Drive is disconnected, unavailable, or access is revoked.
- Both platforms use the same versioned data contract, financial rules, backup envelope, and synchronization protocol.

## Current web implementation
- Accounts and Transactions use IndexedDB repositories.
- Loans and Loan Payments use IndexedDB repositories.
- Subscriptions and Subscription Payments use IndexedDB repositories.
- Budgets, Goals, Activity, and Settings have been migrated to local IndexedDB workflows.
- The dashboard reads local financial collections.
- First-run migration helpers remain available to hydrate existing data from the legacy API.
- Supabase and Express are retained until migration, auth, feedback, parity, and rollback requirements are verified.
- The web client now includes encrypted Google Drive backup/sync primitives and a Settings workflow; cross-platform/mobile parity and full verification remain pending.

## Shared domain
A framework-independent TypeScript domain package owns money arithmetic using integer minor units, account balance and transfer invariants, income/expense/net cash-flow aggregation, budget periods, goal contributions, loan schedules and repayment allocation, subscription/recurring date advancement, stable IDs, validation, and deterministic serialization.

The domain package must not import React, React Native, Next.js, MUI, SQLite, Dexie, or browser/native APIs. Platform adapters implement persistence and device capabilities. Avoid copying domain functions between apps; settle package distribution/versioning before production consumption.

## Local persistence
| Platform | Source of truth | Adapter responsibilities |
| --- | --- | --- |
| Mobile | SQLite | Repositories, additive migrations, transactions, secure key storage |
| Web | IndexedDB / Dexie | Repositories, schema upgrades, browser storage lifecycle, Web Crypto |

Both stores use UUIDs, integer minor units, explicit currency, UTC event timestamps, local calendar dates where period semantics require them, and versioned schemas. Neither local database is replaced by a cloud copy without explicit user approval.

## Encryption and recovery
- Generate a random 256-bit data-encryption key (DEK) on-device.
- Encrypt each snapshot and change batch with AES-256-GCM using a unique nonce per encryption operation.
- Authenticate format version, key identifier, schema version, and envelope metadata as additional authenticated data.
- Protect the DEK with two independent recovery wrappers: a key-encryption key derived from the user's passphrase, and a separate random high-entropy recovery secret exported as a downloadable recovery file.
- Use PBKDF2-HMAC-SHA256 with a unique salt and work factor benchmarked on supported devices. Revisit a memory-hard KDF only if a vetted cross-platform implementation can be shipped consistently.
- Generate the recovery file locally. Never automatically upload it to Drive.
- Never upload or log a passphrase, raw DEK, recovery secret, plaintext financial record, or Google access token.
- Keep unlocked keys in memory where possible; use platform secure storage for protected key material.
- Support key rotation without losing access to older encrypted snapshots.
- If every device and recovery method is lost, encrypted data is unrecoverable. Explain this before enabling sync.

AES-GCM nonce uniqueness, KDF parameters, secure-storage behavior, OAuth token handling, and web XSS/CSP controls require security tests and review. Do not invent cryptographic primitives.

## Google Drive integration
- Request only the Google Drive app-data scope.
- Each platform has its own OAuth client configuration; no Google password is collected.
- Drive is a transport/storage provider, not an identity for financial records.
- Use immutable encrypted change-batch files and encrypted snapshots. A small encrypted index may be rebuildable; do not rely on one mutable manifest as a transactional database.
- Handle pagination, duplicate uploads, concurrent uploads, partial transfers, quota errors, token expiry, revoked access, and offline retry.
- Disconnecting Drive never deletes local data.
- Keep manual encrypted export/import independent of Drive.

## Synchronization protocol
Each operation includes protocol/schema version, globally unique operation ID, device ID and monotonically increasing device sequence, entity type and ID, operation type and base record version, changed fields or validated domain command, and UTC creation timestamp.

A local financial mutation and its outbox operation are committed atomically. Applying a remote operation and advancing its checkpoint are also atomic.

Merge policy:
- Independent records merge automatically.
- Non-overlapping field changes may merge after domain validation.
- Same-field conflicts are retained and shown to the user.
- Deletes create tombstones; edits against tombstones require review.
- Retries are idempotent by operation ID.
- Posted financial history is corrected by reversal/adjustment rather than silently rewritten.
- Never use unqualified last-write-wins for amounts, balances, dates, payment allocations, or transaction types.

## Snapshot and restore
Use a portable, versioned logical JSON data contract, not raw SQLite or IndexedDB files. Encrypt before export/upload. Validate format, schema, authentication tag, record counts, references, and domain invariants before restore. Restore into a staging/local transaction and commit atomically only after validation. Show source, export time, record counts, and replacement impact before destructive restore. Preserve a recoverable local snapshot until restore succeeds. Support explicit migrations between supported backup schema versions.

## Privacy and browser threat model
Local-first does not make browser data immune to malicious scripts. Web must use a restrictive Content Security Policy, avoid unsafe HTML, keep secrets out of persistent web storage where possible, and minimize third-party scripts. IndexedDB can be lost when users clear browser data or storage is evicted; show sync status and warn about unsynchronized changes.

## Delivery order
1. Audit both repositories, financial behavior, Supabase schema/API dependencies, and data migration requirements.
2. Define and test the shared domain contract.
3. Migrate web to IndexedDB and remove financial API/auth dependencies only after data export/import is validated.
4. Align both local schemas and workflows.
5. Standardize portable backup and restore.
6. Implement encryption, passphrase recovery, and downloadable recovery file.
7. Implement Google OAuth and Drive transport.
8. Implement append-only sync journal, idempotent merge, and conflict UI.
9. Run cross-platform regression, migration, security, offline, and recovery tests.

## Non-goals
- No BudgetNest-hosted financial database.
- No mandatory BudgetNest account.
- No plaintext financial data sent to a BudgetNest backend.
- No silent cloud overwrite or automatic conflict winner for financial amounts.
- No removal of historical Supabase migrations until data migration and rollback requirements are satisfied.
