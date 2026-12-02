# Phase 18 — Retire authentication and backend runtime dependencies

- Remove the sign-in, registration, callback, and account-session UI. The app opens directly into a guest/local workspace.
- Remove server-backed feedback submission and its floating UI entry points.
- Remove Supabase browser/server/proxy clients and Supabase npm dependencies.
- Remove the frontend API client and temporary guest API store; financial screens already use local IndexedDB repositories.
- Remove the unused legacy profile SettingsManager; Settings routes to LocalSettingsManager.
- Remove the legacy Express backend source and Supabase migrations from this repository. This does not delete any external Supabase project or hosted data.
- Update About, Privacy, README, and environment examples to describe local browser storage and optional Drive backups accurately.
- Keep the optional Google Drive client configuration as the only documented environment variable; normal local use requires none.
- Local records are not migrated or deleted by this phase. No automatic remote import is attempted.
