# BudgetNest — Personalized Budget Tracker

BudgetNest is a personal finance web application that helps people organize their money, understand their spending, and keep track of financial goals in one place.

It brings everyday money-management tools together in a clear, responsive interface—from recording transactions and setting budgets to monitoring savings goals, loans, and recurring subscriptions.

> **Project status:** Active development. The `dev` branch is used for ongoing development and testing. The `main` branch is reserved for reviewed releases. The project is not presented as production-ready.

## About BudgetNest

Managing personal finances can become difficult when income, expenses, savings, and recurring payments are tracked in different places. BudgetNest aims to make that process easier by giving users a single workspace for their day-to-day financial activity.

The application is being developed with an emphasis on clarity, usability, and a consistent experience across desktop and mobile screens. Its interface follows familiar Material UI design patterns with a customized red-based visual theme.

## Key Features

- **Dashboard overview** — Review a summary of financial activity, account information, budget progress, and recent transactions.
- **Account management** — Organize the accounts used to track money.
- **Transaction tracking** — Record income, expenses, and transfers between accounts.
- **Budget management** — Create and monitor budgets with weekly, monthly, yearly, or custom periods.
- **Savings goals** — Set savings targets and follow progress toward each goal.
- **Loan tracking** — Keep track of loans and repayment information, including flat-rate and reducing-balance interest calculations.
- **Subscription tracking** — Organize recurring subscriptions with weekly, monthly, quarterly, or yearly schedules.
- **Activity history** — Review a history of account activity and changes.
- **Data import and export** — Export data for backup, export transaction records as CSV, and import transaction data from CSV.
- **Personal settings** — Update profile information and the default currency, and choose light or dark appearance.
- **Authentication** — Register an account and sign in using an email address or username.
- **Responsive interface** — Use the application on desktop and smaller screens.
- **Guest exploration** — Explore the application experience without creating an account, where guest access is available.

Feature availability and behavior may change while development continues.

## Application Screenshots

Screenshots will be added here as the interface and feature set are finalized. No screenshot assets are currently included in this repository.

## Technology Stack

| Area | Technologies |
| --- | --- |
| Frontend framework | Next.js, React |
| Language | TypeScript |
| UI components and styling | Material UI (MUI), Emotion |
| Local web persistence | IndexedDB, Dexie |
| Optional backup transport | Google Drive (encrypted client-side) |
| Legacy services | Express and Supabase (migration/decommissioning work remains) |
| Deployment | Vercel |
| Version control | Git, GitHub |

## Getting Started

### Prerequisites

Install the following before setting up the project:

- **Node.js** — Version 20.9 or later is recommended.
- **npm** — Included with Node.js.
- **Git** — To clone the repository.
- **Supabase account and project** — Required for the database and authentication configuration.

Basic familiarity with JavaScript/TypeScript, React, and environment variables will be helpful.

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/dsaldariega/budgetnest-web.git
cd budgetnest-web
```

### 2. Install the web application dependencies

The Next.js application and its dependencies live in `frontend/`. From the repository root, install only the web application dependencies:

```bash
npm run install:app
```

You can also run `npm --prefix frontend ci` directly. The root `package.json` provides convenience scripts and does not maintain a second dependency tree.

### 3. Configure the frontend environment

Copy `frontend/.env.example` to `frontend/.env.local` and configure only variables required by the current frontend features. The long-term local-first design does not require a BudgetNest API server or Supabase database. Some legacy screens and authentication/data modules still need to be migrated before those services can be safely removed; do not add backend credentials to the new local-first workflow.

### 4. Run the web application

From the repository root:

```bash
npm run dev
```

This starts the Next.js frontend at [http://localhost:3000](http://localhost:3000). The root scripts intentionally do not start the legacy Express backend.

### 5. Validate the web application

Run the checks from the repository root:

```bash
npm run test
npm run typecheck
npm run lint
npm run build
```

To run only sync tests, use `npm run test:sync`.

## Project Structure

The active web application is the Next.js project in `frontend/`. The backend and Supabase migration folders are retained as legacy migration references and are not started by the root development, validation, or build scripts.

```text
budgetnest-web/
├── backend/                 # Legacy; not used by root app scripts
│   ├── src/
│   ├── .env.example
│   └── package.json
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   └── lib/
│   ├── .env.example
│   └── package.json
├── supabase/
│   └── migrations/
├── package.json
└── README.md
```

- `frontend/` — Next.js application, pages, reusable interface components, and frontend utilities.
- `backend/` — Legacy Express implementation retained during migration; root scripts do not start or build it.
- `supabase/migrations/` — Historical database migration files retained for reference; they are not part of the local-first runtime.
- Root `package.json` — Convenience scripts that delegate install, tests, lint, typecheck, dev, and build to `frontend/`.

## How to Use

Once the application is running:

1. Open the frontend in your browser.
2. Create an account or sign in. Guest exploration may also be available.
3. Review the dashboard to get an overview of your financial activity.
4. Add the accounts you want to use for tracking.
5. Record income, expenses, and transfers as they happen.
6. Create budgets to organize spending by period.
7. Add savings goals, loans, and recurring subscriptions when relevant.
8. Review your activity history and update personal settings as needed.
9. Use the available export and import options to keep a copy of your data or work with transaction records.

The exact screens and available options may evolve as new improvements are introduced.

## Current Development Status

BudgetNest is an actively developed personal project. Current work focuses on improving the user experience, refining responsive layouts, maintaining consistent interface patterns, and continuing to develop and verify application features.

- `dev` is the working branch for development and testing.
- `main` is intended for reviewed release changes.
- Screenshots and additional project documentation will be added as the project progresses.

A successful local build or an available deployment should not be taken as a guarantee that every feature or production concern has been fully verified.

## Disclaimer

BudgetNest is provided as a personal finance tracking project for learning, demonstration, and general organizational purposes. It is not a bank, financial institution, accounting service, or source of professional financial advice.

Always verify financial records and calculations independently. Do not rely on the application as the sole record of your finances, and do not enter sensitive information that the application does not explicitly require.

The project is under active development. Features, behavior, and availability may change without notice.

## Acknowledgements

- [Next.js](https://nextjs.org/) and [React](https://react.dev/) for the frontend foundation.
- [Material UI](https://mui.com/) for component and interface design patterns.
- [Node.js](https://nodejs.org/) and [Express](https://expressjs.com/) for the backend foundation.
- [Supabase](https://supabase.com/) for database and authentication services.
- [Vercel](https://vercel.com/) for application deployment.

## Approved architecture direction

BudgetNest is targeting local-first storage on both platforms: SQLite on mobile and IndexedDB (Dexie) on web. Optional Google Drive will provide user-owned encrypted backup and synchronization only; it will not be the financial database. Ordinary local use should not require a BudgetNest account or a separately deployed API.

**Migration status:** the frontend contains the local database and sync foundations, but the full migration is not yet verified. Some legacy Supabase/API integrations remain in the codebase and must be replaced and validated before the backend can be deleted. The root scripts intentionally operate only on the frontend. Do not remove existing Supabase migrations or production data as part of this validation-fix phase.

See:
- [Target architecture](docs/architecture/target-architecture.md)
- [Web migration and cleanup plan](docs/architecture/migration-plan.md)
- [Existing web app audit](docs/architecture/web-app-audit.md)
