# Phase 8.1 — Sync persistence foundations

This phase prepares both local stores for the canonical contract without enabling cross-device writes.

## Web IndexedDB

Dexie schema v5 adds first-class `categories`, `recurring_rules`, and `goal_contributions` collections. These use stable IDs, creation/update timestamps, and optional deletion tombstones. Existing transaction category labels are not converted into category records, and existing aggregate goal balances are not converted into contribution history; doing either would fabricate source data.

## Mobile SQLite

Database schema v13 adds nullable `deleted_at` to every canonical sync table. It also adds `updated_at` to goal contributions and activity logs, and creation timestamps to app settings, so records can be represented consistently in the canonical envelope. Existing rows receive a deterministic migration timestamp for the newly introduced timestamp fields; their original creation timestamps remain unchanged where already present.

The backup format schema version follows the local database schema at v13. Existing backup restore remains table-based and preserves the new columns.

## Compatibility boundary

This phase only establishes storage capability. It does not yet convert existing web category strings into category IDs, synthesize goal contribution events, implement mobile soft-delete behavior in every repository, or enable cross-platform sync. The next adapter phase must fail closed when a source record cannot be mapped without loss. Live sync remains disabled until golden fixtures and bidirectional round-trip tests pass.
