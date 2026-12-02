# BudgetNest Target Architecture

## Status — 2026-12-02

The approved product architecture is local-first. The web application runs from the repository root and uses Next.js, React, MUI, and IndexedDB through Dexie. The web runtime no longer requires Express, Supabase, a BudgetNest-hosted database, or a mandatory user account.

The web feature migration through Phase 20 is implemented on `dev`, including local financial workflows, optional encrypted Google Drive backup, and global UI consistency work. These changes still require local runtime, build, and browser validation before the web app can be considered release-ready.

The Google Drive workflow currently encrypts and merges a **web-local snapshot format**. A separate canonical cross-platform contract and complete web export adapter exist, but the active Drive workflow has not yet been migrated to that contract. Therefore, web-to-mobile cross-platform synchronization is **not yet complete**. Do not describe the current Drive workflow as cross-platform sync.

## Product decisions

- Web and mobile must remain usable without a BudgetNest account or network connection.
- Web uses IndexedDB through Dexie; mobile uses SQLite.
- No Express or Supabase service is required for normal runtime financial workflows.
- Google Drive is optional user-owned encrypted backup storage, not the runtime financial database.
- Financial data is encrypted on-device before upload.
- Disconnecting Drive must never delete local data.
- Local use must continue when Drive is disconnected, unavailable, or access is revoked.

## Current web implementation

- Accounts, transactions, transfers, budgets, goals, goal contributions, loans, loan payments, subscriptions, subscription payments, recurring rules, activity, and settings use local IndexedDB repositories.
- Dashboard and reports read local financial collections.
- Legacy migration helpers remain for importing data from the former API-backed application; they are not runtime API dependencies.
- The Settings workflow supports portable canonical JSON export/import and a separate encrypted Google Drive backup.
- Portable JSON files are unencrypted and must be stored securely; the Settings UI warns users before export.
- The active Drive workflow still uses a versioned web-local snapshot containing Dexie-shaped records. It merges snapshots and surfaces same-record conflicts; canonical JSON is not yet wired into Drive.
- Restore is restricted to an empty local workspace and applies records inside a Dexie transaction.
- Backup validation checks record structure, collection-specific fields, references, and paired transfer invariants before accepting a snapshot.
- Existing encrypted backups may contain loan records without a category; restore normalizes those older records to the legacy-compatible `personal_cash` category.
- The canonical sync contract uses normalized collection names and integer minor-unit money fields. The complete web adapter exports the current web collections into that contract, but it is not yet wired into the active Drive workflow.

## Shared domain

Framework-independent TypeScript domain modules own financial rules, including money arithmetic, account balance and transfer invariants, cash-flow aggregation, budget periods, goal contributions, loan schedules and repayment allocation, subscription/recurring date advancement, validation, and deterministic serialization.

Domain modules must not import React, React Native, Next.js, MUI, SQLite, Dexie, or browser/native APIs. Platform adapters own persistence and device capabilities. Avoid copying financial calculations between screens and repositories; UI previews and persisted operations must call the same domain functions.

## Local persistence

| Platform | Source of truth | Adapter responsibilities |
| --- | --- | --- |
| Web | IndexedDB / Dexie | Repositories, schema upgrades, browser storage lifecycle, Web Crypto |
| Mobile | SQLite | Repositories, additive migrations, transactions, secure key storage |

Both stores use stable IDs, explicit currency, UTC timestamps for events, and local calendar dates where period semantics require them. Neither local database is replaced by a cloud copy without explicit user approval.

## Encryption and recovery

- Generate a random 256-bit data-encryption key (DEK) on-device.
- Encrypt each snapshot with AES-256-GCM using a unique nonce per encryption operation.
- Authenticate format version, key identifier, schema version, and envelope metadata as additional authenticated data.
- Protect the DEK with a passphrase-derived wrapper and a separate random recovery key.
- Generate the recovery key locally and never automatically upload it to Drive.
- Never upload or log a passphrase, raw DEK, recovery secret, plaintext financial record, or Google access token.
- Keep unlock secrets in memory where possible.
- Explain clearly that losing both the passphrase and recovery key makes the backup unrecoverable.

AES-GCM nonce uniqueness, KDF parameters, secure-storage behavior, OAuth token handling, and web XSS/CSP controls still require security review and dedicated tests. Do not invent cryptographic primitives.

## Current Drive workflow and remaining sync work

The current implementation stores one encrypted full snapshot in the user's Drive app-data folder. It performs a baseline-aware merge and records conflicting same-ID changes for user review. This is useful as an optional web backup workflow, but it is not yet the intended cross-platform synchronization protocol.

Before enabling cross-platform sync:

1. Connect the active web Drive workflow to the canonical snapshot contract and its complete adapter.
2. Implement validated canonical-to-web and canonical-to-mobile import adapters, including schema-version migrations.
3. Verify every collection round-trips losslessly, including transfers, categories, loan categories, payments, recurring rules, goal contributions, subscriptions, activity, and settings.
4. Define and test conflict handling, tombstones, duplicate retries, concurrent updates, and restore behavior across web and mobile.
5. Keep the web-local backup format readable or provide an explicit migration for existing encrypted backups; do not silently invalidate users' existing Drive backups.

The longer-term synchronization design should use idempotent operations, stable operation IDs, device IDs and sequence numbers, atomic local outbox writes, and explicit conflict review. Never use unqualified last-write-wins for financial amounts, balances, dates, payment allocations, or transaction types.

## Snapshot and restore requirements

- Use a portable, versioned logical data contract for cross-platform sync, not raw IndexedDB or SQLite files.
- Validate format, schema, authentication tag, record counts, required fields, references, and domain invariants before restore.
- Restore through a staging/local transaction and commit atomically only after validation.
- Show source, export time, record counts, and replacement impact before any destructive restore.
- Preserve a recoverable local snapshot until restore succeeds.
- Support explicit migrations between supported backup schema versions.

## Privacy and browser threat model

Local-first does not make browser data immune to malicious scripts. Web must use a restrictive Content Security Policy, avoid unsafe HTML, keep secrets out of persistent web storage where possible, and minimize third-party scripts. IndexedDB data can be lost if users clear browser data or storage is evicted; show backup status and warn about unsynchronized changes.

## Delivery priorities

1. Finish the React lifecycle, financial consistency, migration, and backup validation stabilization on `dev`.
2. Generate and commit a reproducible dependency lockfile from the actual project dependency graph.
3. Run local lint, typecheck, tests, production build, and browser workflow validation.
4. Complete canonical import/export adapters for web and mobile.
5. Migrate Drive to the canonical cross-platform snapshot contract without breaking existing encrypted backups.
6. Run cross-platform regression, migration, offline, conflict, and recovery tests.
7. Complete security review before treating Drive sync as production-ready.

## Non-goals

- No BudgetNest-hosted financial database.
- No mandatory BudgetNest account.
- No plaintext financial data sent to a BudgetNest backend.
- No silent cloud overwrite or automatic conflict winner for financial amounts.
- No removal of historical migrations until data migration and rollback requirements are verified.
