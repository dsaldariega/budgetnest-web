# Phase 8.2 — Snapshot adapter boundary (web)

The web adapter exports accounts and categories into canonical snapshot v1. It preserves IDs, timestamps, tombstones, account archive state, currency and integer minor-unit opening balances. The web decimal account balance is converted using ISO currency fraction digits (0-, 2-, or 3-decimal currency groups).

This phase deliberately does not export transactions, budgets, goals, contributions, loans, subscriptions, payments, activity logs, or settings. Their current web/mobile models are not losslessly equivalent (notably category name versus category ID, aggregate goal balance versus contribution history, and decimal loan rate versus basis points). They remain absent from the snapshot rather than being emitted as empty collections.

The adapter is read-only. It does not apply remote snapshots, resolve conflicts, or enable Drive sync. A later phase must add explicit import mapping and conflict handling after model normalization.
