import Dexie, { type Table } from "dexie";

export interface LocalRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type AccountType = "cash" | "bank" | "e_wallet" | "credit" | "investment" | "other";
export interface CategoryRecord extends LocalRecord {
  name: string;
  type: "income" | "expense";
  icon: string | null;
  color: string | null;
  is_system: boolean;
}

export interface RecurringRuleRecord extends LocalRecord {
  name: string;
  type: "income" | "expense";
  amount: number;
  account_id: string;
  category_id: string;
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  interval_count: number;
  start_date: string;
  next_occurrence_date: string;
  end_date: string | null;
  is_active: boolean;
  notes: string | null;
}

export interface GoalContributionRecord extends LocalRecord {
  goal_id: string;
  amount: number;
  contributed_at: string;
  note: string | null;
}

export interface AccountRecord extends LocalRecord {
  name: string;
  account_type: AccountType;
  currency: string;
  opening_balance: number;
  is_archived: boolean;
}

export type TransactionType = "income" | "expense" | "transfer";
export type TransferDirection = "in" | "out";
export interface TransactionRecord extends LocalRecord {
  account_id: string;
  transaction_type: TransactionType;
  amount: number;
  category: string | null;
  description: string | null;
  transaction_date: string;
  transfer_group_id: string | null;
  transfer_direction: TransferDirection | null;
  recurring_rule_id?: string | null;
  recurring_occurrence_date?: string | null;
}

export interface SyncChange extends LocalRecord {
  entityType: string;
  entityId: string;
  operation: "create" | "update" | "delete";
  changeId: string;
  deviceId: string;
  baseVersion?: number;
  version: number;
  payload?: unknown;
  syncedAt?: string;
}
export interface SyncConflict extends LocalRecord {
  conflictId: string;
  entityType: string;
  entityId: string;
  localChangeId: string;
  remoteChangeId: string;
  localPayload?: Record<string, unknown>;
  remotePayload?: Record<string, unknown>;
  status: "pending" | "resolved" | "dismissed";
  resolution?: "keep-local" | "keep-remote" | "keep-both" | "manual";
}
export type LoanStatus = "active" | "paid" | "paused";
export type LoanInterestType = "flat_rate" | "reducing_balance";
export type LoanAllocationMethod = "manual" | "automatic";
export type LoanCategory = "personal_cash" | "car_auto" | "housing_mortgage" | "other";
export interface LoanRecord extends LocalRecord {
  user_id: string;
  category?: LoanCategory;
  account_id: string;
  name: string;
  principal_amount: number;
  monthly_interest_rate: number;
  interest_type: LoanInterestType;
  term_months: number;
  start_date: string;
  due_date: string | null;
  notes: string | null;
  status: LoanStatus;
}
export interface LoanPaymentRecord extends LocalRecord {
  user_id: string;
  loan_id: string;
  amount: number;
  principal_paid: number;
  interest_paid: number;
  payment_date: string;
  notes: string | null;
  allocation_method: LoanAllocationMethod;
}
export type SubscriptionFrequency = "weekly" | "monthly" | "quarterly" | "yearly";
export interface SubscriptionRecord extends LocalRecord {
  user_id: string;
  account_id: string;
  name: string;
  amount: number;
  billing_frequency: SubscriptionFrequency;
  next_billing_date: string;
  category: string | null;
  notes: string | null;
  is_active: boolean;
}
export interface SubscriptionPaymentRecord extends LocalRecord {
  user_id: string;
  subscription_id: string;
  amount: number;
  billing_date: string;
  paid_date: string;
  notes: string | null;
}
export interface BudgetRecord extends LocalRecord {
  user_id: string; account_id: string; name: string; category: string; amount: number;
  period: "weekly" | "monthly" | "yearly" | "custom"; start_date: string; end_date: string | null;
}
export interface GoalRecord extends LocalRecord {
  user_id: string; account_id: string; name: string; target_amount: number; current_amount: number;
  target_date: string | null; status: "active" | "completed" | "paused";
}
export interface ActivityRecord extends LocalRecord {
  action: string; entity_type: string | null; entity_id: string | null;
  details: Record<string, unknown>; created_at: string;
}
export interface AppSetting extends LocalRecord { key: string; value: unknown; }
export interface GuestStateRecord extends LocalRecord { state: Record<string, unknown>; }

class BudgetNestDatabase extends Dexie {
  accounts!: Table<AccountRecord, string>;
  categories!: Table<CategoryRecord, string>;
  recurring_rules!: Table<RecurringRuleRecord, string>;
  goal_contributions!: Table<GoalContributionRecord, string>;
  transactions!: Table<TransactionRecord, string>;
  budgets!: Table<BudgetRecord, string>;
  goals!: Table<GoalRecord, string>;
  loans!: Table<LoanRecord, string>;
  loanPayments!: Table<LoanPaymentRecord, string>;
  subscriptions!: Table<SubscriptionRecord, string>;
  subscriptionPayments!: Table<SubscriptionPaymentRecord, string>;
  activity!: Table<ActivityRecord, string>;
  settings!: Table<AppSetting, string>;
  guestState!: Table<GuestStateRecord, string>;
  syncChanges!: Table<SyncChange, string>;
  syncConflicts!: Table<SyncConflict, string>;

  constructor() {
    super("BudgetNest");
    this.version(3).stores({
      accounts: "&id, updatedAt, deletedAt",
      transactions: "&id, updatedAt, deletedAt, transaction_date, account_id, transfer_group_id",
      budgets: "&id, updatedAt, deletedAt, period",
      goals: "&id, updatedAt, deletedAt, status",
      loans: "&id, updatedAt, deletedAt, status, memberAccountId",
      loanPayments: "&id, updatedAt, deletedAt, loanId, paymentDate",
      subscriptions: "&id, updatedAt, deletedAt, status, nextBillingDate",
      subscriptionPayments: "&id, updatedAt, deletedAt, subscriptionId, paymentDate",
      activity: "&id, updatedAt, entityType, entityId",
      settings: "&id, &key, updatedAt",
      syncChanges: "&id, &changeId, entityType, entityId, operation, syncedAt, updatedAt",
      syncConflicts: "&id, &conflictId, entityType, entityId, status, updatedAt",
    });
    // v4 aligns every IndexedDB index with the actual persisted field names.
    // Dexie rebuilds these indexes without discarding existing records.
    this.version(4).stores({
      accounts: "&id, updatedAt, deletedAt",
      transactions: "&id, updatedAt, deletedAt, transaction_date, account_id, transfer_group_id",
      budgets: "&id, updatedAt, deletedAt, account_id, category, period, start_date, end_date",
      goals: "&id, updatedAt, deletedAt, account_id, status, target_date",
      loans: "&id, updatedAt, deletedAt, account_id, status, start_date, due_date",
      loanPayments: "&id, updatedAt, deletedAt, loan_id, payment_date",
      subscriptions: "&id, updatedAt, deletedAt, account_id, is_active, next_billing_date",
      subscriptionPayments: "&id, updatedAt, deletedAt, subscription_id, billing_date, paid_date",
      activity: "&id, updatedAt, entity_type, entity_id, created_at",
      settings: "&id, &key, updatedAt",
      guestState: "&id, updatedAt",
      syncChanges: "&id, &changeId, entityType, entityId, operation, syncedAt, updatedAt",
      syncConflicts: "&id, &conflictId, entityType, entityId, status, updatedAt",
    });
    // v5 adds explicit cross-platform collections. Existing category strings and
    // aggregate goal balances are deliberately not converted into fabricated records.
    this.version(5).stores({
      accounts: "&id, updatedAt, deletedAt",
      categories: "&id, updatedAt, deletedAt, type, name",
      recurring_rules: "&id, updatedAt, deletedAt, account_id, category_id, is_active, next_occurrence_date",
      transactions: "&id, updatedAt, deletedAt, transaction_date, account_id, transfer_group_id",
      budgets: "&id, updatedAt, deletedAt, account_id, category, period, start_date, end_date",
      goals: "&id, updatedAt, deletedAt, account_id, status, target_date",
      goal_contributions: "&id, updatedAt, deletedAt, goal_id, contributed_at",
      loans: "&id, updatedAt, deletedAt, account_id, status, start_date, due_date",
      loanPayments: "&id, updatedAt, deletedAt, loan_id, payment_date",
      subscriptions: "&id, updatedAt, deletedAt, account_id, is_active, next_billing_date",
      subscriptionPayments: "&id, updatedAt, deletedAt, subscription_id, billing_date, paid_date",
      activity: "&id, updatedAt, entity_type, entity_id, created_at",
      settings: "&id, &key, updatedAt",
      guestState: "&id, updatedAt",
      syncChanges: "&id, &changeId, entityType, entityId, operation, syncedAt, updatedAt",
      syncConflicts: "&id, &conflictId, entityType, entityId, status, updatedAt",
    });
    this.version(6).stores({
      accounts: "&id, updatedAt, deletedAt", categories: "&id, updatedAt, deletedAt, type, name",
      recurring_rules: "&id, updatedAt, deletedAt, account_id, category_id, is_active, next_occurrence_date",
      transactions: "&id, updatedAt, deletedAt, transaction_date, account_id, transfer_group_id",
      budgets: "&id, updatedAt, deletedAt, account_id, category, period, start_date, end_date",
      goals: "&id, updatedAt, deletedAt, account_id, status, target_date",
      goal_contributions: "&id, updatedAt, deletedAt, goal_id, contributed_at",
      loans: "&id, updatedAt, deletedAt, account_id, status, start_date, due_date",
      loanPayments: "&id, updatedAt, deletedAt, loan_id, payment_date",
      subscriptions: "&id, updatedAt, deletedAt, account_id, is_active, next_billing_date",
      subscriptionPayments: "&id, updatedAt, deletedAt, subscription_id, billing_date, paid_date",
      activity: "&id, updatedAt, entity_type, entity_id, created_at",
      settings: "&id, &key, updatedAt", guestState: "&id, updatedAt",
      syncChanges: "&id, &changeId, entityType, entityId, operation, syncedAt, updatedAt",
      syncConflicts: "&id, &conflictId, entityType, entityId, status, updatedAt",
    }).upgrade(async tx => {
      const loansTable = tx.table("loans");
      const paymentsTable = tx.table("loanPayments");
      const transactionsTable = tx.table("transactions");
      type LegacyLoan = { id: string; category?: string; deletedAt?: string; account_id: string; principal_amount: number; name: string; start_date: string; createdAt: string; updatedAt: string };
      type LegacyPayment = { id: string; loan_id: string; amount: number; payment_date: string; deletedAt?: string; createdAt: string; updatedAt: string };
      const loans = await loansTable.toArray() as LegacyLoan[];
      const payments = await paymentsTable.toArray() as LegacyPayment[];
      const transactions = await transactionsTable.toArray() as Array<{ id: string }>;
      const existingIds = new Set(transactions.map(item => item.id));
      const loanById = new Map(loans.map(loan => [loan.id, loan]));
      for (const loan of loans) {
        const category = loan.category || "personal_cash";
        if (!loan.category) await loansTable.put({ ...loan, category });
        if (loan.deletedAt || !["personal_cash", "other"].includes(category)) continue;
        const id = "loan-" + loan.id;
        if (existingIds.has(id)) continue;
        await transactionsTable.put({
          id, account_id: loan.account_id, transaction_type: "income",
          amount: loan.principal_amount, category: "Loan proceeds",
          description: loan.name, transaction_date: loan.start_date,
          transfer_group_id: null, transfer_direction: null,
          createdAt: loan.createdAt, updatedAt: loan.updatedAt,
        });
        existingIds.add(id);
      }
      for (const payment of payments) {
        const loan = loanById.get(payment.loan_id);
        if (!loan || loan.deletedAt || payment.deletedAt) continue;
        const id = "loan-payment-" + payment.id;
        if (existingIds.has(id)) continue;
        await transactionsTable.put({
          id, account_id: loan.account_id, transaction_type: "expense",
          amount: payment.amount, category: "Loan payment",
          description: "Loan payment: " + loan.name,
          transaction_date: payment.payment_date,
          transfer_group_id: null, transfer_direction: null,
          createdAt: payment.createdAt, updatedAt: payment.updatedAt,
        });
        existingIds.add(id);
      }
    });
  }
}

let database: BudgetNestDatabase | undefined;

/** Lazily create IndexedDB only in a browser context; safe to import during SSR. */
export function getLocalDatabase(): BudgetNestDatabase {
  if (typeof window === "undefined") {
    throw new Error("BudgetNest local storage is only available in the browser.");
  }
  database ??= new BudgetNestDatabase();
  return database;
}

export async function closeLocalDatabase(): Promise<void> {
  if (!database) return;
  database.close();
  database = undefined;
}
