# Phase 17 — Local settings and backup foundations

- Keep default currency in IndexedDB and appearance preference in browser-local storage/cookie; no profile API or account is required for these settings.
- Add a read-only, versioned canonical JSON export covering all 13 supported cross-platform collections.
- Keep the existing CSV transaction import/export workflow for portability; CSV is not a substitute for a complete backup.
- Exclude internal sync device identity and sync baseline metadata from the user-facing canonical backup.
- Show a lightweight local record count in Settings to make the local-only data footprint visible.
- Do not implement destructive clear/reset or canonical import/restore in this phase. Restore requires a separately validated mapping from canonical records to the web persistence schema and an explicit replacement/merge policy; it is reserved for the restore phase.
- Encrypted Google Drive backup remains optional and is not a runtime database.
