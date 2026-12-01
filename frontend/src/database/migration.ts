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

export type RemoteLoanSnapshot={loans:Array<Record<string,unknown>>;payments:Array<Record<string,unknown>>};
const LOAN_MIGRATION_KEY="local-loans-v1";
export async function ensureLocalLoans(loadRemote:()=>Promise<RemoteLoanSnapshot>){const db=getLocalDatabase(),marker=await db.settings.get(LOAN_MIGRATION_KEY);if(marker?.value===true)return false;const snapshot=await loadRemote();const now=new Date().toISOString();await db.transaction("rw",db.loans,db.loanPayments,db.settings,async()=>{for(const loan of snapshot.loans)await db.loans.put({id:String(loan.id),user_id:String(loan.user_id??"local"),account_id:String(loan.account_id),name:String(loan.name??""),principal_amount:Number(loan.principal_amount??0),monthly_interest_rate:Number(loan.monthly_interest_rate??0),interest_type:loan.interest_type==="flat_rate"?"flat_rate":"reducing_balance",term_months:Number(loan.term_months??0),start_date:String(loan.start_date),due_date:loan.due_date==null?null:String(loan.due_date),notes:loan.notes==null?null:String(loan.notes),status:loan.status==="paid"||loan.status==="paused"?loan.status:"active",createdAt:String(loan.created_at??now),updatedAt:now});for(const p of snapshot.payments)await db.loanPayments.put({id:String(p.id),user_id:String(p.user_id??"local"),loan_id:String(p.loan_id),amount:Number(p.amount??0),principal_paid:Number(p.principal_paid??0),interest_paid:Number(p.interest_paid??0),payment_date:String(p.payment_date),notes:p.notes==null?null:String(p.notes),allocation_method:p.allocation_method==="manual"?"manual":"automatic",createdAt:String(p.created_at??now),updatedAt:now});await db.settings.put({id:LOAN_MIGRATION_KEY,key:LOAN_MIGRATION_KEY,value:true,createdAt:now,updatedAt:now});});return true;}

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
