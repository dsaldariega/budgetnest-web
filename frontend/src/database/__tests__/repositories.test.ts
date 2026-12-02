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
  listLocalRecurringRules,
  saveLocalRecurringRule,
  generateLocalRecurringEntries,
  setLocalRecurringRuleActive,
  removeLocalRecurringRule,
  listLocalGoalContributions,
  saveLocalGoalContribution,
  removeLocalGoalContribution,
  saveLocalBudget,
  saveLocalGoal,
  saveLocalLoan,
  saveLocalLoanPayment,
  removeLocalLoan,
  removeLocalLoanPayment,
  saveLocalSubscription,
  saveLocalSubscriptionPayment,
  removeLocalSubscriptionPayment,
  removeLocalSubscription,
  saveLocalAccount,
  saveLocalTransaction,
  saveLocalTransfer,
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
  assert.equal((await db.loans.get("loan-1"))?.category, "personal_cash");
  assert.equal((await db.transactions.get("loan-loan-1"))?.amount, 1000);
  assert.equal((await db.transactions.get("loan-payment-loan-payment-1"))?.amount, 100);
  assert.equal((await db.subscriptionPayments.where("subscription_id").equals("subscription-1").toArray()).length, 1);
});

test("loan payment repository records an allocated payment and activity", async () => {
  await saveLocalAccount({ id: "account-1", name: "Primary", account_type: "cash", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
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


test("loan proceeds and repayments create linked cashflow transactions and delete safely", async () => {
  await saveLocalAccount({ id: "account-1", name: "Primary", account_type: "cash", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
  const loan = await saveLocalLoan({
    user_id: "local", account_id: "account-1", category: "personal_cash", name: "Personal cash",
    principal_amount: 1000, monthly_interest_rate: 0, interest_type: "flat_rate",
    term_months: 12, start_date: "2026-01-01", due_date: "2027-01-01", notes: null, status: "active",
  });
  const db = getLocalDatabase();
  const proceeds = await db.transactions.get("loan-" + loan.id);
  assert.equal(proceeds?.transaction_type, "income");
  assert.equal(proceeds?.amount, 1000);
  assert.equal(proceeds?.account_id, "account-1");
  const payment = await saveLocalLoanPayment(loan.id, { user_id: "local", amount: 100, payment_date: "2026-02-01", notes: null });
  const expense = await db.transactions.get("loan-payment-" + payment.id);
  assert.equal(expense?.transaction_type, "expense");
  assert.equal(expense?.amount, 100);
  assert.equal(expense?.account_id, "account-1");
  await removeLocalLoanPayment(loan.id, payment.id);
  assert.ok((await db.loanPayments.get(payment.id))?.deletedAt);
  assert.ok((await db.transactions.get("loan-payment-" + payment.id))?.deletedAt);
  await removeLocalLoan(loan.id);
  assert.ok((await db.loans.get(loan.id))?.deletedAt);
  assert.ok((await db.transactions.get("loan-" + loan.id))?.deletedAt);
});

test("asset financing loan categories do not add a principal cash inflow", async () => {
  await saveLocalAccount({ id: "account-1", name: "Primary", account_type: "cash", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
  const loan = await saveLocalLoan({
    user_id: "local", account_id: "account-1", category: "car_auto", name: "Car financing",
    principal_amount: 100000, monthly_interest_rate: 1, interest_type: "flat_rate",
    term_months: 36, start_date: "2026-01-01", due_date: "2029-01-01", notes: null, status: "active",
  });
  assert.equal(await getLocalDatabase().transactions.get("loan-" + loan.id), undefined);
});

test("subscription payment creates a linked expense and deleting the latest payment reverses it", async () => {
  await saveLocalAccount({ id: "account-1", name: "Primary", account_type: "cash", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
  const subscription = await saveLocalSubscription({
    user_id: "local", account_id: "account-1", name: "Monthly service", amount: 100,
    billing_frequency: "monthly", next_billing_date: "2026-01-31",
    category: null, notes: null, is_active: true,
  });
  const payment = await saveLocalSubscriptionPayment(subscription.id, {
    user_id: "local", amount: 100, paid_date: "2026-01-31", notes: null,
  });
  assert.equal((await getLocalDatabase().subscriptions.get(subscription.id))?.next_billing_date, "2026-02-28");
  const db = getLocalDatabase();
  const linked = await db.transactions.get("subscription-payment-" + payment.id);
  assert.equal(linked?.transaction_type, "expense");
  assert.equal(linked?.account_id, "account-1");
  assert.equal(linked?.amount, 100);
  assert.equal(linked?.transaction_date, "2026-01-31");
  await removeLocalSubscriptionPayment(subscription.id, payment.id);
  assert.equal((await db.subscriptions.get(subscription.id))?.next_billing_date, "2026-01-31");
  assert.ok((await db.transactions.get("subscription-payment-" + payment.id))?.deletedAt);
});

test("deleting a subscription tombstones its payment history and linked expense transactions", async () => {
  await saveLocalAccount({ id: "account-1", name: "Primary", account_type: "cash", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
  const subscription = await saveLocalSubscription({ user_id: "local", account_id: "account-1", name: "Cloud storage", amount: 50, billing_frequency: "monthly", next_billing_date: "2026-01-01", category: "Cloud storage", notes: null, is_active: true });
  const payment = await saveLocalSubscriptionPayment(subscription.id, { user_id: "local", amount: 50, paid_date: "2026-01-01", notes: null });
  await removeLocalSubscription(subscription.id);
  const db = getLocalDatabase();
  assert.ok((await db.subscriptions.get(subscription.id))?.deletedAt);
  assert.ok((await db.subscriptionPayments.get(payment.id))?.deletedAt);
  assert.ok((await db.transactions.get("subscription-payment-" + payment.id))?.deletedAt);
});

test("budget and goal repositories persist records and append activity", async () => {
  await saveLocalAccount({ id: "account-1", name: "Primary", account_type: "cash", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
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



test("goal contributions create linked expenses, update progress, and reverse atomically when removed", async () => {
  const account = await saveLocalAccount({ name: "Savings wallet", account_type: "bank", currency: "PHP", opening_balance: 10000, is_archived: false }, false);
  const goal = await saveLocalGoal({ user_id: "local", account_id: account.id, name: "Emergency fund", target_amount: 50000, current_amount: 2000, target_date: null, status: "active" });
  const contribution = await saveLocalGoalContribution({ goal_id: goal.id, amount: 5000, contributed_at: "2026-12-02", note: "Monthly savings" });
  const db = getLocalDatabase();
  const linked = await db.transactions.get("goal-contribution-" + contribution.id);
  assert.equal(linked?.transaction_type, "expense");
  assert.equal(linked?.account_id, account.id);
  assert.equal(linked?.amount, 5000);
  assert.equal((await listLocalGoalContributions(goal.id)).length, 1);
  assert.ok((await listLocalActivity()).some(item => item.action === "goal.contribution_recorded"));
  await removeLocalGoalContribution(goal.id, contribution.id);
  assert.equal((await listLocalGoalContributions(goal.id)).length, 0);
  assert.ok((await db.goal_contributions.get(contribution.id))?.deletedAt);
  assert.ok((await db.transactions.get("goal-contribution-" + contribution.id))?.deletedAt);
  assert.ok((await listLocalActivity()).some(item => item.action === "goal.contribution_deleted"));
});

test("account deletion tombstones account-owned records and both sides of transfers", async () => {
  const account = await saveLocalAccount({
    name: "Primary wallet", account_type: "cash", currency: "PHP",
    opening_balance: 1000, is_archived: false,
  }, false);
  const other = await saveLocalAccount({
    name: "Savings", account_type: "bank", currency: "PHP",
    opening_balance: 0, is_archived: false,
  }, false);
  const transfer = await saveLocalTransfer({
    account_id: account.id, transaction_type: "transfer", amount: 250,
    category: null, description: "Move funds", transaction_date: "2026-12-02",
    destinationAccountId: other.id,
  });
  await saveLocalTransaction({
    account_id: account.id, transaction_type: "expense", amount: 50,
    category: "Food", description: "Lunch", transaction_date: "2026-12-02",
    transfer_group_id: null, transfer_direction: null,
  }, false);
  const db = getLocalDatabase();
  const now = new Date().toISOString();
  await db.budgets.put({ id: "budget-a", user_id: "local", account_id: account.id, name: "Food", category: "Food", amount: 100, period: "monthly", start_date: "2026-12-01", end_date: null, createdAt: now, updatedAt: now });
  await db.goals.put({ id: "goal-a", user_id: "local", account_id: account.id, name: "Emergency", target_amount: 1000, current_amount: 100, target_date: null, status: "active", createdAt: now, updatedAt: now });
  await db.goal_contributions.put({ id: "contribution-a", goal_id: "goal-a", amount: 100, contributed_at: now, note: null, createdAt: now, updatedAt: now });
  await db.loans.put({ id: "loan-a", user_id: "local", account_id: account.id, name: "Loan", principal_amount: 1000, monthly_interest_rate: 0, interest_type: "flat_rate", term_months: 1, start_date: "2026-12-01", due_date: null, notes: null, status: "active", createdAt: now, updatedAt: now });
  await db.loanPayments.put({ id: "loan-payment-a", user_id: "local", loan_id: "loan-a", amount: 100, principal_paid: 100, interest_paid: 0, payment_date: "2026-12-02", notes: null, allocation_method: "automatic", createdAt: now, updatedAt: now });
  await db.subscriptions.put({ id: "subscription-a", user_id: "local", account_id: account.id, name: "Service", amount: 100, billing_frequency: "monthly", next_billing_date: "2027-01-01", category: null, notes: null, is_active: true, createdAt: now, updatedAt: now });
  await db.subscriptionPayments.put({ id: "subscription-payment-a", user_id: "local", subscription_id: "subscription-a", amount: 100, billing_date: "2026-12-01", paid_date: "2026-12-02", notes: null, createdAt: now, updatedAt: now });
  await db.recurring_rules.put({ id: "recurring-a", name: "Salary", type: "income", amount: 1000, account_id: account.id, category_id: "salary", frequency: "monthly", interval_count: 1, start_date: "2026-12-01", next_occurrence_date: "2027-01-01", end_date: null, is_active: true, notes: null, createdAt: now, updatedAt: now });

  const { deleteLocalAccount } = await import("../account-repository");
  const impact = await deleteLocalAccount(account.id);
  assert.deepEqual(impact, {
    transactions: 3, budgets: 1, goals: 1, goalContributions: 1,
    loans: 1, loanPayments: 1, subscriptions: 1, subscriptionPayments: 1, recurringRules: 1,
  });
  assert.ok((await db.accounts.get(account.id))?.deletedAt);
  assert.ok((await db.transactions.get(transfer.source.id))?.deletedAt);
  assert.ok((await db.transactions.get(transfer.destination.id))?.deletedAt);
  assert.ok((await db.transactions.toArray()).find(row => row.account_id === account.id && row.transaction_type === "expense")?.deletedAt);
  assert.ok((await db.budgets.get("budget-a"))?.deletedAt);
  assert.ok((await db.goals.get("goal-a"))?.deletedAt);
  assert.ok((await db.goal_contributions.get("contribution-a"))?.deletedAt);
  assert.ok((await db.loans.get("loan-a"))?.deletedAt);
  assert.ok((await db.loanPayments.get("loan-payment-a"))?.deletedAt);
  assert.ok((await db.subscriptions.get("subscription-a"))?.deletedAt);
  assert.ok((await db.subscriptionPayments.get("subscription-payment-a"))?.deletedAt);
  assert.ok((await db.recurring_rules.get("recurring-a"))?.deletedAt);
  assert.ok(await db.accounts.get(other.id));
});

test("transaction create rejects invalid amount and unavailable account", async () => {
  const { saveLocalAccount } = await import("../repository");
  const account = await saveLocalAccount({ name: "Cash", account_type: "cash", currency: "PHP", opening_balance: 0, is_archived: true }, false);
  await assert.rejects(() => saveLocalTransaction({
    account_id: account.id, transaction_type: "expense", amount: 0,
    category: "Food", description: null, transaction_date: "2026-12-02",
    transfer_group_id: null, transfer_direction: null,
  }), /active account|amount/i);
});

test("recurring generation creates local transactions once and advances the anchored schedule", async () => {
  const account = await saveLocalAccount({ name: "Primary", account_type: "bank", currency: "PHP", opening_balance: 0, is_archived: false }, false);
  const rule = await saveLocalRecurringRule({
    name: "Monthly salary", type: "income", amount: 25000, account_id: account.id,
    category_id: "Salary", frequency: "monthly", interval_count: 1,
    start_date: "2026-01-31", end_date: null,
  });
  const first = await generateLocalRecurringEntries("2026-02-28");
  assert.deepEqual(first, { generatedCount: 2, skippedCount: 0 });
  const db = getLocalDatabase();
  const rows = (await db.transactions.toArray()).filter(row => row.recurring_rule_id === rule.id);
  assert.deepEqual(rows.map(row => row.transaction_date).sort(), ["2026-01-31", "2026-02-28"]);
  assert.ok(rows.every(row => row.transaction_type === "income" && row.amount === 25000 && row.category === "Salary"));
  assert.equal((await db.recurring_rules.get(rule.id))?.next_occurrence_date, "2026-03-31");
  const repeat = await generateLocalRecurringEntries("2026-02-28");
  assert.deepEqual(repeat, { generatedCount: 0, skippedCount: 0 });
  await db.recurring_rules.update(rule.id, { next_occurrence_date: "2026-01-31" });
  const replay = await generateLocalRecurringEntries("2026-02-28");
  assert.deepEqual(replay, { generatedCount: 0, skippedCount: 2 });
});

test("recurring rules can pause, resume, and be deleted without deleting generated history", async () => {
  const account = await saveLocalAccount({ name: "Cash", account_type: "cash", currency: "PHP", opening_balance: 0, is_archived: false }, false);
  const rule = await saveLocalRecurringRule({
    name: "Weekly groceries", type: "expense", amount: 500, account_id: account.id,
    category_id: "Groceries", frequency: "weekly", interval_count: 1,
    start_date: "2026-12-01",
  });
  await setLocalRecurringRuleActive(rule.id, false);
  assert.equal((await listLocalRecurringRules()).find(item => item.id === rule.id)?.is_active, false);
  assert.deepEqual(await generateLocalRecurringEntries("2026-12-31"), { generatedCount: 0, skippedCount: 0 });
  await setLocalRecurringRuleActive(rule.id, true);
  assert.equal((await generateLocalRecurringEntries("2026-12-01")).generatedCount, 1);
  const generatedId = "recurring-" + rule.id + "-2026-12-01";
  await removeLocalRecurringRule(rule.id);
  assert.ok((await getLocalDatabase().recurring_rules.get(rule.id))?.deletedAt);
  assert.ok(await getLocalDatabase().transactions.get(generatedId));
});
