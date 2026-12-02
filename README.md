# BudgetNest

BudgetNest is a local-first personal finance workspace built with Next.js, React, TypeScript, Material UI, and IndexedDB (Dexie).

## Features

- Dashboard, accounts, income, expenses, and paired transfers
- Budgets, reports, savings goals and contribution history
- Loans, repayments, subscriptions, and recurring schedules
- Local activity history and notifications
- CSV transaction import/export and complete versioned JSON backups
- Light, dark, and system appearance preferences
- Optional Google Drive backup; not required for normal app use

## Architecture

The web app stores financial data in the browser using IndexedDB. Normal use requires no BudgetNest account, Express API, Supabase project, or remote financial database. The mobile counterpart uses local SQLite. Optional Drive backup is an external backup transport, not the app's runtime database.

Browser storage is tied to the browser profile and device. Clearing site data or losing the device can remove local records. Export backups regularly and protect exported files.

## Getting started

Requirements: Node.js 20.9+ and npm.

```bash
git clone https://github.com/dsaldariega/budgetnest-web.git
cd budgetnest-web
npm install
npm run dev
```

Open http://localhost:3000.

Only set `NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` if you intend to configure optional Google Drive backup. No API or Supabase environment variables are required.

## Validation

Run from the repository root:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Project structure

- `src/` — Next.js application, features, domain logic, and local database
- `docs/architecture/` — architecture decisions and phase notes
- `package.json` — root application scripts and dependencies
- `package-lock.json` — reproducible npm dependency lockfile

## Development workflow

- `dev` is the development branch.
- `main` is reserved for production.
- Keep one commit per implementation phase.

BudgetNest is a personal finance tracking tool, not a bank or financial institution. Verify financial records independently and do not store banking credentials in the app.
