import { getLocalDatabase, isLoanCategory, type BudgetRecord, type GoalRecord, type ActivityRecord } from "./local-database";
import { saveLocalAccount, saveLocalTransaction } from "./repository";
import type { TransactionRecord } from "./local-database";
export type RemoteFinancialSnapshot = { accounts: Array<Record<string, unknown>>; transactions: Array<Record<string, unknown>>; defaultCurrency?: string; };
const MIGRATION_KEY = "local-financial-data-v1";
export async function ensureLocalFinancialData(loadRemote: () => Promise<RemoteFinancialSnapshot>) {
  const db = getLocalDatabase(); const marker = await db.settings.get(MIGRATION_KEY); if (marker?.value === true) return false;
  const snapshot = await loadRemote();
  await db.transaction("rw", db.accounts, db.transactions, db.settings, async () => {
    for (const account of snapshot.accounts) await saveLocalAccount({ id: String(account.id), name: String(account.name ?? ""), account_type: account.account_type as never, currency: String(account.currency ?? snapshot.defaultCurrency ?? "PHP"), opening_balance: Number(account.opening_balance ?? 0), is_archived: Boolean(account.is_archived) }, false);
    const transferRows = snapshot.transactions.filter((item) => item.transaction_type === "transfer");
    const regularRows = snapshot.transactions.filter((item) => item.transaction_type !== "transfer");
    for (const transaction of regularRows) {
      await saveLocalTransaction({
        id: String(transaction.id), account_id: String(transaction.account_id),
        transaction_type: transaction.transaction_type as "income" | "expense",
        amount: Number(transaction.amount ?? 0),
        category: transaction.category == null ? null : String(transaction.category),
        description: transaction.description == null ? null : String(transaction.description),
        transaction_date: String(transaction.transaction_date),
        transfer_group_id: null, transfer_direction: null,
      }, false);
    }

    const transferGroups = new Map<string, Record<string, unknown>[]>();
    for (const item of transferRows) {
      const groupId = String(item.transfer_group_id ?? "");
      if (!groupId) throw new Error("Transfer migration stopped: a transfer is missing its group ID.");
      const group = transferGroups.get(groupId) ?? [];
      group.push(item);
      transferGroups.set(groupId, group);
    }
    const migratedTransfers: TransactionRecord[] = [];
    for (const [groupId, group] of transferGroups) {
      const outgoing = group.filter((item) => item.transfer_direction === "out");
      const incoming = group.filter((item) => item.transfer_direction === "in");
      if (group.length !== 2 || outgoing.length !== 1 || incoming.length !== 1) {
        throw new Error(`Transfer migration stopped: transfer group ${groupId} must contain one outgoing and one incoming entry.`);
      }
      const source = outgoing[0]!;
      const destination = incoming[0]!;
      const sourceAccountId = String(source.account_id ?? "");
      const destinationAccountId = String(destination.account_id ?? "");
      const amount = Number(source.amount);
      const destinationAmount = Number(destination.amount);
      const transactionDate = String(source.transaction_date ?? "");
      if (!source.id || !destination.id || !sourceAccountId || !destinationAccountId ||
          sourceAccountId === destinationAccountId || !Number.isFinite(amount) || amount <= 0 ||
          amount !== destinationAmount || transactionDate !== String(destination.transaction_date ?? "")) {
        throw new Error(`Transfer migration stopped: transfer group ${groupId} contains inconsistent entries.`);
      }
      const [sourceAccount, destinationAccount] = await Promise.all([
        db.accounts.get(sourceAccountId), db.accounts.get(destinationAccountId),
      ]);
      const sourceDeletedAt = source.deleted_at == null ? null : String(source.deleted_at);
      const destinationDeletedAt = destination.deleted_at == null ? null : String(destination.deleted_at);
      if (!sourceAccount || sourceAccount.deletedAt ||
          !destinationAccount || destinationAccount.deletedAt ||
          sourceAccount.currency !== destinationAccount.currency ||
          sourceDeletedAt !== destinationDeletedAt) {
        throw new Error(`Transfer migration stopped: transfer group ${groupId} references incompatible accounts or inconsistent deletion state.`);
      }
      for (const [item, direction] of [[source, "out"], [destination, "in"]] as const) {
        const createdAt = String(item.created_at ?? new Date().toISOString());
        migratedTransfers.push({
          id: String(item.id), account_id: String(item.account_id), transaction_type: "transfer",
          amount, category: null, description: item.description == null ? null : String(item.description),
          transaction_date: String(item.transaction_date), transfer_group_id: groupId,
          transfer_direction: direction, createdAt,
          updatedAt: String(item.updated_at ?? createdAt),
          ...(item.deleted_at == null ? {} : { deletedAt: String(item.deleted_at) }),
        });
      }
    }
    if (migratedTransfers.length) await db.transactions.bulkPut(migratedTransfers);
    const now = new Date().toISOString(); await db.settings.put({ id: MIGRATION_KEY, key: MIGRATION_KEY, value: true, createdAt: now, updatedAt: now });
    if (snapshot.defaultCurrency) await db.settings.put({ id: "defaultCurrency", key: "defaultCurrency", value: snapshot.defaultCurrency, createdAt: now, updatedAt: now });
  }); return true;
}

export type RemoteLoanSnapshot={loans:Array<Record<string,unknown>>;payments:Array<Record<string,unknown>>};
const LOAN_MIGRATION_KEY="local-loans-v1";
export async function ensureLocalLoans(loadRemote:()=>Promise<RemoteLoanSnapshot>){const db=getLocalDatabase(),marker=await db.settings.get(LOAN_MIGRATION_KEY);if(marker?.value===true)return false;const snapshot=await loadRemote();const now=new Date().toISOString();await db.transaction("rw",db.loans,db.loanPayments,db.settings,async()=>{for(const loan of snapshot.loans)await db.loans.put({id:String(loan.id),user_id:String(loan.user_id??"local"),account_id:String(loan.account_id),category:isLoanCategory(loan.category)?loan.category:"personal_cash",name:String(loan.name??""),principal_amount:Number(loan.principal_amount??0),monthly_interest_rate:Number(loan.monthly_interest_rate??0),interest_type:loan.interest_type==="flat_rate"?"flat_rate":"reducing_balance",term_months:Number(loan.term_months??0),start_date:String(loan.start_date),due_date:loan.due_date==null?null:String(loan.due_date),notes:loan.notes==null?null:String(loan.notes),status:loan.status==="paid"||loan.status==="paused"?loan.status:"active",createdAt:String(loan.created_at??now),updatedAt:now});for(const p of snapshot.payments)await db.loanPayments.put({id:String(p.id),user_id:String(p.user_id??"local"),loan_id:String(p.loan_id),amount:Number(p.amount??0),principal_paid:Number(p.principal_paid??0),interest_paid:Number(p.interest_paid??0),payment_date:String(p.payment_date),notes:p.notes==null?null:String(p.notes),allocation_method:p.allocation_method==="manual"?"manual":"automatic",createdAt:String(p.created_at??now),updatedAt:now});await db.settings.put({id:LOAN_MIGRATION_KEY,key:LOAN_MIGRATION_KEY,value:true,createdAt:now,updatedAt:now});});return true;}

export type RemoteSubscriptionSnapshot={subscriptions:Array<Record<string,unknown>>;payments:Array<Record<string,unknown>>};
const SUBSCRIPTION_MIGRATION_KEY="local-subscriptions-v1";
export async function ensureLocalSubscriptions(loadRemote:()=>Promise<RemoteSubscriptionSnapshot>){
 const db=getLocalDatabase(),marker=await db.settings.get(SUBSCRIPTION_MIGRATION_KEY);if(marker?.value===true)return false;const snapshot=await loadRemote();const now=new Date().toISOString();
 await db.transaction("rw",db.subscriptions,db.subscriptionPayments,db.settings,async()=>{
  for(const s of snapshot.subscriptions) await db.subscriptions.put({id:String(s.id),user_id:String(s.user_id??"local"),account_id:String(s.account_id),name:String(s.name??""),amount:Number(s.amount??0),billing_frequency:(s.billing_frequency==="weekly"||s.billing_frequency==="quarterly"||s.billing_frequency==="yearly"?s.billing_frequency:"monthly"),next_billing_date:String(s.next_billing_date),category:s.category==null?null:String(s.category),notes:s.notes==null?null:String(s.notes),is_active:Boolean(s.is_active),createdAt:String(s.created_at??now),updatedAt:now});
  for(const p of snapshot.payments) await db.subscriptionPayments.put({id:String(p.id),user_id:String(p.user_id??"local"),subscription_id:String(p.subscription_id),amount:Number(p.amount??0),billing_date:String(p.billing_date),paid_date:String(p.paid_date),notes:p.notes==null?null:String(p.notes),createdAt:String(p.created_at??now),updatedAt:now});
  await db.settings.put({id:SUBSCRIPTION_MIGRATION_KEY,key:SUBSCRIPTION_MIGRATION_KEY,value:true,createdAt:now,updatedAt:now});
 }); return true;
}


export type RemoteBudgetSnapshot = { budgets: Array<Record<string, unknown>> };
export type RemoteGoalSnapshot = { goals: Array<Record<string, unknown>> };
export type RemoteActivitySnapshot = { activities: Array<Record<string, unknown>> };
async function migrationMarker(key: string) {
  const db = getLocalDatabase();
  return (await db.settings.get(key))?.value === true;
}
export async function ensureLocalBudgets(loadRemote: () => Promise<RemoteBudgetSnapshot>) {
  const db = getLocalDatabase(), key = "local-budgets-v1";
  if (await migrationMarker(key)) return false;
  const snapshot = await loadRemote();
  const now = new Date().toISOString();
  const rows: BudgetRecord[] = snapshot.budgets.map((item) => {
    const id = String(item.id ?? "");
    const accountId = String(item.account_id ?? "");
    const amount = Number(item.amount);
    const period = item.period;
    if (!id || !accountId || !Number.isFinite(amount) || amount <= 0 ||
      !["weekly", "monthly", "yearly", "custom"].includes(String(period)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(item.start_date ?? ""))) {
      throw new Error("Budget migration stopped: a remote budget contains invalid required fields.");
    }
    return {
      id, user_id: String(item.user_id ?? "local"), account_id: accountId,
      name: String(item.name ?? ""), category: String(item.category ?? ""), amount,
      period: period as BudgetRecord["period"], start_date: String(item.start_date),
      end_date: item.end_date == null ? null : String(item.end_date),
      createdAt: String(item.created_at ?? now), updatedAt: now,
    };
  });
  await db.transaction("rw", db.budgets, db.settings, async () => {
    await db.budgets.bulkPut(rows);
    await db.settings.put({ id: key, key, value: true, createdAt: now, updatedAt: now });
  });
  return true;
}
export async function ensureLocalGoals(loadRemote: () => Promise<RemoteGoalSnapshot>) {
  const db = getLocalDatabase(), key = "local-goals-v1";
  if (await migrationMarker(key)) return false;
  const snapshot = await loadRemote();
  const now = new Date().toISOString();
  const rows: GoalRecord[] = snapshot.goals.map((item) => {
    const id = String(item.id ?? "");
    const accountId = String(item.account_id ?? "");
    const target = Number(item.target_amount), current = Number(item.current_amount ?? 0);
    if (!id || !accountId || !Number.isFinite(target) || target <= 0 ||
      !Number.isFinite(current) || current < 0 || current > target) {
      throw new Error("Savings goal migration stopped: a remote goal contains invalid required fields.");
    }
    const status = item.status === "completed" || item.status === "paused" ? item.status : "active";
    return {
      id, user_id: String(item.user_id ?? "local"), account_id: accountId,
      name: String(item.name ?? ""), target_amount: target, current_amount: current,
      target_date: item.target_date == null ? null : String(item.target_date),
      status, createdAt: String(item.created_at ?? now), updatedAt: now,
    };
  });
  await db.transaction("rw", db.goals, db.settings, async () => {
    await db.goals.bulkPut(rows);
    await db.settings.put({ id: key, key, value: true, createdAt: now, updatedAt: now });
  });
  return true;
}
export async function ensureLocalActivity(loadRemote: () => Promise<RemoteActivitySnapshot>) {
  const db = getLocalDatabase(), key = "local-activity-v1";
  if (await migrationMarker(key)) return false;
  const snapshot = await loadRemote();
  const now = new Date().toISOString();
  const rows: ActivityRecord[] = snapshot.activities.map((item) => {
    const createdAt = String(item.created_at ?? now);
    return {
      id: String(item.id ?? crypto.randomUUID()),
      action: String(item.action ?? "activity.recorded"),
      entity_type: item.entity_type == null ? null : String(item.entity_type),
      entity_id: item.entity_id == null ? null : String(item.entity_id),
      details: item.details && typeof item.details === "object" ? item.details as Record<string, unknown> : {},
      created_at: createdAt, createdAt, updatedAt: now,
    };
  });
  await db.transaction("rw", db.activity, db.settings, async () => {
    await db.activity.bulkPut(rows);
    await db.settings.put({ id: key, key, value: true, createdAt: now, updatedAt: now });
  });
  return true;
}
