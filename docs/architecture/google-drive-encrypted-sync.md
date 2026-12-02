# Phase 7 — Encrypted Google Drive Backup and Sync

## Web implementation
- Portable logical IndexedDB snapshot; raw database files are never uploaded.
- AES-256-GCM encryption with random 96-bit nonces and authenticated snapshot metadata.
- Random 256-bit data-encryption key wrapped independently by PBKDF2-HMAC-SHA256 passphrase key and random 256-bit recovery key.
- PBKDF2 uses 600,000 iterations and a fresh 128-bit salt.
- Recovery key is downloaded locally and never separately uploaded.
- Google Identity Services requests only the Google Drive app-data scope.
- Manual sync and two-minute/online/focus checks while Settings is open.
- A local sync baseline distinguishes one-sided edits from concurrent edits. Independent records and soft-delete tombstones merge; same-record concurrent edits create conflicts and are not overwritten.
- Pending conflicts are persisted locally with both versions and can be explicitly resolved as Keep local or Keep Drive.
- Sync uploads the encrypted merged snapshot before applying the merged data locally, and detects local mutations that occur during the upload.
- Drive writes use the file's ETag as an optimistic-concurrency precondition. A stale ETag causes the write to fail instead of silently replacing a newer backup.

## Google setup
1. Create a Google OAuth 2.0 Web application client.
2. Enable Google Drive API and configure authorized origins for local development and the deployed BudgetNest origin.
3. Set `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` in the frontend environment and redeploy.
4. In Settings, connect Drive, enter a passphrase (minimum 12 characters), and select Sync now.
5. Store the downloaded recovery-key file offline, separately from Drive.

## Phase 19 restore behavior
- Drive snapshots include all current web-local business collections: accounts, categories, recurring rules, transactions, budgets, goals, goal contributions, loans and repayments, subscriptions and payments, activity, settings, plus the legacy guest-state collection.
- Internal sync conflict tables are not uploaded; sync device identity and sync baseline are excluded from user settings.
- "Restore to empty device" is explicit and refuses to run when local user data exists, preventing accidental replacement.
- On an existing workspace, use Sync now; independent records merge and same-record concurrent changes are surfaced for review.
- Restore applies only after the encrypted envelope authenticates and the decrypted snapshot passes format and record validation.
- This restore currently targets the web IndexedDB schema. Cross-platform mobile restore requires a separately validated SQLite adapter and remains a follow-up.

## Security and known limitations
- Plaintext financial data, passphrases, DEKs, recovery secrets, and OAuth tokens are not sent to BudgetNest APIs.
- OAuth token and passphrase remain in page memory; reconnect/re-enter after reload or expiry.
- This is an initial web implementation, not a completed security audit.
- Auto-sync is active-page only; no service-worker/background sync.
- Mobile SQLite adapter, cross-platform deterministic contract tests, two-device restore/recovery E2E, key rotation, OAuth quota/expiry testing, and CSP/XSS review remain outstanding.
- Google Drive's `appDataFolder` is intentionally hidden from the normal Drive UI; it is application storage rather than a user-managed folder.
