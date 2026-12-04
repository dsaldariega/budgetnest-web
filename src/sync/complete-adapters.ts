import { getLocalDatabase, type AccountRecord, type CategoryRecord } from "../database/local-database";
import { createWebCanonicalSnapshot, currencyExponent } from "./adapters";
import { validateCanonicalSnapshot, type CanonicalRecord, type CanonicalSnapshot } from "./contract";
const stamp=(createdAt:string,updatedAt:string,deletedAt?:string)=>({createdAt,updatedAt,...(deletedAt?{deletedAt}:{})});
function accountFor(rows:AccountRecord[],id:string,entity:string):AccountRecord{const a=rows.find(x=>x.id===id);if(!a)throw new Error(`${entity} references missing account ${id}.`);return a;}
function minor(v:number,c:string,label:string):number{const e=currencyExponent(c),n=Math.round((v+Number.EPSILON)*10**e);if(!Number.isFinite(v)||!Number.isSafeInteger(n)||Math.abs(v*10**e-n)>1e-7)throw new Error(`${label} cannot be represented in ${c} minor units.`);return n;}
function categoryId(name:string|null,categories:CategoryRecord[],entity:string):string|null{if(name===null||!name.trim())return null;const found=categories.filter(c=>c.type==="expense"&&c.name.trim().toLocaleLowerCase()===name.trim().toLocaleLowerCase());if(found.length!==1)throw new Error(`${entity} category is ${found.length?"ambiguous":"unresolved"}.`);return found[0].id;}
export function webMonthlyRateToBps(rate:number):number{const n=rate*100;if(!Number.isFinite(rate)||rate<0||!Number.isSafeInteger(Math.round(n))||Math.abs(n-Math.round(n))>1e-7)throw new Error("Monthly interest rate cannot be represented in basis points.");return Math.round(n);}
function details(value:unknown):Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{value};}
/** Complete read-only export wrapper for all 13 canonical collections. */
export async function createCompleteWebCanonicalSnapshot(deviceId:string,exportedAt=new Date().toISOString()):Promise<CanonicalSnapshot>{
 const db=getLocalDatabase();
 const existingDevice=await db.settings.get("syncDeviceId");
 const stableDeviceId=typeof existingDevice?.value==="string"&&existingDevice.value.trim()
  ?existingDevice.value:deviceId;
 if(stableDeviceId!==existingDevice?.value){
  await db.settings.put({id:"syncDeviceId",key:"syncDeviceId",value:stableDeviceId,createdAt:exportedAt,updatedAt:exportedAt});
 }
 return db.transaction("r", [db.accounts,db.categories,db.recurring_rules,db.transactions,db.budgets,db.goals,db.goal_contributions,db.loans,db.loanPayments,db.subscriptions,db.subscriptionPayments,db.activity,db.settings], async () => {
 const core=await createWebCanonicalSnapshot(stableDeviceId,["accounts","categories","transactions","budgets","savings_goals","goal_contributions"],exportedAt);
 const accounts=await db.accounts.toArray(),categories=await db.categories.toArray();
 const recurringRules=await db.recurring_rules.toArray();
 const categoryIds=new Set(categories.map(category=>category.id));
 const recoveredCategories:CanonicalRecord[]=[];
 core.collections.recurring_rules=recurringRules.map(r=>{
  const a=accountFor(accounts,r.account_id,`Recurring rule ${r.id}`);
  if(!categoryIds.has(r.category_id)){
   // Preserve legacy schedules whose category was removed outside the recurring editor.
   // A clearly named placeholder keeps the backup restorable without mutating local data.
   recoveredCategories.push({id:r.category_id,createdAt:r.createdAt,updatedAt:r.updatedAt,name:`Recovered category (${r.category_id.slice(0,8)})`,type:r.type,icon:null,color:null,isSystem:false,sourceName:"Recovered from a recurring rule with a missing category"});
   categoryIds.add(r.category_id);
  }
  return{id:r.id,...stamp(r.createdAt,r.updatedAt,r.deletedAt),name:r.name,type:r.type,amountMinor:minor(r.amount,a.currency,`Recurring rule ${r.id}`),accountId:r.account_id,categoryId:r.category_id,frequency:r.frequency,intervalCount:r.interval_count,startDate:r.start_date,nextOccurrenceDate:r.next_occurrence_date,endDate:r.end_date,isActive:r.is_active,notes:r.notes,currencyCode:a.currency.toUpperCase()};
 });
 if(recoveredCategories.length)core.collections.categories=[...(core.collections.categories??[]),...recoveredCategories];
 const loans=await db.loans.toArray(),loanMap=new Map(loans.map(x=>[x.id,x]));
 core.collections.loans=loans.map(r=>{const a=accountFor(accounts,r.account_id,`Loan ${r.id}`);return{id:r.id,...stamp(r.createdAt,r.updatedAt,r.deletedAt),name:r.name,accountId:r.account_id,principalMinor:minor(r.principal_amount,a.currency,`Loan ${r.id} principal`),monthlyInterestRateBps:webMonthlyRateToBps(r.monthly_interest_rate),interestType:r.interest_type,termMonths:r.term_months,startDate:r.start_date,dueDate:r.due_date,status:r.status,category:r.category,notes:r.notes,currencyCode:a.currency.toUpperCase()};});
 core.collections.loan_payments=(await db.loanPayments.toArray()).map(r=>{const loan=loanMap.get(r.loan_id);if(!loan)throw new Error(`Loan payment ${r.id} references missing loan.`);const a=accountFor(accounts,loan.account_id,`Loan payment ${r.id}`);return{id:r.id,...stamp(r.createdAt,r.updatedAt,r.deletedAt),loanId:r.loan_id,amountMinor:minor(r.amount,a.currency,`Loan payment ${r.id}`),principalPaidMinor:minor(r.principal_paid,a.currency,`Loan payment ${r.id} principal`),interestPaidMinor:minor(r.interest_paid,a.currency,`Loan payment ${r.id} interest`),paymentDate:r.payment_date,notes:r.notes,allocationMethod:r.allocation_method,currencyCode:a.currency.toUpperCase()};});
 const subs=await db.subscriptions.toArray(),subMap=new Map(subs.map(x=>[x.id,x]));
 core.collections.subscriptions=subs.map(r=>{const a=accountFor(accounts,r.account_id,`Subscription ${r.id}`);return{id:r.id,...stamp(r.createdAt,r.updatedAt,r.deletedAt),name:r.name,accountId:r.account_id,amountMinor:minor(r.amount,a.currency,`Subscription ${r.id}`),billingFrequency:r.billing_frequency,nextBillingDate:r.next_billing_date,categoryId:categoryId(r.category,categories,`Subscription ${r.id}`),notes:r.notes,isActive:r.is_active,currencyCode:a.currency.toUpperCase()};});
 core.collections.subscription_payments=(await db.subscriptionPayments.toArray()).map(r=>{const sub=subMap.get(r.subscription_id);if(!sub)throw new Error(`Subscription payment ${r.id} references missing subscription.`);const a=accountFor(accounts,sub.account_id,`Subscription payment ${r.id}`);return{id:r.id,...stamp(r.createdAt,r.updatedAt,r.deletedAt),subscriptionId:r.subscription_id,amountMinor:minor(r.amount,a.currency,`Subscription payment ${r.id}`),billingDate:r.billing_date,paidAt:r.paid_date,notes:r.notes,currencyCode:a.currency.toUpperCase()};});
 core.collections.activity_logs=(await db.activity.toArray()).map(r=>({id:r.id,...stamp(r.createdAt,r.updatedAt,r.deletedAt),action:r.action,entityType:r.entity_type,entityId:r.entity_id,details:details(r.details),occurredAt:r.created_at}));
 core.collections.app_settings=(await db.settings.toArray()).filter(r=>!["syncDeviceId","syncBaseline"].includes(r.key)).map(r=>({id:r.key,...stamp(r.createdAt,r.updatedAt,r.deletedAt),key:r.key,value:r.value}));
 validateCanonicalSnapshot(core);return core
 });
}