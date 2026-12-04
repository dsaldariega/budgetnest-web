# Phase 22.5 — Portable Google Drive backup

## Scope
- Add a separate, unencrypted Google Drive backup using the canonical `budgetnest.sync-snapshot` contract.
- Keep the existing encrypted Web Drive backup filename and workflow unchanged.
- Store the portable backup as `budgetnest-portable-v1.json` in the user's Drive app-data folder.
- Restore only into an empty Web workspace using the complete canonical restore adapter.
- Use Drive ETag conditional updates to avoid overwriting a newer portable backup.

## Compatibility boundary
The canonical portable snapshot is the shared Web/Mobile file format. Web now exports and restores this format through Drive. Mobile's current Drive integration still writes its legacy backup format; its Drive export migration must use this exact filename and canonical snapshot contract before cross-platform Drive compatibility is complete.

## Security and limitations
Portable Drive backups are unencrypted. Anyone with access to the backup file can read its financial records. The existing encrypted Web backup remains separate and unchanged. This feature is backup/restore, not automatic two-way synchronization; restore is restricted to an empty workspace.
