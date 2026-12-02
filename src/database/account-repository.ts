import type { Table } from "dexie";
import { getLocalDatabase, type LocalRecord } from "./local-database";
import { recordLocalActivity } from "./repository";

export type LocalAccountDeleteImpact = {
  transactions: number;
  budgets: number;
  goals: number;
  goalContributions: number;
  loans: number;
  loanPayments: number;
  subscriptions: number;
  subscriptionPayments: number;
  recurringRules: number;
};

function activeRows<T extends LocalRecord>(rows: T[]): T[] {
  return rows.filter((row) => !row.deletedAt);
}

export async function getLocalAccountDeleteImpact(accountId: string): Promise<LocalAccountDeleteImpact> {
  const db = getLocalDatabase();
  const account = await db.accounts.get(accountId);
  if (!account || account.deletedAt) throw new Error("Account could not be found.");

  const [allTransactions, budgets, goals, loans, subscriptions, recurringRules] = await Promise.all([
    db.transactions.toArray(),
    db.budgets.where("account_id").equals(accountId).toArray(),
    db.goals.where("account_id").equals(accountId).toArray(),
    db.loans.where("account_id").equals(accountId).toArray(),
    db.subscriptions.where("account_id").equals(accountId).toArray(),
    db.recurring_rules.where("account_id").equals(accountId).toArray(),
  ]);
  const accountTransactions = activeRows(allTransactions);
  const groupIds = new Set(accountTransactions.filter((row) => row.account_id === accountId && row.transfer_group_id).map((row) => row.transfer_group_id!));
  const transactions = accountTransactions.filter((row) => row.account_id === accountId || (row.transfer_group_id && groupIds.has(row.transfer_group_id)));
  const goalIds = activeRows(goals).map((row) => row.id);
  const loanIds = activeRows(loans).map((row) => row.id);
  const subscriptionIds = activeRows(subscriptions).map((row) => row.id);
  const [goalContributions, loanPayments, subscriptionPayments] = await Promise.all([
    goalIds.length ? db.goal_contributions.where("goal_id").anyOf(goalIds).toArray() : Promise.resolve([]),
    loanIds.length ? db.loanPayments.where("loan_id").anyOf(loanIds).toArray() : Promise.resolve([]),
    subscriptionIds.length ? db.subscriptionPayments.where("subscription_id").anyOf(subscriptionIds).toArray() : Promise.resolve([]),
  ]);

  return {
    transactions: transactions.length,
    budgets: activeRows(budgets).length,
    goals: goalIds.length,
    goalContributions: activeRows(goalContributions).length,
    loans: loanIds.length,
    loanPayments: activeRows(loanPayments).length,
    subscriptions: subscriptionIds.length,
    subscriptionPayments: activeRows(subscriptionPayments).length,
    recurringRules: activeRows(recurringRules).length,
  };
}

async function tombstone<T extends LocalRecord>(table: Table<T, string>, rows: T[], deletedAt: string) {
  for (const row of rows) {
    if (!row.deletedAt) await table.put({ ...row, updatedAt: deletedAt, deletedAt });
  }
}

/** Soft-delete an account and every account-owned record atomically.
 * Transfer pairs are always deleted together; tombstones remain available to sync/backup.
 */
export async function deleteLocalAccount(accountId: string): Promise<LocalAccountDeleteImpact> {
  const db = getLocalDatabase();
  const impact = await getLocalAccountDeleteImpact(accountId);
  const now = new Date().toISOString();

  await db.transaction("rw", [
    db.accounts, db.transactions, db.budgets, db.goals, db.goal_contributions,
    db.loans, db.loanPayments, db.subscriptions, db.subscriptionPayments, db.recurring_rules,
  ], async () => {
    const account = await db.accounts.get(accountId);
    if (!account || account.deletedAt) throw new Error("Account could not be found.");

    const [transactions, budgets, goals, loans, subscriptions, recurringRules] = await Promise.all([
      db.transactions.toArray(),
      db.budgets.where("account_id").equals(accountId).toArray(),
      db.goals.where("account_id").equals(accountId).toArray(),
      db.loans.where("account_id").equals(accountId).toArray(),
      db.subscriptions.where("account_id").equals(accountId).toArray(),
      db.recurring_rules.where("account_id").equals(accountId).toArray(),
    ]);
    const groupIds = new Set(transactions.filter((row) => !row.deletedAt && row.account_id === accountId && row.transfer_group_id).map((row) => row.transfer_group_id!));
    const affectedTransactions = transactions.filter((row) => !row.deletedAt && (row.account_id === accountId || (row.transfer_group_id && groupIds.has(row.transfer_group_id))));
    const goalIds = activeRows(goals).map((row) => row.id);
    const loanIds = activeRows(loans).map((row) => row.id);
    const subscriptionIds = activeRows(subscriptions).map((row) => row.id);
    const [contributions, loanPayments, subscriptionPayments] = await Promise.all([
      goalIds.length ? db.goal_contributions.where("goal_id").anyOf(goalIds).toArray() : Promise.resolve([]),
      loanIds.length ? db.loanPayments.where("loan_id").anyOf(loanIds).toArray() : Promise.resolve([]),
      subscriptionIds.length ? db.subscriptionPayments.where("subscription_id").anyOf(subscriptionIds).toArray() : Promise.resolve([]),
    ]);

    await tombstone(db.transactions, affectedTransactions, now);
    await tombstone(db.budgets, budgets, now);
    await tombstone(db.goal_contributions, contributions, now);
    await tombstone(db.goals, goals, now);
    await tombstone(db.loanPayments, loanPayments, now);
    await tombstone(db.loans, loans, now);
    await tombstone(db.subscriptionPayments, subscriptionPayments, now);
    await tombstone(db.subscriptions, subscriptions, now);
    await tombstone(db.recurring_rules, recurringRules, now);
    await db.accounts.put({ ...account, updatedAt: now, deletedAt: now });
  });

  await recordLocalActivity("account.deleted", "account", accountId, impact);
  return impact;
}
