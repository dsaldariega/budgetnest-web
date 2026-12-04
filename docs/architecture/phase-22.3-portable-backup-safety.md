# Phase 22.3 — Portable backup safety and device identity

## Scope
- Persist a stable web device ID when creating a canonical portable snapshot.
- Reuse the persisted ID for later exports instead of generating a new identity each time.
- Clearly warn that portable JSON backups are unencrypted and contain readable financial data.
- Keep the existing encrypted Google Drive v1 workflow unchanged for backward compatibility.

## Compatibility boundary
- Portable local files continue to use the shared `budgetnest.sync-snapshot` canonical contract.
- Existing Google Drive files continue to use the encrypted web-local `budgetnest.snapshot` v1 payload and `budgetnest.encrypted-backup` v1 envelope.
- This phase does not claim cross-platform Google Drive sync. Migrating Drive to canonical snapshots requires a separate, tested compatibility path.

## Validation
- Add a regression test proving canonical exports persist and reuse the same device ID.
- Run `npm.cmd test`, `npm.cmd run typecheck`, `npm.cmd run lint`, and `npm.cmd run build` from the repository root.
- Manually verify the portable JSON warning is visible before export and that existing encrypted Drive sync remains unchanged.
