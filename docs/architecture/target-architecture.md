# BudgetNest Target Architecture

## Status — 2026-12-03

This document describes the current approved product direction for the BudgetNest web app. The active web implementation uses Next.js, React, TypeScript, MUI, and IndexedDB through Dexie. The web runtime does not require Express, Supabase, a BudgetNest-hosted database, or a mandatory user account.

The web app's normal financial workflows are local to the browser. Google Drive is an optional, user-initiated backup transport using portable JSON files in a normal, user-visible folder. It is not a live database, synchronization service, or automatic backup system.

## Product decisions

- Web and mobile should remain usable without a BudgetNest account or network connection for normal local workflows.
- Web uses IndexedDB through Dexie; mobile uses SQLite.
- No Express or Supabase service is required for normal runtime financial workflows.
- Users own their data and must be able to export, download, move, and import their records.
- Portable JSON backups are intentionally readable and are not encrypted. Users must protect these files because anyone with access to a backup can read its financial records.
- Google Drive backups are user-initiated and stored in a visible BudgetNest folder in the user's My Drive.
- The Google Drive integration uses the `drive.file` scope. It can manage files created by BudgetNest or files the user explicitly opens/selects; it does not have blanket access to arbitrary existing Drive files.
- Drive is not used as a live shared database. There is no automatic merge, background sync, scheduled backup, or cross-device live synchronization.
- Disconnecting Drive must never delete local data.
- Legacy encrypted Drive backup files are preserved; the current workflow does not automatically migrate or delete them.

## Current web implementation

- Accounts, transactions, transfers, budgets, goals, goal contributions, loans, loan payments, subscriptions, subscription payments, recurring rules, activity, and settings use local IndexedDB repositories.
- Dashboard and reports read local financial collections.
- Legacy migration helpers remain for importing data from the former API-backed application; they are not runtime API dependencies.
- Settings supports portable JSON export/import on the device and optional Google Drive backup/restore.
- Device and Drive portable JSON backups use the same versioned BudgetNest data format.
- Drive backup creates dated files in the user's visible BudgetNest folder and retains previous backups.
- Drive restore validates the selected backup, previews its impact, requires confirmation, and is restricted to an empty local workspace.
- CSV transaction import/export is a separate BudgetNest-specific workflow. Import accepts the app's own CSV format, previews records, validates them, and checks duplicates.
- Portable JSON files are unencrypted. Do not describe them as encrypted or imply that a passphrase/recovery key is required.
- The current Drive integration is a backup workflow, not cross-platform synchronization. Mobile backup/restore parity must not be claimed until a separately validated SQLite adapter exists.

## Shared domain

Framework-independent TypeScript domain modules own financial rules, including money arithmetic, account balance and transfer invariants, cash-flow aggregation, budget periods, goal contributions, loan schedules and repayment allocation, subscription/recurring date advancement, validation, and deterministic serialization.

Domain modules must not import React, React Native, Next.js, MUI, SQLite, Dexie, or browser/native APIs. Platform adapters own persistence and device capabilities. Avoid copying financial calculations between screens and repositories; UI previews and persisted operations should call the same domain functions.

## Local persistence

| Platform | Source of truth | Adapter responsibilities |
| --- | --- | --- |
| Web | IndexedDB / Dexie | Repositories, schema upgrades, browser storage lifecycle |
| Mobile | SQLite | Repositories, additive migrations, transactions, device storage lifecycle |

Both stores use stable IDs, explicit currency, UTC timestamps for events, and local calendar dates where period semantics require them. Neither local database is replaced by a cloud copy without explicit user approval.

## Backup and restore requirements

- Use a portable, versioned logical data contract, not raw IndexedDB or SQLite database files.
- Validate format version, schema version, record structure, references, and domain invariants before restore.
- Preview source, export time, record counts, and replacement impact before destructive restore.
- Restore atomically where the platform adapter supports transactions.
- Keep a recoverable local snapshot until restore succeeds.
- Support explicit migrations between supported backup schema versions.
- Never silently overwrite local financial records.
- Clearly identify that portable JSON backups are plaintext and should be stored securely.
- Keep Drive file access within the permissions granted by the `drive.file` scope; users can download arbitrary existing JSON files and import them locally when the app cannot access them directly.

## Privacy and browser threat model

Local browser storage is not immune to malicious scripts or device compromise. Web must use a restrictive Content Security Policy, avoid unsafe HTML, minimize third-party scripts, and avoid persisting OAuth access tokens unnecessarily. IndexedDB data can be lost if users clear browser data or storage is evicted; encourage regular user-initiated exports and explain the limits of browser storage.

## Delivery priorities

1. Finish the React lifecycle, financial consistency, migration, and backup validation stabilization on `dev`.
2. Run local lint, typecheck, tests, production build, and browser workflow validation.
3. Keep web and mobile storage adapters aligned with the portable data contract.
4. Validate mobile SQLite import/export independently before claiming platform parity.
5. Complete cross-platform regression, migration, offline, and recovery tests before shipping shared backup workflows.

## Non-goals

- No BudgetNest-hosted financial database.
- No mandatory BudgetNest account.
- No plaintext financial data sent to a BudgetNest backend.
- No live Drive synchronization or automatic cloud conflict resolution.
- No silent cloud overwrite or automatic conflict winner for financial amounts.
- No removal of historical migrations until data migration and rollback requirements are verified.
