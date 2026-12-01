import { getLocalDatabase } from "./local-database";
import { saveLocalAccount, saveLocalTransaction } from "./repository";
export type RemoteFinancialSnapshot = { accounts: Array<Record<string, unknown>>; transactions: Array<Record<string, unknown>>; defaultCurrency?: string; };
const MIGRATION_KEY = "local-financial-data-v1";
export async function ensureLocalFinancialData(loadRemote: () => Promise<RemoteFinancialSnapshot>) {
  const db = getLocalDatabase(); const marker = await db.settings.get(MIGRATION_KEY); if (marker?.value === true) return false;
  const snapshot = await loadRemote();
  await db.transaction("rw", db.accounts, db.transactions, db.settings, async () => {
    for (const account of snapshot.accounts) await saveLocalAccount({ id: String(account.id), name: String(account.name ?? ""), account_type: account.account_type as never, currency: String(account.currency ?? snapshot.defaultCurrency ?? "PHP"), opening_balance: Number(account.opening_balance ?? 0), is_archived: Boolean(account.is_archived) });
    for (const transaction of snapshot.transactions) await saveLocalTransaction({ id: String(transaction.id), account_id: String(transaction.account_id), transaction_type: transaction.transaction_type as never, amount: Number(transaction.amount ?? 0), category: transaction.category == null ? null : String(transaction.category), description: transaction.description == null ? null : String(transaction.description), transaction_date: String(transaction.transaction_date), transfer_group_id: transaction.transfer_group_id == null ? null : String(transaction.transfer_group_id), transfer_direction: transaction.transfer_direction == null ? null : transaction.transfer_direction as never });
    const now = new Date().toISOString(); await db.settings.put({ id: MIGRATION_KEY, key: MIGRATION_KEY, value: true, createdAt: now, updatedAt: now });
    if (snapshot.defaultCurrency) await db.settings.put({ id: "defaultCurrency", key: "defaultCurrency", value: snapshot.defaultCurrency, createdAt: now, updatedAt: now });
  }); return true;
}
