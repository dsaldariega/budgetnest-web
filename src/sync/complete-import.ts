import { getLocalDatabase, type TransactionRecord, type LoanPaymentRecord, type TransferDirection, type LoanAllocationMethod } from "../database/local-database";
import { fromMinorUnits, validateCanonicalSnapshot, type CanonicalRecord, type CanonicalSnapshot } from "./contract";
import { currencyExponent } from "./adapters";

const DATA_TABLES = ["accounts","categories","recurring_rules","transactions","budgets","goals","goal_contributions","subscriptions","subscriptionPayments","loans","loanPayments","activity","guestState"] as const;
const RESTORE_TABLES = [...DATA_TABLES,"settings","syncChanges","syncConflicts"] as const;
const deleted = (r: CanonicalRecord) => r.deletedAt ? { deletedAt: r.deletedAt } : {};
const transferDirection = (value: unknown): TransferDirection | null =>
  value === "in" ? "in" : value === "out" ? "out" : null;
const loanAllocationMethod = (value: unknown): LoanAllocationMethod => {
  if (value === undefined || value === "automatic") return "automatic";
  if (value === "manual") return "manual";
  throw new Error("Canonical loan payment has an invalid allocation method.");
};
const str = (r: CanonicalRecord, key: string, label: string) => {
  const v = r[key];
  if (typeof v !== "string" || !v.trim()) throw new Error("Canonical " + label + " is missing " + key + ".");
  return v;
};
const money = (r: CanonicalRecord, key: string, currency: string, label: string) => {
  const v = r[key];
  if (!Number.isSafeInteger(v) || (v as number) < 0) throw new Error("Canonical " + label + " has invalid " + key + ".");
  return fromMinorUnits(v as number, currencyExponent(currency));
};
function categoryName(categories: Map<string, CanonicalRecord>, id: unknown, label: string) {
  if (id == null) return null;
  if (typeof id !== "string") throw new Error("Canonical " + label + " has an invalid category reference.");
  const category = categories.get(id);
  if (!category) throw new Error("Canonical " + label + " references missing category " + id + ".");
  return str(category, "name", "category " + id);
}

export async function restoreCompleteWebCanonicalSnapshot(snapshot: CanonicalSnapshot): Promise<void> {
  validateCanonicalSnapshot(snapshot);
  const db = getLocalDatabase();
  const c = snapshot.collections;
  const accounts = new Map((c.accounts ?? []).map(r => [r.id, r]));
  const categories = new Map((c.categories ?? []).map(r => [r.id, r]));
  const goals = new Map((c.savings_goals ?? []).map(r => [r.id, r]));
  const loans = new Map((c.loans ?? []).map(r => [r.id, r]));
  const subscriptions = new Map((c.subscriptions ?? []).map(r => [r.id, r]));

  const localAccounts = (c.accounts ?? []).map(r => {
    const currency = str(r, "currencyCode", "account " + r.id).toUpperCase();
    return { id:r.id, name:str(r,"name","account "+r.id), account_type:str(r,"accountType","account "+r.id) as "cash"|"bank"|"e_wallet"|"credit"|"investment"|"other", currency, opening_balance:money(r,"openingBalanceMinor",currency,"account "+r.id), is_archived:r.isArchived===true, createdAt:r.createdAt, updatedAt:r.updatedAt, ...deleted(r) };
  });
  const localCategories = (c.categories ?? []).map(r => ({ id:r.id, name:str(r,"name","category "+r.id), type:str(r,"type","category "+r.id) as "income"|"expense", icon:typeof r.icon==="string"?r.icon:null, color:typeof r.color==="string"?r.color:null, source_name:typeof r.sourceName==="string"?r.sourceName:null, is_system:r.isSystem===true, createdAt:r.createdAt, updatedAt:r.updatedAt, ...deleted(r) }));
  const localRecurring = (c.recurring_rules ?? []).map(r => {
    const a=accounts.get(String(r.accountId)); if(!a) throw new Error("Recurring rule "+r.id+" references missing account.");
    const currency=str(a,"currencyCode","account "+a.id);
    return { id:r.id,name:str(r,"name","recurring rule "+r.id),type:str(r,"type","recurring rule "+r.id) as "income"|"expense",amount:money(r,"amountMinor",currency,"recurring rule "+r.id),account_id:String(r.accountId),category_id:categoryName(categories,r.categoryId,"recurring rule "+r.id) ?? "",frequency:str(r,"frequency","recurring rule "+r.id) as "daily"|"weekly"|"monthly"|"yearly",interval_count:Number(r.intervalCount),start_date:str(r,"startDate","recurring rule "+r.id),next_occurrence_date:str(r,"nextOccurrenceDate","recurring rule "+r.id),end_date:typeof r.endDate==="string"?r.endDate:null,is_active:r.isActive===true,notes:typeof r.notes==="string"?r.notes:null,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r) };
  });
  const localTransactions: TransactionRecord[] = (c.transactions ?? []).map(r => {
    const a=accounts.get(String(r.accountId)); if(!a) throw new Error("Transaction "+r.id+" references missing account.");
    const currency=str(a,"currencyCode","account "+a.id); if(currencyExponent(currency)!==2) throw new Error("Transaction "+r.id+" uses "+currency+"; web transactions require two decimal places.");
    return { id:r.id,account_id:String(r.accountId),transaction_type:str(r,"type","transaction "+r.id) as "income"|"expense"|"transfer",amount:money(r,"amountMinor",currency,"transaction "+r.id),category:categoryName(categories,r.categoryId,"transaction "+r.id),description:typeof r.description==="string"?r.description:null,transaction_date:str(r,"occurredAt","transaction "+r.id),transfer_group_id:typeof r.transferGroupId==="string"?r.transferGroupId:null,transfer_direction:transferDirection(r.transferDirection),createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r) };
  });
  const localBudgets=(c.budgets??[]).map(r=>{const a=accounts.get(String(r.accountId));if(!a)throw new Error("Budget "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",account_id:String(r.accountId),name:str(r,"name","budget "+r.id),category:categoryName(categories,r.categoryId,"budget "+r.id)??"",amount:money(r,"amountMinor",currency,"budget "+r.id),period:str(r,"period","budget "+r.id) as "weekly"|"monthly"|"yearly"|"custom",start_date:str(r,"startDate","budget "+r.id),end_date:typeof r.endDate==="string"?r.endDate:null,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localGoals=(c.savings_goals??[]).map(r=>{const a=accounts.get(String(r.accountId));if(!a)throw new Error("Goal "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",account_id:String(r.accountId),name:str(r,"name","goal "+r.id),target_amount:money(r,"targetAmountMinor",currency,"goal "+r.id),current_amount:money(r,"currentAmountMinor",currency,"goal "+r.id),target_date:typeof r.targetDate==="string"?r.targetDate:null,status:str(r,"status","goal "+r.id) as "active"|"completed"|"paused",createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localContributions=(c.goal_contributions??[]).map(r=>{const g=goals.get(String(r.goalId));if(!g)throw new Error("Goal contribution "+r.id+" references missing goal.");const a=accounts.get(String(g.accountId));if(!a)throw new Error("Goal contribution "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",goal_id:String(r.goalId),amount:money(r,"amountMinor",currency,"goal contribution "+r.id),contributed_at:str(r,"contributedAt","goal contribution "+r.id),note:typeof r.note==="string"?r.note:null,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localLoans=(c.loans??[]).map(r=>{const a=accounts.get(String(r.accountId));if(!a)throw new Error("Loan "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",account_id:String(r.accountId),category:(typeof r.category==="string"&&r.category?r.category:"personal_cash") as "personal_cash"|"car_auto"|"housing_mortgage"|"other",name:str(r,"name","loan "+r.id),principal_amount:money(r,"principalMinor",currency,"loan "+r.id),monthly_interest_rate:Number(r.monthlyInterestRateBps)/100,interest_type:str(r,"interestType","loan "+r.id) as "flat_rate"|"reducing_balance",term_months:Number(r.termMonths),start_date:str(r,"startDate","loan "+r.id),due_date:typeof r.dueDate==="string"?r.dueDate:null,notes:typeof r.notes==="string"?r.notes:null,status:str(r,"status","loan "+r.id) as "active"|"paid"|"paused",createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localLoanPayments: LoanPaymentRecord[]=(c.loan_payments??[]).map(r=>{const l=loans.get(String(r.loanId));if(!l)throw new Error("Loan payment "+r.id+" references missing loan.");const a=accounts.get(String(l.accountId));if(!a)throw new Error("Loan payment "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",loan_id:String(r.loanId),amount:money(r,"amountMinor",currency,"loan payment "+r.id),principal_paid:money(r,"principalPaidMinor",currency,"loan payment "+r.id),interest_paid:money(r,"interestPaidMinor",currency,"loan payment "+r.id),payment_date:str(r,"paymentDate","loan payment "+r.id),notes:typeof r.notes==="string"?r.notes:null,allocation_method:loanAllocationMethod(r.allocationMethod),createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localSubscriptions=(c.subscriptions??[]).map(r=>{const a=accounts.get(String(r.accountId));if(!a)throw new Error("Subscription "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",account_id:String(r.accountId),name:str(r,"name","subscription "+r.id),amount:money(r,"amountMinor",currency,"subscription "+r.id),billing_frequency:str(r,"billingFrequency","subscription "+r.id) as "weekly"|"monthly"|"quarterly"|"yearly",next_billing_date:str(r,"nextBillingDate","subscription "+r.id),category:categoryName(categories,r.categoryId,"subscription "+r.id),notes:typeof r.notes==="string"?r.notes:null,is_active:r.isActive===true,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localSubscriptionPayments=(c.subscription_payments??[]).map(r=>{const s=subscriptions.get(String(r.subscriptionId));if(!s)throw new Error("Subscription payment "+r.id+" references missing subscription.");const a=accounts.get(String(s.accountId));if(!a)throw new Error("Subscription payment "+r.id+" references missing account.");const currency=str(a,"currencyCode","account "+a.id);return{id:r.id,user_id:"local",subscription_id:String(r.subscriptionId),amount:money(r,"amountMinor",currency,"subscription payment "+r.id),billing_date:str(r,"billingDate","subscription payment "+r.id),paid_date:str(r,"paidAt","subscription payment "+r.id),notes:typeof r.notes==="string"?r.notes:null,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)};});
  const localActivity=(c.activity_logs??[]).map(r=>({id:r.id,action:str(r,"action","activity "+r.id),entity_type:typeof r.entityType==="string"?r.entityType:null,entity_id:typeof r.entityId==="string"?r.entityId:null,details:typeof r.details==="object"&&r.details!==null?r.details as Record<string,unknown>:{},created_at:typeof r.occurredAt==="string"?r.occurredAt:r.createdAt,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)}));
  const localSettings=(c.app_settings??[]).map(r=>({id:str(r,"key","setting "+r.id),key:str(r,"key","setting "+r.id),value:r.value,createdAt:r.createdAt,updatedAt:r.updatedAt,...deleted(r)}));

  await db.transaction("rw",RESTORE_TABLES.map(name=>db.table(name)),async()=>{
    // JSON is a complete workspace restore, not an additive import. Clear every
    // supported local collection inside the same transaction so a failed restore
    // rolls back to the previous workspace instead of leaving partial data.
    const localDeviceId = await db.settings.get("syncDeviceId");
    for (const name of DATA_TABLES) await db.table(name).clear();
    await db.settings.clear();
    await db.syncChanges.clear();
    await db.syncConflicts.clear();

    await db.accounts.bulkPut(localAccounts); await db.categories.bulkPut(localCategories); await db.recurring_rules.bulkPut(localRecurring);
    await db.transactions.bulkPut(localTransactions); await db.budgets.bulkPut(localBudgets); await db.goals.bulkPut(localGoals);
    await db.goal_contributions.bulkPut(localContributions); await db.loans.bulkPut(localLoans); await db.loanPayments.bulkPut(localLoanPayments);
    await db.subscriptions.bulkPut(localSubscriptions); await db.subscriptionPayments.bulkPut(localSubscriptionPayments);
    await db.activity.bulkPut(localActivity); await db.settings.bulkPut(localSettings);

    // Keep this browser's device identity, but reset stale sync metadata and
    // establish a fresh local baseline for the restored workspace.
    if (localDeviceId) await db.settings.put(localDeviceId);
    await db.settings.delete("syncBaseline");
  });
  if (typeof window !== "undefined") window.dispatchEvent(new Event("budgetnest:data-changed"));
}
