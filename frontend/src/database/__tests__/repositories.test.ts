import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, test } from "node:test";
import { strict as assert } from "node:assert";
import {
  closeLocalDatabase,
  getLocalDatabase,
} from "../local-database";
import {
  listLocalActivity,
  saveLocalBudget,
  saveLocalGoal,
  saveLocalLoan,
  saveLocalLoanPayment,
  saveLocalSubscription,
  saveLocalSubscriptionPayment,
  removeLocalSubscriptionPayment,
} from "../repository";

Object.defineProperty(globalThis, "window", { value: { dispatchEvent: () => true }, configurable: true });

async function resetDatabase() {
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
}
afterEach(resetDatabase);

test("v3 records survive the v4 snake_case index migration", async () => {
  const legacy = new Dexie("BudgetNest");
  legacy.version(3).stores({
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
  await legacy.open();
  const now = new Date().toISOString();
  await legacy.table("loans").put({
    id: "loan-1", user_id: "local", account_id: "account-1", name: "Test loan",
    principal_amount: 1000, monthly_interest_rate: 0, interest_type: "reducing_balance",
    term_months: 12, start_date: "2026-01-01", due_date: "2027-01-01", notes: null,
    status: "active", createdAt: now, updatedAt: now,
  });
  await legacy.table("loanPayments").put({
    id: "loan-payment-1", user_id: "local", loan_id: "loan-1", amount: 100,
    principal_paid: 100, interest_paid: 0, payment_date: "2026-01-01",
    notes: null, allocation_method: "automatic", createdAt: now, updatedAt: now,
  });
  await legacy.table("subscriptions").put({
    id: "subscription-1", user_id: "local", account_id: "account-1", name: "Test",
    amount: 100, billing_frequency: "monthly", next_billing_date: "2026-02-01",
    category: null, notes: null, is_active: true, createdAt: now, updatedAt: now,
  });
  await legacy.table("subscriptionPayments").put({
    id: "subscription-payment-1", user_id: "local", subscription_id: "subscription-1",
    amount: 100, billing_date: "2026-01-01", paid_date: "2026-01-01",
    notes: null, createdAt: now, updatedAt: now,
  });
  legacy.close();

  const db = getLocalDatabase();
  await db.open();
  assert.equal((await db.loanPayments.where("loan_id").equals("loan-1").toArray()).length, 1);
  assert.equal((await db.subscriptionPayments.where("subscription_id").equals("subscription-1").toArray()).length, 1);
});

test("loan payment repository records an allocated payment and activity", async () => {
  const loan = await saveLocalLoan({
    user_id: "local", account_id: "account-1", name: "Test loan",
    principal_amount: 1000, monthly_interest_rate: 0, interest_type: "reducing_balance",
    term_months: 12, start_date: "2026-01-01", due_date: "2027-01-01",
    notes: null, status: "active",
  });
  const payment = await saveLocalLoanPayment(loan.id, {
    user_id: "local", amount: 100, payment_date: "2026-01-01", notes: null,
  });
  assert.equal(payment.principal_paid, 100);
  assert.equal(payment.interest_paid, 0);
  assert.ok((await listLocalActivity()).some(item => item.action === "loan.payment_recorded"));
});

test("subscription payment advances and deleting the latest payment restores its billing date", async () => {
  const subscription = await saveLocalSubscription({
    user_id: "local", account_id: "account-1", name: "Monthly service", amount: 100,
    billing_frequency: "monthly", next_billing_date: "2026-01-31",
    category: null, notes: null, is_active: true,
  });
  const payment = await saveLocalSubscriptionPayment(subscription.id, {
    user_id: "local", amount: 100, paid_date: "2026-01-31", notes: null,
  });
  assert.equal((await getLocalDatabase().subscriptions.get(subscription.id))?.next_billing_date, "2026-02-28");
  await removeLocalSubscriptionPayment(subscription.id, payment.id);
  assert.equal((await getLocalDatabase().subscriptions.get(subscription.id))?.next_billing_date, "2026-01-31");
});

test("budget and goal repositories persist records and append activity", async () => {
  await saveLocalBudget({
    user_id: "local", account_id: "account-1", name: "Groceries", category: "Groceries",
    amount: 500, period: "monthly", start_date: "2026-01-01", end_date: null,
  });
  await saveLocalGoal({
    user_id: "local", account_id: "account-1", name: "Emergency fund",
    target_amount: 5000, current_amount: 1000, target_date: null, status: "active",
  });
  const actions = (await listLocalActivity()).map(item => item.action);
  assert.ok(actions.includes("budget.created"));
  assert.ok(actions.includes("goal.created"));
});
