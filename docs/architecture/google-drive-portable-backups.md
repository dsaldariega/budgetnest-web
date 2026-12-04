# BudgetNest Google Drive portability (Phases 30–34)

## Storage and access

- Use Google Identity Services with the OAuth scope `https://www.googleapis.com/auth/drive.file`.
- Do not request full Drive access or use `appDataFolder` for the current portable workflow.
- Create or find a normal, user-visible `BudgetNest` folder in the signed-in user's My Drive.
- Create dated `budgetnest-backup-*.json` files in that folder. Keep older backups so users can recover an earlier export.
- The user can open the folder in Google Drive, download, copy, or delete backup files.
- The app lists files created in its own BudgetNest folder. Arbitrary pre-existing Drive files are not automatically accessible under `drive.file`; users can download those files and use BudgetNest's regular JSON import flow.

## Data portability

- Keep the shared versioned canonical JSON snapshot as the Web/Mobile interchange format.
- Upload exports all supported collections; download provides a local JSON copy.
- Restore validates the snapshot and displays a record-count preview before confirmation.
- Restore remains limited to an empty workspace to avoid silently overwriting or merging financial records.
- Manual JSON and CSV import/export remain available without connecting Google Drive.
- This is manual backup/restore, not live sync or a shared remote database.

## Security and recovery

- OAuth tokens remain in memory for the current browser session and are not written to the local database or backup.
- `drive.file` limits app access to files created by BudgetNest or explicitly opened with the app; no broad Drive scope is requested.
- Portable JSON is not encrypted. The UI warns users that anyone with access to a backup file can read its financial records.
- Existing encrypted backups in the legacy app-data area are not deleted or modified by this workflow. They are not presented as the current backup workflow.
- A 401 response asks the user to reconnect. Network/API failures are shown without claiming an upload or restore succeeded.
- Backups are immutable dated exports from the app's perspective; the app does not silently overwrite older recovery points.

## Verification checklist

1. Connect a Google account with the Drive API enabled and the configured web OAuth client ID.
2. Confirm a visible `BudgetNest` folder is created in My Drive.
3. Upload multiple backups and confirm each dated JSON file appears in the folder.
4. Open the folder link and download a backup directly from Google Drive.
5. Download a selected backup through BudgetNest and verify the JSON is valid.
6. Restore a selected backup into an empty workspace and verify all supported collections.
7. Confirm restore refuses a non-empty workspace.
8. Disconnect/reconnect or wait for token expiry and confirm the user can authorize again.
9. Confirm another device signed into the same Google account can see and restore the backups.
