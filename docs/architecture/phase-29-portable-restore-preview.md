# Phase 29 — Portable Drive restore preview and confirmation

## Scope
- Validate a portable canonical snapshot before presenting it for restore.
- Show the backup timestamp, source device ID, total record count, and per-collection counts.
- Require an explicit confirmation before restoring into an empty workspace.
- Keep the existing empty-workspace guard in the restore adapter as the final safety check.
- Preserve the separate encrypted Web Drive backup workflow and existing portable backup format.

## Validation
- Add unit tests for collection counts, total counts, empty snapshots, and malformed snapshots.
- Run `npm.cmd test`, `npm.cmd run typecheck`, and `npm.cmd run lint`.
- Manually verify cancel leaves local data unchanged, confirm restores only into an empty workspace, and the legacy encrypted backup remains unchanged.
