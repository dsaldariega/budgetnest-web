import type { Table } from "dexie";
import { getLocalDatabase, type AccountRecord, type LocalRecord, type TransactionRecord } from "./local-database";
import { allocateLoanPayment, calculateLoanPaymentState, loanIsPaid, roundLoanMoney } from "@/domain/loan";
import { advanceRecurringDateFromAnchor, compareDateOnly, getDueRecurringDates, type RecurringFrequency } from "@/domain/recurring";

export type RecordInput<T extends LocalRecord> = Omit<T, "createdAt" | "updatedAt" | "deletedAt"> & Partial<Pick<T, "createdAt" | "updatedAt">>;

function timestamp() { return new Date().toISOString(); }

export class LocalRepository<T extends LocalRecord> {
  constructor(private readonly table: Table<T, string>) {}

  async list(includeDeleted = false): Promise<T[]> {
    const rows = await this.table.toArray();
    return includeDeleted ? rows : rows.filter((row) => !row.deletedAt);
  }

  async get(id: string): Promise<T | undefined> {
    const row = await this.table.get(id);
    return row && !row.deletedAt ? row : undefined;
  }

  async put(input: RecordInput<T>): Promise<T> {
    const existing = await this.table.get(input.id);
    const now = timestamp();
    const record = {
      ...input,
      createdAt: existing?.createdAt ?? input.createdAt ?? now,
      updatedAt: now,
      deletedAt: undefined,
    } as T;
    await this.table.put(record);
    return record;
  }

  async update(id: string, patch: Partial<Omit<T, "id" | "createdAt" | "updatedAt">>): Promise<T> {
    const existing = await this.table.get(id);
    if (!existing || existing.deletedAt) throw new Error(`Record not found: ${id}`);
    const record = { ...existing, ...patch, id, updatedAt: timestamp(), deletedAt: undefined } as T;
    await this.table.put(record);
    return record;
  }

  async remove(id: string): Promise<void> {
    const existing = await this.table.get(id);
    if (!existing || existing.deletedAt) return;
    await this.table.put({ ...existing, updatedAt: timestamp(), deletedAt: timestamp() });
  }
}

export type AccountInput = Omit<AccountRecord, "id" | "createdAt" | "updatedAt" | "deletedAt"> & { id?: string } & Partial<Pick<AccountRecord, "createdAt" | "updatedAt">>;
export type TransactionInput = Omit<TransactionRecord, "id" | "createdAt" | "updatedAt" | "deletedAt"> & { id?: string } & Partial<Pick<TransactionRecord, "createdAt" | "updatedAt">>;
function newId() { return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
export function accountsRepository() { return new LocalRepository(getLocalDatabase().accounts); }
export function transactionsRepository() { return new LocalRepository(getLocalDatabase().transactions); }
export function budgetsRepository() { return new LocalRepository(getLocalDatabase().budgets); }
export function goalsRepository() { return new LocalRepository(getLocalDatabase().goals); }
export function loansRepository() { return new LocalRepository(getLocalDatabase().loans); }
export function subscriptionsRepository() { return new LocalRepository(getLocalDatabase().subscriptions); }

export async function listLocalAccounts(includeDeleted = false) { return new LocalRepository(getLocalDatabase().accounts).list(includeDeleted); }
export async function saveLocalAccount(input: AccountInput, recordActivity = true) { const { id, ...rest } = input; const row = await new LocalRepository(getLocalDatabase().accounts).put({ id: id || newId(), ...rest }); if (recordActivity) await recordLocalActivity("account.created", "account", row.id, { name: row.name }); return row; }
export async function updateLocalAccount(id: string, patch: Partial<Omit<AccountRecord, "id" | "createdAt" | "updatedAt">>) { const row = await new LocalRepository(getLocalDatabase().accounts).update(id, patch); await recordLocalActivity(patch.is_archived !== undefined ? "account.archived" : "account.updated", "account", row.id, { name: row.name, is_archived: row.is_archived }); return row; }
export async function removeLocalAccount(id: string) { const row = await getLocalDatabase().accounts.get(id); await new LocalRepository(getLocalDatabase().accounts).remove(id); if (row && !row.deletedAt) await recordLocalActivity("account.deleted", "account", id, { name: row.name }); }
export async function listLocalTransactions(includeDeleted = false) { return new LocalRepository(getLocalDatabase().transactions).list(includeDeleted); }
function assertValidTransactionDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value + "T00:00:00.000Z")) || new Date(value + "T00:00:00.000Z").toISOString().slice(0, 10) !== value) {
    throw new Error("Enter a valid transaction date.");
  }
}
function assertPositiveTransactionAmount(value: number) {
  if (!Number.isFinite(value) || value <= 0) throw new Error("Transaction amount must be greater than zero.");
}
export async function saveLocalTransaction(input: TransactionInput, recordActivity = true) {
  const db = getLocalDatabase();
  assertPositiveTransactionAmount(input.amount);
  assertValidTransactionDate(input.transaction_date);
  if (input.transaction_type === "transfer" || input.transfer_group_id || input.transfer_direction) {
    throw new Error("Use the transfer workflow to create transfer entries.");
  }
  const account = await db.accounts.get(input.account_id);
  if (!account || account.deletedAt || account.is_archived) throw new Error("Choose an active account.");
  if (!input.category?.trim()) throw new Error("Choose a transaction category.");
  const { id, ...rest } = input;
  const row = await new LocalRepository(db.transactions).put({ id: id || newId(), ...rest });
  if (recordActivity) await recordLocalActivity("transaction.created", "transaction", row.id, { amount: row.amount, transaction_type: row.transaction_type });
  return row;
}
export async function updateLocalTransaction(id: string, patch: Partial<Omit<TransactionRecord, "id" | "createdAt" | "updatedAt">>) {
  const db = getLocalDatabase();
  if (id.startsWith("loan-") || id.startsWith("loan-payment-") || id.startsWith("subscription-payment-") || id.startsWith("goal-contribution-") || id.startsWith("recurring-")) {
    throw new Error("Linked financial transactions must be changed from their source record.");
  }
  const existing = await db.transactions.get(id);
  if (!existing || existing.deletedAt) throw new Error("Transaction not found.");
  if (existing.transfer_group_id || existing.transaction_type === "transfer") throw new Error("Use the transfer workflow to edit transfer transactions.");
  const next = { ...existing, ...patch };
  assertPositiveTransactionAmount(next.amount);
  assertValidTransactionDate(next.transaction_date);
  if (next.transaction_type === "transfer" || next.transfer_group_id || next.transfer_direction) throw new Error("Use the transfer workflow to edit transfer transactions.");
  if (!next.category?.trim()) throw new Error("Choose a transaction category.");
  const account = await db.accounts.get(next.account_id);
  if (!account || account.deletedAt || account.is_archived) throw new Error("Choose an active account.");
  const row = await new LocalRepository(db.transactions).update(id, patch);
  await recordLocalActivity("transaction.updated", "transaction", row.id, { amount: row.amount, transaction_type: row.transaction_type });
  return row;
}
export async function removeLocalTransaction(id: string) {
  if (id.startsWith("loan-") || id.startsWith("loan-payment-") || id.startsWith("subscription-payment-") || id.startsWith("goal-contribution-") || id.startsWith("recurring-")) {
    throw new Error("Linked financial transactions must be deleted from their source record.");
  }
  const db = getLocalDatabase();
  const existing = await db.transactions.get(id);
  if (!existing || existing.deletedAt) return;
  if (existing.transfer_group_id) {
    await db.transaction("rw", db.transactions, async () => {
      const siblings = await db.transactions.where("transfer_group_id").equals(existing.transfer_group_id!).toArray();
      const now = timestamp();
      for (const row of siblings) if (!row.deletedAt) await db.transactions.put({ ...row, updatedAt: now, deletedAt: now });
    });
    await recordLocalActivity("transaction.deleted", "transaction", id, { transfer_group_id: existing.transfer_group_id });
    return;
  }
  await new LocalRepository(db.transactions).remove(id);
  await recordLocalActivity("transaction.deleted", "transaction", id, { amount: existing.amount });
}
export async function saveLocalTransfer(input: Omit<TransactionInput, "id" | "transfer_direction" | "transfer_group_id"> & { destinationAccountId: string }) {
  const db = getLocalDatabase();
  assertPositiveTransactionAmount(input.amount);
  assertValidTransactionDate(input.transaction_date);
  if (input.account_id === input.destinationAccountId) throw new Error("Source and destination accounts must be different.");
  const [sourceAccount, destinationAccount] = await Promise.all([
    db.accounts.get(input.account_id), db.accounts.get(input.destinationAccountId),
  ]);
  if (!sourceAccount || sourceAccount.deletedAt || sourceAccount.is_archived ||
      !destinationAccount || destinationAccount.deletedAt || destinationAccount.is_archived) {
    throw new Error("Choose two active accounts.");
  }
  if (sourceAccount.currency !== destinationAccount.currency) {
    throw new Error("Transfers between different currencies are not supported yet.");
  }
  const groupId = newId();
  const now = timestamp();
  const { destinationAccountId, ...common } = input;
  const source: TransactionRecord = { ...common, id: newId(), createdAt: now, updatedAt: now, transfer_group_id: groupId, transfer_direction: "out" };
  const destination: TransactionRecord = { ...common, id: newId(), account_id: destinationAccountId, createdAt: now, updatedAt: now, transfer_group_id: groupId, transfer_direction: "in" };
  await db.transaction("rw", db.transactions, async () => { await db.transactions.bulkPut([source, destination]); });
  await recordLocalActivity("transaction.transfer_created", "transaction", groupId, { amount: source.amount, transfer_group_id: groupId });
  return { source, destination };
}

export type LoanInput = Omit<import("./local-database").LoanRecord,"id"|"createdAt"|"updatedAt"|"deletedAt">&{id?:string}&Partial<Pick<import("./local-database").LoanRecord,"createdAt"|"updatedAt">>;
export async function listLocalLoans(includeDeleted=false){return new LocalRepository(getLocalDatabase().loans).list(includeDeleted);}
export async function listLocalLoanPayments(includeDeleted=false){return new LocalRepository(getLocalDatabase().loanPayments).list(includeDeleted);}
const loanCategories = ["personal_cash","car_auto","housing_mortgage","other"] as const;
function loanCategoryCreatesInflow(category: import("./local-database").LoanCategory) { return category === "personal_cash" || category === "other"; }
function assertLoanDate(value:string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || new Date(value+"T00:00:00.000Z").toISOString().slice(0,10)!==value) throw new Error("Enter a valid loan date.");
}
function loanCalculation(loan:import("./local-database").LoanRecord) {
  return { principal:loan.principal_amount, monthlyInterestRate:loan.monthly_interest_rate, termMonths:loan.term_months, interestType:loan.interest_type, startDate:loan.start_date } as const;
}
function loanPaymentCalculation(payment:import("./local-database").LoanPaymentRecord) {
  return { id:payment.id, amount:payment.amount, paymentDate:payment.payment_date, principalPaid:payment.principal_paid, interestPaid:payment.interest_paid, allocationMethod:payment.allocation_method, createdAt:payment.createdAt } as const;
}
export async function saveLocalLoan(input:LoanInput) {
  const db=getLocalDatabase(), id=input.id||newId(), category=input.category||"personal_cash";
  if(!input.name.trim()) throw new Error("Enter a loan name.");
  if(!Number.isFinite(input.principal_amount)||input.principal_amount<=0) throw new Error("Principal must be greater than zero.");
  if(!Number.isFinite(input.monthly_interest_rate)||input.monthly_interest_rate<0||input.monthly_interest_rate>100) throw new Error("Enter a valid monthly interest rate.");
  if(!Number.isInteger(input.term_months)||input.term_months<1||input.term_months>600) throw new Error("Term must be between 1 and 600 months.");
  assertLoanDate(input.start_date);
  if(input.due_date) { assertLoanDate(input.due_date); if(input.due_date<=input.start_date) throw new Error("End date must be after the start date."); }
  if(!loanCategories.includes(category)) throw new Error("Choose a valid loan category.");
  const account=await db.accounts.get(input.account_id);
  if(!account||account.deletedAt||account.is_archived) throw new Error("Choose an active account.");
  const existing=await db.loans.get(id);
  if(existing?.deletedAt) throw new Error("Loan was deleted.");
  const now=timestamp(), row={...input,id,category,name:input.name.trim(),due_date:input.due_date||null,createdAt:existing?.createdAt??now,updatedAt:now};
  await db.transaction("rw",db.loans,db.transactions,async()=>{
    await db.loans.put(row);
    const linkedId="loan-"+id, linked=await db.transactions.get(linkedId);
    if(loanCategoryCreatesInflow(category)) {
      const transaction:TransactionRecord={id:linkedId,account_id:input.account_id,transaction_type:"income",amount:input.principal_amount,category:"Loan proceeds",description:input.name.trim(),transaction_date:input.start_date,transfer_group_id:null,transfer_direction:null,createdAt:linked?.createdAt??now,updatedAt:now};
      await db.transactions.put(transaction);
    } else if(linked&&!linked.deletedAt) await db.transactions.put({...linked,updatedAt:now,deletedAt:now});
  });
  await recordLocalActivity(existing?"loan.updated":"loan.created","loan",id,{name:row.name,category});
  return row;
}
export async function updateLocalLoan(id:string,patch:Partial<Omit<import("./local-database").LoanRecord,"id"|"createdAt"|"updatedAt">>) {
  const db=getLocalDatabase(),loan=await db.loans.get(id);
  if(!loan||loan.deletedAt) throw new Error("Loan not found.");
  const next={...loan,...patch,category:patch.category??loan.category??"personal_cash"};
  if(!next.name.trim()) throw new Error("Enter a loan name.");
  if(!Number.isFinite(next.principal_amount)||next.principal_amount<=0) throw new Error("Principal must be greater than zero.");
  if(!Number.isFinite(next.monthly_interest_rate)||next.monthly_interest_rate<0||next.monthly_interest_rate>100) throw new Error("Enter a valid monthly interest rate.");
  if(!Number.isInteger(next.term_months)||next.term_months<1||next.term_months>600) throw new Error("Term must be between 1 and 600 months.");
  if(!loanCategories.includes(next.category)) throw new Error("Choose a valid loan category.");
  assertLoanDate(next.start_date);
  if(next.due_date) { assertLoanDate(next.due_date); if(next.due_date<=next.start_date) throw new Error("End date must be after the start date."); }
  const account=await db.accounts.get(next.account_id);
  if(!account||account.deletedAt||account.is_archived) throw new Error("Choose an active account.");
  const payments=(await db.loanPayments.where("loan_id").equals(id).toArray()).filter(p=>!p.deletedAt);
  if(payments.length&&(loan.principal_amount!==next.principal_amount||loan.monthly_interest_rate!==next.monthly_interest_rate||loan.interest_type!==next.interest_type||loan.term_months!==next.term_months||loan.start_date!==next.start_date||loan.account_id!==next.account_id||loan.category!==next.category)) {
    throw new Error("Loan terms, category, and linked account cannot be changed after payments have been recorded.");
  }
  const now=timestamp();
  await db.transaction("rw",db.loans,db.transactions,async()=>{
    await db.loans.put({...next,updatedAt:now});
    const linkedId="loan-"+id,linked=await db.transactions.get(linkedId);
    if(loanCategoryCreatesInflow(next.category)) {
      await db.transactions.put({id:linkedId,account_id:next.account_id,transaction_type:"income",amount:next.principal_amount,category:"Loan proceeds",description:next.name,transaction_date:next.start_date,transfer_group_id:null,transfer_direction:null,createdAt:linked?.createdAt??now,updatedAt:now});
    } else if(linked&&!linked.deletedAt) await db.transactions.put({...linked,updatedAt:now,deletedAt:now});
  });
  await recordLocalActivity(patch.status?"loan.status_updated":"loan.updated","loan",id,{name:next.name,status:next.status});
  return next;
}
export async function removeLocalLoan(id:string) {
  const db=getLocalDatabase(),loan=await db.loans.get(id);
  if(!loan||loan.deletedAt)return;
  const now=timestamp();
  await db.transaction("rw",db.loans,db.loanPayments,db.transactions,async()=>{
    await db.loans.put({...loan,updatedAt:now,deletedAt:now});
    for(const payment of await db.loanPayments.where("loan_id").equals(id).toArray()) {
      if(!payment.deletedAt) await db.loanPayments.put({...payment,updatedAt:now,deletedAt:now});
      const linked=await db.transactions.get("loan-payment-"+payment.id);
      if(linked&&!linked.deletedAt) await db.transactions.put({...linked,updatedAt:now,deletedAt:now});
    }
    const proceeds=await db.transactions.get("loan-"+id);
    if(proceeds&&!proceeds.deletedAt) await db.transactions.put({...proceeds,updatedAt:now,deletedAt:now});
  });
  await recordLocalActivity("loan.deleted","loan",id,{name:loan.name});
}
export async function saveLocalLoanPayment(loanId:string,input:{user_id:string;amount:number;payment_date:string;notes:string|null}) {
  const db=getLocalDatabase(),loan=await db.loans.get(loanId);
  if(!loan||loan.deletedAt) throw new Error("Loan not found.");
  if(loan.status==="paid") throw new Error("This loan is already paid.");
  if(!Number.isFinite(input.amount)||input.amount<=0) throw new Error("Payment must be greater than zero.");
  assertLoanDate(input.payment_date);
  const account=await db.accounts.get(loan.account_id);
  if(!account||account.deletedAt) throw new Error("The linked account is unavailable.");
  const payments=(await db.loanPayments.where("loan_id").equals(loanId).toArray()).filter(p=>!p.deletedAt);
  const calculation=loanCalculation(loan);
  const state=calculateLoanPaymentState(calculation,payments.map(loanPaymentCalculation));
  const allocation=allocateLoanPayment(calculation,state,{amount:input.amount,paymentDate:input.payment_date});
  const paymentId=newId(),now=timestamp();
  const nextState={...state,outstandingPrincipal:roundLoanMoney(state.outstandingPrincipal-allocation.principalPaid),accruedInterest:roundLoanMoney(state.accruedInterest-allocation.interestPaid),totalInterestPaid:roundLoanMoney(state.totalInterestPaid+allocation.interestPaid),lastPaymentDate:input.payment_date};
  const payment={id:paymentId,user_id:input.user_id,loan_id:loanId,amount:roundLoanMoney(input.amount),principal_paid:allocation.principalPaid,interest_paid:allocation.interestPaid,payment_date:input.payment_date,notes:input.notes,allocation_method:"automatic" as const,createdAt:now,updatedAt:now};
  await db.transaction("rw",db.loanPayments,db.loans,db.transactions,async()=>{
    await db.loanPayments.add(payment);
    await db.transactions.add({id:"loan-payment-"+paymentId,account_id:loan.account_id,transaction_type:"expense",amount:payment.amount,category:"Loan payment",description:"Loan payment: "+loan.name,transaction_date:input.payment_date,transfer_group_id:null,transfer_direction:null,createdAt:now,updatedAt:now});
    await db.loans.put({...loan,status:loanIsPaid(calculation,nextState)?"paid":loan.status,updatedAt:now});
  });
  await recordLocalActivity("loan.payment_recorded","loan",loanId,{amount:payment.amount,payment_id:paymentId});
  return payment;
}
export async function removeLocalLoanPayment(loanId:string,paymentId:string) {
  const db=getLocalDatabase(),loan=await db.loans.get(loanId),target=await db.loanPayments.get(paymentId);
  if(!loan||loan.deletedAt) throw new Error("Loan not found.");
  if(!target||target.deletedAt||target.loan_id!==loanId) throw new Error("Loan payment not found.");
  const remaining=(await db.loanPayments.where("loan_id").equals(loanId).toArray()).filter(p=>!p.deletedAt&&p.id!==paymentId).sort((a,b)=>a.payment_date.localeCompare(b.payment_date)||a.createdAt.localeCompare(b.createdAt));
  const calculation=loanCalculation(loan),now=timestamp();
  await db.transaction("rw",db.loanPayments,db.loans,db.transactions,async()=>{
    await db.loanPayments.put({...target,updatedAt:now,deletedAt:now});
    let state={outstandingPrincipal:loan.principal_amount,accruedInterest:0,flatInterestAccrued:0,totalInterestPaid:0,lastPaymentDate:loan.start_date};
    for(const payment of remaining) {
      const allocation=allocateLoanPayment(calculation,state,{amount:payment.amount,paymentDate:payment.payment_date});
      state={...state,outstandingPrincipal:roundLoanMoney(state.outstandingPrincipal-allocation.principalPaid),accruedInterest:roundLoanMoney(state.accruedInterest-allocation.interestPaid),totalInterestPaid:roundLoanMoney(state.totalInterestPaid+allocation.interestPaid),lastPaymentDate:payment.payment_date};
      await db.loanPayments.put({...payment,principal_paid:allocation.principalPaid,interest_paid:allocation.interestPaid,updatedAt:now});
    }
    const status=loanIsPaid(calculation,state)?"paid":loan.status==="paused"?"paused":"active";
    await db.loans.put({...loan,status,updatedAt:now});
  });
  await recordLocalActivity("loan.payment_deleted","loan",loanId,{payment_id:paymentId});
}
export type SubscriptionInput = Omit<import("./local-database").SubscriptionRecord,"id"|"createdAt"|"updatedAt"|"deletedAt">&{id?:string}&Partial<Pick<import("./local-database").SubscriptionRecord,"createdAt"|"updatedAt">>;
export type SubscriptionPaymentInput = Omit<import("./local-database").SubscriptionPaymentRecord,"id"|"createdAt"|"updatedAt"|"deletedAt">&{id?:string}&Partial<Pick<import("./local-database").SubscriptionPaymentRecord,"createdAt"|"updatedAt">>;
function assertSubscriptionDate(value:string,label:string){
 const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
 if(!match)throw new Error("Enter a valid "+label+".");
 const date=new Date(Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3])));
 if(date.toISOString().slice(0,10)!==value)throw new Error("Enter a valid "+label+".");
}
export async function listLocalSubscriptions(includeDeleted=false){return new LocalRepository(getLocalDatabase().subscriptions).list(includeDeleted);}
export async function saveLocalSubscription(input:SubscriptionInput){
 const db=getLocalDatabase(),account=await db.accounts.get(input.account_id);
 if(!account||account.deletedAt||account.is_archived)throw new Error("Choose an active account.");
 if(!input.name.trim()||!Number.isFinite(input.amount)||input.amount<=0)throw new Error("Enter a valid subscription name and amount.");
 assertSubscriptionDate(input.next_billing_date,"next billing date");
 const row=await new LocalRepository(db.subscriptions).put({...input,id:input.id||newId()});
 await recordLocalActivity("subscription.created","subscription",row.id,{name:row.name});return row;
}
export async function updateLocalSubscription(id:string,patch:Partial<Omit<import("./local-database").SubscriptionRecord,"id"|"createdAt"|"updatedAt">>){
 const db=getLocalDatabase(),existing=await db.subscriptions.get(id);
 if(!existing||existing.deletedAt)throw new Error("Subscription was not found.");
 if(patch.account_id){const account=await db.accounts.get(patch.account_id);if(!account||account.deletedAt||account.is_archived)throw new Error("Choose an active account.");}
 if(patch.amount!==undefined&&(!Number.isFinite(patch.amount)||patch.amount<=0))throw new Error("Subscription amount must be greater than zero.");
 if(patch.name!==undefined&&!patch.name.trim())throw new Error("Enter a subscription name.");
 if(patch.next_billing_date)assertSubscriptionDate(patch.next_billing_date,"next billing date");
 const payments=(await db.subscriptionPayments.where("subscription_id").equals(id).toArray()).filter(p=>!p.deletedAt);
 if(payments.length&&((patch.account_id&&patch.account_id!==existing.account_id)||(patch.category!==undefined&&patch.category!==existing.category)))throw new Error("Linked account and category cannot be changed after payments have been recorded.");
 const row=await new LocalRepository(db.subscriptions).update(id,patch);
 await recordLocalActivity(patch.is_active!==undefined?"subscription.status_updated":"subscription.updated","subscription",row.id,{name:row.name,is_active:row.is_active});return row;
}
export async function removeLocalSubscription(id:string){
 const db=getLocalDatabase(),row=await db.subscriptions.get(id);if(!row||row.deletedAt)return;
 const now=timestamp(),payments=await db.subscriptionPayments.where("subscription_id").equals(id).toArray();
 await db.transaction("rw",db.subscriptions,db.subscriptionPayments,db.transactions,async()=>{
  await db.subscriptions.put({...row,updatedAt:now,deletedAt:now});
  for(const p of payments){if(!p.deletedAt)await db.subscriptionPayments.put({...p,updatedAt:now,deletedAt:now});const linked=await db.transactions.get("subscription-payment-"+p.id);if(linked&&!linked.deletedAt)await db.transactions.put({...linked,updatedAt:now,deletedAt:now});}
 });
 await recordLocalActivity("subscription.deleted","subscription",id,{name:row.name,payments:payments.length});
}
export async function listLocalSubscriptionPayments(includeDeleted=false){return new LocalRepository(getLocalDatabase().subscriptionPayments).list(includeDeleted);}
export async function saveLocalSubscriptionPayment(subscriptionId:string,input:{user_id:string;amount:number;paid_date:string;notes:string|null}){
 const db=getLocalDatabase(),subscription=await db.subscriptions.get(subscriptionId);
 if(!subscription||subscription.deletedAt)throw new Error("Subscription not found.");
 if(!subscription.is_active)throw new Error("Resume the subscription before recording a payment.");
 if(!Number.isFinite(input.amount)||input.amount<=0)throw new Error("Payment amount must be greater than zero.");
 assertSubscriptionDate(input.paid_date,"payment date");
 const account=await db.accounts.get(subscription.account_id);if(!account||account.deletedAt||account.is_archived)throw new Error("The linked account is unavailable. Choose an active account before recording a payment.");
 const {addSubscriptionBillingPeriod}=await import("@/domain/subscription");
 const billingDate=subscription.next_billing_date;assertSubscriptionDate(billingDate,"billing date");
 const nextBillingDate=addSubscriptionBillingPeriod(billingDate,subscription.billing_frequency),now=timestamp();
 const payment={id:newId(),user_id:input.user_id,subscription_id:subscriptionId,amount:Number(input.amount),billing_date:billingDate,paid_date:input.paid_date,notes:input.notes,createdAt:now,updatedAt:now};
 const transaction={id:"subscription-payment-"+payment.id,account_id:subscription.account_id,transaction_type:"expense" as const,amount:payment.amount,category:subscription.category,description:"Subscription payment: "+subscription.name,transaction_date:billingDate,transfer_group_id:null,transfer_direction:null,createdAt:now,updatedAt:now};
 await db.transaction("rw",db.subscriptionPayments,db.subscriptions,db.transactions,async()=>{
  const current=await db.subscriptions.get(subscriptionId);if(!current||current.deletedAt||!current.is_active||current.next_billing_date!==billingDate)throw new Error("Subscription billing schedule changed. Please try again.");
  await db.subscriptionPayments.add(payment);await db.transactions.add(transaction);await db.subscriptions.put({...current,next_billing_date:nextBillingDate,updatedAt:now});
 });
 await recordLocalActivity("subscription.payment_recorded","subscription",subscriptionId,{amount:payment.amount,payment_id:payment.id});return payment;
}
export async function removeLocalSubscriptionPayment(subscriptionId:string,paymentId:string){
 const db=getLocalDatabase(),subscription=await db.subscriptions.get(subscriptionId),payment=await db.subscriptionPayments.get(paymentId);
 if(!subscription||subscription.deletedAt)throw new Error("Subscription not found.");if(!payment||payment.deletedAt||payment.subscription_id!==subscriptionId)throw new Error("Payment history entry not found.");
 const {addSubscriptionBillingPeriod}=await import("@/domain/subscription");const now=timestamp();let nextDate=subscription.next_billing_date;
 if(nextDate===addSubscriptionBillingPeriod(payment.billing_date,subscription.billing_frequency))nextDate=payment.billing_date;
 await db.transaction("rw",db.subscriptionPayments,db.subscriptions,db.transactions,async()=>{
  await db.subscriptionPayments.put({...payment,updatedAt:now,deletedAt:now});const linked=await db.transactions.get("subscription-payment-"+payment.id);if(linked&&!linked.deletedAt)await db.transactions.put({...linked,updatedAt:now,deletedAt:now});await db.subscriptions.put({...subscription,next_billing_date:nextDate,updatedAt:now});
 });
 await recordLocalActivity("subscription.payment_deleted","subscription",subscriptionId,{payment_id:paymentId});
}



export type RecurringRuleInput = {
  id?: string; name: string; type: "income" | "expense"; amount: number;
  account_id: string; category_id: string; frequency: RecurringFrequency;
  interval_count: number; start_date: string; end_date?: string | null;
};
export async function listLocalRecurringRules(includeDeleted = false) {
  return new LocalRepository(getLocalDatabase().recurring_rules).list(includeDeleted);
}
export async function saveLocalRecurringRule(input: RecurringRuleInput) {
  const db = getLocalDatabase();
  const name = input.name.trim();
  if (!name) throw new Error("Enter a name for this recurring item.");
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Enter an amount greater than zero.");
  if (!Number.isInteger(input.interval_count) || input.interval_count < 1 || input.interval_count > 120) throw new Error("Repeat interval must be between 1 and 120.");
  compareDateOnly(input.start_date, input.start_date);
  if (input.end_date) {
    compareDateOnly(input.end_date, input.start_date);
    if (compareDateOnly(input.end_date, input.start_date) < 0) throw new Error("End date cannot be before the start date.");
  }
  const [account, existing] = await Promise.all([
    db.accounts.get(input.account_id),
    input.id ? db.recurring_rules.get(input.id) : Promise.resolve(undefined),
  ]);
  if (!account || account.deletedAt || account.is_archived) throw new Error("Choose an active account.");
  if (existing?.deletedAt) throw new Error("Recurring schedule was deleted.");
  const hasGenerated = existing ? (await db.transactions.toArray()).some(transaction => transaction.recurring_rule_id === existing.id) : false;
  const nextDate = existing && hasGenerated ? existing.next_occurrence_date : input.start_date;
  if (compareDateOnly(nextDate, input.start_date) < 0) throw new Error("Start date cannot be after the next scheduled date (" + nextDate + ").");
  if (input.end_date && compareDateOnly(nextDate, input.end_date) > 0) throw new Error("The next scheduled date is after the selected end date.");
  const now = timestamp();
  const record = {
    id: input.id || newId(), name, type: input.type, amount: input.amount,
    account_id: input.account_id, category_id: input.category_id,
    frequency: input.frequency, interval_count: input.interval_count,
    start_date: input.start_date, next_occurrence_date: nextDate,
    end_date: input.end_date || null, is_active: existing?.is_active ?? true,
    notes: null, createdAt: existing?.createdAt ?? now, updatedAt: now,
  };
  await db.recurring_rules.put(record);
  await recordLocalActivity(existing ? "recurring.updated" : "recurring.created", "recurring", record.id, { name, type: input.type });
  return record;
}
export async function setLocalRecurringRuleActive(id: string, active: boolean) {
  const db = getLocalDatabase(), existing = await db.recurring_rules.get(id);
  if (!existing || existing.deletedAt) throw new Error("Recurring schedule was not found.");
  await db.recurring_rules.put({ ...existing, is_active: active, updatedAt: timestamp() });
  await recordLocalActivity(active ? "recurring.resumed" : "recurring.paused", "recurring", id, { name: existing.name });
}
export async function removeLocalRecurringRule(id: string) {
  const db = getLocalDatabase(), existing = await db.recurring_rules.get(id);
  if (!existing || existing.deletedAt) return;
  const now = timestamp();
  await db.recurring_rules.put({ ...existing, updatedAt: now, deletedAt: now });
  await recordLocalActivity("recurring.deleted", "recurring", id, { name: existing.name });
}
export async function generateLocalRecurringEntries(throughDate: string) {
  const db = getLocalDatabase();
  compareDateOnly(throughDate, throughDate);
  let generatedCount = 0, skippedCount = 0;
  await db.transaction("rw", db.recurring_rules, db.transactions, db.accounts, async () => {
    const rules = (await db.recurring_rules.toArray()).filter(rule => !rule.deletedAt && rule.is_active)
      .sort((a, b) => a.next_occurrence_date.localeCompare(b.next_occurrence_date));
    const now = timestamp();
    for (const rule of rules) {
      const dates = getDueRecurringDates({
        startDate: rule.start_date, nextOccurrenceDate: rule.next_occurrence_date,
        throughDate, frequency: rule.frequency as RecurringFrequency,
        intervalCount: rule.interval_count, endDate: rule.end_date, maxOccurrences: 500,
      });
      if (!dates.length) {
        if (rule.end_date && compareDateOnly(rule.next_occurrence_date, rule.end_date) > 0) {
          await db.recurring_rules.put({ ...rule, is_active: false, updatedAt: now });
        }
        continue;
      }
      const account = await db.accounts.get(rule.account_id);
      if (!account || account.deletedAt || account.is_archived) throw new Error("A recurring schedule uses an archived or missing account. Update the schedule before generating entries.");
      if (!rule.category_id.trim()) throw new Error("A recurring schedule has no category. Edit the schedule before generating entries.");
      for (const occurrenceDate of dates) {
        const id = "recurring-" + rule.id + "-" + occurrenceDate;
        const existing = await db.transactions.get(id);
        if (existing) { skippedCount++; continue; }
        await db.transactions.add({
          id, account_id: rule.account_id, transaction_type: rule.type,
          amount: rule.amount, category: rule.category_id, description: rule.name,
          transaction_date: occurrenceDate, transfer_group_id: null, transfer_direction: null,
          recurring_rule_id: rule.id, recurring_occurrence_date: occurrenceDate,
          createdAt: now, updatedAt: now,
        });
        generatedCount++;
      }
      const lastDate = dates[dates.length - 1];
      let nextIndex = 0;
      while (compareDateOnly(advanceDateForRule(rule.start_date, nextIndex, rule.frequency as RecurringFrequency), lastDate) <= 0) nextIndex += rule.interval_count;
      const nextDate = advanceDateForRule(rule.start_date, nextIndex, rule.frequency as RecurringFrequency);
      const complete = Boolean(rule.end_date && compareDateOnly(nextDate, rule.end_date) > 0);
      await db.recurring_rules.put({ ...rule, next_occurrence_date: nextDate, is_active: !complete, updatedAt: now });
    }
  });
  if (generatedCount || skippedCount) await recordLocalActivity("recurring.entries_generated", "recurring", "batch", { generated: generatedCount, skipped: skippedCount, through_date: throughDate });
  return { generatedCount, skippedCount };
}
function advanceDateForRule(anchor: string, index: number, frequency: RecurringFrequency): string {
  return advanceRecurringDateFromAnchor(anchor, index, frequency);
}

export type BudgetInput = Omit<import("./local-database").BudgetRecord, "id" | "createdAt" | "updatedAt" | "deletedAt"> & { id?: string } & Partial<Pick<import("./local-database").BudgetRecord, "createdAt" | "updatedAt">>;
export type GoalInput = Omit<import("./local-database").GoalRecord, "id" | "createdAt" | "updatedAt" | "deletedAt"> & { id?: string } & Partial<Pick<import("./local-database").GoalRecord, "createdAt" | "updatedAt">>;
export async function recordLocalActivity(action: string, entityType: string, entityId: string, details: Record<string, unknown> = {}) {
  const now = timestamp();
  const record = {
    id: newId(), action, entity_type: entityType, entity_id: entityId, details,
    created_at: now, createdAt: now, updatedAt: now,
  };
  await getLocalDatabase().activity.add(record);
  if (typeof window !== "undefined") window.dispatchEvent(new Event("budgetnest:data-changed"));
  return record;
}
export async function listLocalActivity(options: { entityType?: string; days?: number; limit?: number } = {}) {
  const rows = await getLocalDatabase().activity.toArray();
  const cutoff = options.days ? Date.now() - options.days * 86400000 : null;
  return rows
    .filter(row => !row.deletedAt)
    .filter(row => !options.entityType || row.entity_type === options.entityType)
    .filter(row => cutoff === null || Date.parse(row.created_at) >= cutoff)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, Math.min(Math.max(options.limit ?? 500, 1), 500));
}
export async function listLocalBudgets(includeDeleted = false) {
  return new LocalRepository(getLocalDatabase().budgets).list(includeDeleted);
}
export async function saveLocalBudget(input: BudgetInput) {
  const db=getLocalDatabase(), account=await db.accounts.get(input.account_id);
  if(!account || account.deletedAt || account.is_archived) throw new Error("Choose an active account.");
  if(!input.name.trim() || !input.category.trim() || !Number.isFinite(input.amount) || input.amount<=0) throw new Error("Enter a valid budget name, category, and amount.");
  if(input.start_date.length!==10 || (input.end_date && input.end_date<input.start_date) || (input.period==="custom" && !input.end_date)) throw new Error("Enter a valid budget date range.");
  const { id, ...rest } = input;
  const row = await new LocalRepository(getLocalDatabase().budgets).put({ id: id || newId(), ...rest });
  await recordLocalActivity("budget.created", "budget", row.id, { name: row.name });
  return row;
}
export async function updateLocalBudget(id: string, patch: Partial<Omit<import("./local-database").BudgetRecord, "id" | "createdAt" | "updatedAt">>) {
  const row = await new LocalRepository(getLocalDatabase().budgets).update(id, patch);
  await recordLocalActivity("budget.updated", "budget", row.id, { name: row.name });
  return row;
}
export async function removeLocalBudget(id: string) {
  const row = await getLocalDatabase().budgets.get(id);
  await new LocalRepository(getLocalDatabase().budgets).remove(id);
  if (row && !row.deletedAt) await recordLocalActivity("budget.deleted", "budget", id, { name: row.name });
}

export type GoalContributionInput = { goal_id: string; amount: number; contributed_at: string; note?: string | null };
export async function listLocalGoalContributions(goalId?: string) {
  const rows = await getLocalDatabase().goal_contributions.toArray();
  return rows.filter(row => !row.deletedAt && (!goalId || row.goal_id === goalId)).sort((a,b) => b.contributed_at.localeCompare(a.contributed_at));
}
export async function saveLocalGoalContribution(input: GoalContributionInput) {
  const db=getLocalDatabase();
  if (!Number.isFinite(input.amount) || input.amount <= 0) throw new Error("Contribution must be greater than zero.");
  if (input.contributed_at.length !== 10 || Number.isNaN(Date.parse(input.contributed_at+"T00:00:00Z"))) throw new Error("Enter a valid contribution date.");
  const goal=await db.goals.get(input.goal_id); if(!goal || goal.deletedAt || goal.status!=="active") throw new Error("Choose an active savings goal.");
  const account=await db.accounts.get(goal.account_id); if(!account || account.deletedAt || account.is_archived) throw new Error("The goal linked account is unavailable.");
  const id=newId(), now=timestamp();
  const contribution={id,goal_id:goal.id,amount:input.amount,contributed_at:input.contributed_at,note:input.note?.trim()||null,createdAt:now,updatedAt:now};
  const transaction={id:"goal-contribution-"+id,account_id:goal.account_id,transaction_type:"expense" as const,amount:input.amount,category:"Savings",description:"Savings goal: "+goal.name,transaction_date:input.contributed_at,transfer_group_id:null,transfer_direction:null,createdAt:now,updatedAt:now};
  await db.transaction("rw",db.goal_contributions,db.transactions,async()=>{await db.goal_contributions.add(contribution);await db.transactions.add(transaction);});
  await recordLocalActivity("goal.contribution_recorded","goal",goal.id,{amount:input.amount,contribution_id:id}); return contribution;
}
export async function removeLocalGoalContribution(goalId:string,contributionId:string) {
  const db=getLocalDatabase(),row=await db.goal_contributions.get(contributionId);
  if(!row || row.deletedAt || row.goal_id!==goalId) throw new Error("Goal contribution was not found.");
  const now=timestamp(), linkedId="goal-contribution-"+row.id;
  await db.transaction("rw",db.goal_contributions,db.transactions,async()=>{
    await db.goal_contributions.put({...row,updatedAt:now,deletedAt:now});
    const linked=await db.transactions.get(linkedId); if(linked && !linked.deletedAt) await db.transactions.put({...linked,updatedAt:now,deletedAt:now});
  });
  await recordLocalActivity("goal.contribution_deleted","goal",goalId,{contribution_id:contributionId,amount:row.amount});
}

export async function listLocalGoals(includeDeleted = false) {
  return new LocalRepository(getLocalDatabase().goals).list(includeDeleted);
}
export async function saveLocalGoal(input: GoalInput) {
  const db=getLocalDatabase(), account=await db.accounts.get(input.account_id);
  if(!account || account.deletedAt || account.is_archived) throw new Error("Choose an active account.");
  if(!input.name.trim() || !Number.isFinite(input.target_amount) || input.target_amount<=0 || !Number.isFinite(input.current_amount) || input.current_amount<0 || input.current_amount>input.target_amount) throw new Error("Enter valid savings goal amounts.");
  const { id, ...rest } = input;
  const row = await new LocalRepository(getLocalDatabase().goals).put({ id: id || newId(), ...rest });
  await recordLocalActivity("goal.created", "goal", row.id, { name: row.name });
  return row;
}
export async function updateLocalGoal(id: string, patch: Partial<Omit<import("./local-database").GoalRecord, "id" | "createdAt" | "updatedAt">>) {
  const row = await new LocalRepository(getLocalDatabase().goals).update(id, patch);
  await recordLocalActivity(patch.status ? "goal.status_updated" : "goal.updated", "goal", row.id, { name: row.name, status: row.status });
  return row;
}
export async function removeLocalGoal(id: string) {
  const db=getLocalDatabase(), row=await db.goals.get(id);
  if(!row || row.deletedAt) return;
  const now=timestamp(), contributions=await db.goal_contributions.where("goal_id").equals(id).toArray();
  await db.transaction("rw",db.goals,db.goal_contributions,db.transactions,async()=>{
    await db.goals.put({...row,updatedAt:now,deletedAt:now});
    for(const item of contributions){
      if(!item.deletedAt) await db.goal_contributions.put({...item,updatedAt:now,deletedAt:now});
      const linked=await db.transactions.get("goal-contribution-"+item.id);
      if(linked && !linked.deletedAt) await db.transactions.put({...linked,updatedAt:now,deletedAt:now});
    }
  });
  await recordLocalActivity("goal.deleted","goal",id,{name:row.name,contributions:contributions.length});
}
