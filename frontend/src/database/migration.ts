count.account_type as never, currency: String(account.currency ?? snapshot.defaultCurrency ?? "PHP"), opening_balance: Number(account.opening_balance ?? 0), is_archived: Boolean(account.is_archived) });
    for (const transaction of snapshot.transactions) await saveLocalTransaction({ id: String(transaction.id), account_id: String(transaction.account_id), transaction_type: transaction.transaction_type as never, amount: Number(transaction.amount ?? 0), category: transaction.category == null ? null : String(transaction.category), description: transaction.description == null ? null : String(transaction.description), transaction_date: String(transaction.transaction_date), transfer_group_id: transaction.transfer_group_id == null ? null : String(transaction.transfer_group_id), transfer_direction: transaction.transfer_direction == null ? null : transaction.transfer_direction as never });
    const now = new Date().toISOString(); await db.settings.put({ id: MIGRATION_KEY, key: MIGRATION_KEY, value: true, createdAt: now, updatedAt: now });
    if (snapshot.defaultCurrency) await db.settings.put({ id: "defaultCurrency", key: "defaultCurrency", value: snapshot.defaultCurrency, createdAt: now, updatedAt: now });
  }); return true;
}

export async function ensureLocalBudgets(loadRemote: () => Promise<{ budgets: Array<Record<string, unknown>> }>) {
  const db = getLocalDatabase(); const marker = await db.settings.get(BUDGETS_KEY); if (marker?.value === true) return false;
  const snapshot = await loadRemote(); const now = new Date().toISOString();
  await db.transaction("rw", db.budgets, db.settings, async () => {
    for (const budget of snapshot.budgets) await saveLocalBudget({ id: String(budget.id), account_id: String(budget.account_id), name: String(budget.name ?? ""), category: String(budget.category ?? ""), amount: Number(budget.amount ?? 0), period: budget.period as never, start_date: String(budget.start_date), end_date: budget.end_date == null ? null : String(budget.end_date) });
    await db.settings.put({ id: BUDGETS_KEY, key: BUDGETS_KEY, value: true, createdAt: now, updatedAt: now });
  }); return true;
}
export async function ensureLocalGoals(loadRemote: () => Promise<{ goals: Array<Record<string, unknown>> }>) {
  const db = getLocalDatabase(); const marker = await db.settings.get(GOALS_KEY); if (marker?.value === true) return false;
  const snapshot = await loadRemote(); const now = new Date().toISOString();
  await db.transaction("rw", db.goals, db.settings, async () => {
    for (const goal of snapshot.goals) await saveLocalGoal({ id: String(goal.id), account_id: String(goal.account_id), name: String(goal.name ?? ""), target_amount: Number(goal.target_amount ?? 0), current_amount: Number(goal.current_amount ?? 0), target_date: goal.target_date == null ? null : String(goal.target_date), status: goal.status as never });
    await db.settings.put({ id: GOALS_KEY, key: GOALS_KEY, value: true, createdAt: now, updatedAt: now });
  }); return true;
}
