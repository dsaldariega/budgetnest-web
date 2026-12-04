# BudgetNest

**BudgetNest** is a local-first personal finance workspace for organizing accounts, tracking cash flow, planning budgets, and monitoring savings and recurring commitments.

The web app is built with **Next.js, React, TypeScript, Material UI, and IndexedDB (Dexie)**. Financial records are stored in the browser on the device where you use the app. A BudgetNest account or hosted financial-data backend is not required for normal use.

## Features

- **Dashboard** — review account balances, cash flow, spending, budget progress, savings goals, and recent activity.
- **Accounts** — organize cash, bank, e-wallet, credit, and investment accounts, each with its own currency and balance.
- **Transactions** — record income and expenses, filter transaction history, and manage paired transfers between accounts.
- **Budgets** — set category limits for an account and track weekly, monthly, yearly, or custom periods.
- **Savings goals** — set targets and track contributions and progress.
- **Loans** — maintain loan details, estimated installments, outstanding principal, and repayment history.
- **Subscriptions** — track recurring services, billing dates, payments, and renewal status.
- **Recurring schedules** — manage planned transactions and explicitly generate entries when they are due. Schedules do not create transactions automatically.
- **Reports** — review income, expenses, net cash flow, category breakdowns, and monthly trends. Each currency is reported separately; no foreign-exchange conversion is applied.
- **Activity and notifications** — review local activity history and in-app feedback.
- **Import and export** — import/export supported transaction CSV files and create or restore complete versioned JSON backups.
- **Appearance** — choose light, dark, or system appearance.

## Data storage and privacy

- The browser's **IndexedDB** database is the source of truth for web financial records.
- Normal app workflows do not require an Express API, Supabase project, BudgetNest-hosted financial database, or mandatory user account.
- Data is local to the browser profile and device. Clearing browser site data, losing the browser profile, or losing the device can remove records.
- BudgetNest does not connect to banks or e-wallets, fetch balances automatically, or initiate payments.
- Keep regular backups in a private, secure location.

### Backups and Google Drive

BudgetNest supports portable, versioned JSON backups and a separate CSV workflow for transaction portability.

Optional Google Drive backup is **user-initiated** and stores dated backup files in a normal, user-visible BudgetNest folder in the user's Google Drive. It is a backup destination—not a live database or synchronization service.

Important limitations:

- JSON backups are **not encrypted**. Anyone who obtains an unprotected backup file may be able to read its financial records.
- Drive backup is not automatic, scheduled, or live synchronization.
- Drive restore validates and previews the selected backup and currently requires an empty local web workspace.
- Disconnecting Google Drive does not delete local browser data.
- Mobile SQLite backup/restore parity is not implied by the web Drive workflow.

## Tech stack

- Next.js 16 and React 19
- TypeScript
- Material UI (MUI) and Emotion
- Dexie / IndexedDB for browser persistence
- Node.js test runner with `tsx` and `fake-indexeddb` for local/domain/database tests

## Getting started

### Requirements

- Node.js **20.9 or later**
- npm

### Install and run

```bash
git clone https://github.com/dsaldariega/budgetnest-web.git
cd budgetnest-web
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Optional Google Drive configuration

Google Drive backup is optional. To configure it, provide a Google OAuth client ID:

```env
NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID=your_google_oauth_client_id
```

Add the variable to a local `.env.local` file for development or to the deployment environment. Do not commit secrets or private credentials. The app's ordinary local financial workflows do not depend on this setting.

## Validation

Run these commands from the repository root:

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

On Windows PowerShell, use `npm.cmd` if the local execution policy blocks the `npm.ps1` script:

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

A successful source update or CI trigger alone does not establish that the app has passed these checks. Also manually verify key workflows, backup/restore behavior, and desktop/mobile layouts in a running browser.

## Project structure

```
src/
  app/                 Next.js routes and global styles
  components/           Page managers and shared UI components
  database/             IndexedDB schema and repositories
  domain/                Framework-independent financial rules
  sync/                  Portable data and backup adapters
docs/
  architecture/          Architecture decisions, audits, and phase notes
```

Other important files:

- `package.json` — scripts and dependencies
- `package-lock.json` — reproducible npm dependency lockfile
- `next.config.ts` — Next.js configuration
- `tsconfig.json` — TypeScript configuration

## Development workflow

- `dev` is the development branch.
- `main` is reserved for production.
- Keep implementation work and verification on `dev`; promote to `main` only when explicitly approved.
- Prefer one focused commit per implementation phase.

## Important note

BudgetNest is a personal finance tracking tool, not a bank or financial institution. It does not provide financial, tax, or investment advice. Verify important records independently and never store banking passwords, card PINs, or other banking credentials in the app.
