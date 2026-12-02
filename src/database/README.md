# Local database

The web app's local-first persistence layer is IndexedDB, managed through Dexie.

- The versioned database defines financial entity tables and a common record envelope.
- Feature repositories will be added as each API-backed workflow is migrated.
- Do not switch UI features until their repository and migration tests are ready.
- Keep financial values and domain validation in `src/domain`, not database adapters.
- Sync changes are append-oriented; deletion uses tombstones for other devices.
- Never store encryption keys or plaintext recovery material in these tables.
