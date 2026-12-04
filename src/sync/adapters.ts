import { getLocalDatabase, type AccountRecord, type CategoryRecord, type TransactionRecord, type BudgetRecord, type GoalRecord, type GoalContributionRecord } from "../database/local-database";
import {
  SYNC_PROTOCOL_VERSION, SYNC_SCHEMA_VERSION, toMinorUnits, validateCanonicalSnapshot,
  type CanonicalRecord, type CanonicalSnapshot,
} from "./contract";

const ZERO_DECIMAL = new Set(["BIF","CLP","DJF","GNF","ISK","JPY","KMF","KRW","PYG","RWF","UGX","VND","VUV","XAF","XOF","XPF"]);
const THREE_DECIMAL = new Set(["BHD","IQD","JOD","KWD","LYD","OMR","TND"]);
export function currencyExponent(currency: string): number {
  const code=currency.toUpperCase(); if(!/^[A-Z]{3}$/.test(code))throw new Error("Unsupported currency code.");
  return ZERO_DECIMAL.has(code)?0:THREE_DECIMAL.has(code)?3:2;
}
function base(row:{id:string;createdAt:string;updatedAt:string;deletedAt?:string}):Pick<CanonicalRecord,"id"|"createdAt"|"updatedAt"|"deletedAt">{return{id:row.id,createdAt:row.createdAt,updatedAt:row.updatedAt,...(row.deletedAt?{deletedAt:row.deletedAt}:{})};}
function money(amount:number,currency:string,entity:string):number{
 const exponent=currencyExponent(currency);const result=toMinorUnits(amount,exponent);
 if(Math.abs(amount*10**exponent-result)>1e-7)throw new Error(`${entity} has more decimal places than ${currency} supports.`);
 return result;
}
export function webAccountToCanonical(row:AccountRecord):CanonicalRecord{return{...base(row),name:row.name,accountType:row.account_type,currencyCode:row.currency.toUpperCase(),openingBalanceMinor:money(row.opening_balance,row.currency,"Account balance"),isArchived:row.is_archived};}
export function webCategoryToCanonical(row:CategoryRecord):CanonicalRecord{return{...base(row),name:row.name,type:row.type,icon:row.icon,color:row.color,isSystem:row.is_system,sourceName:row.source_name??null};}
const LINKED_TRANSACTION_PREFIXES=["loan-","loan-payment-","subscription-payment-","goal-contribution-"];
export function isPlatformLinkedTransaction(id:string):boolean{return LINKED_TRANSACTION_PREFIXES.some(prefix=>id.startsWith(prefix));}
export function assertTwoDecimalCurrency(currency:string):void{if(currencyExponent(currency)!==2)throw new Error("This platform stores transaction amounts at two decimal places; this currency requires a different precision and cannot be exported losslessly yet.");}
export function resolveWebTransactionCategory(row:TransactionRecord,categories:CategoryRecord[]):string|null{
 if(row.transaction_type==="transfer"||row.category===null||!row.category.trim())return null;
 const matches=categories.filter(c=>c.type===row.transaction_type&&c.name.trim().toLocaleLowerCase()===row.category!.trim().toLocaleLowerCase());
 if(matches.length>1)throw new Error(`Transaction category "${row.category}" is ambiguous; it must be resolved before sync.`);
 // Preserve the transaction even when its legacy category was deleted or never seeded.
 // The category is restored as unassigned rather than blocking the entire backup.
 return matches[0]?.id??null;
}
export function webTransactionToCanonical(row:TransactionRecord,accounts:AccountRecord[],categories:CategoryRecord[]):CanonicalRecord{
 const account=accounts.find(x=>x.id===row.account_id);if(!account)throw new Error(`Transaction ${row.id} references a missing account.`);
 assertTwoDecimalCurrency(account.currency);if(!Number.isFinite(row.amount)||row.amount<0)throw new Error(`Transaction ${row.id} has an invalid amount.`);
 const amountMinor=money(row.amount,account.currency,`Transaction ${row.id}`);
 if(row.transaction_type==="transfer"&&(!row.transfer_group_id||!row.transfer_direction))throw new Error(`Transfer ${row.id} is missing its pair metadata.`);
 if(row.transaction_type!=="transfer"&&(row.transfer_group_id||row.transfer_direction))throw new Error(`Non-transfer transaction ${row.id} contains transfer metadata.`);
 return{...base(row),accountId:row.account_id,categoryId:resolveWebTransactionCategory(row,categories),transferGroupId:row.transfer_group_id,transferDirection:row.transfer_direction,type:row.transaction_type,amountMinor,description:row.description??"",notes:null,occurredAt:row.transaction_date,currencyCode:account.currency.toUpperCase()};
}
export function assertCanonicalTransferPairs(rows:CanonicalRecord[]):void{
 const groups=new Map<string,CanonicalRecord[]>();for(const row of rows)if(row.type==="transfer"){const g=row.transferGroupId;if(typeof g!=="string"||!g)throw new Error(`Transfer ${row.id} is missing a transfer group.`);groups.set(g,[...(groups.get(g)??[]),row]);}
 for(const [g,p] of groups){const dirs=p.map(x=>x.transferDirection).sort().join(",");if(p.length!==2||dirs!=="in,out"||p[0].accountId===p[1].accountId||p[0].amountMinor!==p[1].amountMinor||p[0].currencyCode!==p[1].currencyCode||p[0].deletedAt!==p[1].deletedAt)throw new Error(`Transfer group ${g} is incomplete or inconsistent.`);}
}
function findAccount(accounts:AccountRecord[],id:string,entity:string):AccountRecord{const a=accounts.find(x=>x.id===id);if(!a)throw new Error(`${entity} references missing account ${id}.`);return a;}
export function recoverMissingBudgetCategories(budgets:BudgetRecord[],categories:CategoryRecord[]):CategoryRecord[]{
 const recovered=new Map<string,CategoryRecord>();
 for(const budget of budgets){
  const name=budget.category.trim();
  if(!name||categories.some(category=>category.type==="expense"&&category.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase()))continue;
  const key=name.toLocaleLowerCase();
  if(!recovered.has(key))recovered.set(key,{
   id:"recovered-budget-category-"+encodeURIComponent(key),name,type:"expense",
   icon:null,color:null,source_name:"Recovered from a budget whose original category is missing",
   is_system:false,createdAt:budget.createdAt,updatedAt:budget.updatedAt,
  });
 }
 return [...recovered.values()];
}
function resolveBudgetCategory(name:string,categories:CategoryRecord[],id:string):string{
 const matches=categories.filter(c=>c.type==="expense"&&c.name.trim().toLocaleLowerCase()===name.trim().toLocaleLowerCase());
 if(matches.length!==1)throw new Error(matches.length===0?`Budget ${id} category "${name}" has no matching expense category.`:`Budget ${id} category "${name}" is ambiguous.`);
 return matches[0].id;
}
export function webBudgetToCanonical(row:BudgetRecord,accounts:AccountRecord[],categories:CategoryRecord[]):CanonicalRecord{
 const a=findAccount(accounts,row.account_id,`Budget ${row.id}`);
 return{...base(row),name:row.name,accountId:row.account_id,categoryId:resolveBudgetCategory(row.category,categories,row.id),period:row.period,startDate:row.start_date,endDate:row.end_date,amountMinor:money(row.amount,a.currency,`Budget ${row.id}`),rolloverEnabled:false,currencyCode:a.currency.toUpperCase()};
}
export function webGoalToCanonical(row:GoalRecord,accounts:AccountRecord[]):CanonicalRecord{
 const a=findAccount(accounts,row.account_id,`Goal ${row.id}`);
 return{...base(row),name:row.name,targetAmountMinor:money(row.target_amount,a.currency,`Goal ${row.id} target`),currentAmountMinor:money(row.current_amount,a.currency,`Goal ${row.id} balance`),targetDate:row.target_date,status:row.status,accountId:row.account_id,currencyCode:a.currency.toUpperCase()};
}
export function webGoalContributionToCanonical(row:GoalContributionRecord,goals:GoalRecord[],accounts:AccountRecord[]):CanonicalRecord{
 const goal=goals.find(x=>x.id===row.goal_id);if(!goal)throw new Error(`Contribution ${row.id} references missing goal ${row.goal_id}.`);
 const a=findAccount(accounts,goal.account_id,`Contribution ${row.id}`);
 return{...base(row),goalId:row.goal_id,amountMinor:money(row.amount,a.currency,`Contribution ${row.id}`),contributedAt:row.contributed_at,note:row.note};
}
/** Exports only normalized collections. Transaction/budget/goal references are bundled with dependencies. */
export async function createWebCanonicalSnapshot(deviceId:string,collections:("accounts"|"categories"|"transactions"|"budgets"|"savings_goals"|"goal_contributions")[]=["accounts","categories","transactions","budgets","savings_goals","goal_contributions"],exportedAt=new Date().toISOString()):Promise<CanonicalSnapshot>{
 if(!deviceId.trim())throw new Error("A stable device ID is required.");
 const needsAccounts=collections.some(x=>["transactions","budgets","savings_goals","goal_contributions"].includes(x));
 const needsCategories=collections.some(x=>["transactions","budgets"].includes(x));
 if(needsAccounts&&!collections.includes("accounts"))throw new Error("Financial snapshots must include accounts.");
 if(needsCategories&&!collections.includes("categories"))throw new Error("Transaction and budget snapshots must include categories.");
 const db=getLocalDatabase();const snapshot:CanonicalSnapshot={format:"budgetnest.sync-snapshot",protocolVersion:SYNC_PROTOCOL_VERSION,schemaVersion:SYNC_SCHEMA_VERSION,exportedAt,deviceId,collections:{}};
 const accounts=collections.includes("accounts")?await db.accounts.toArray():[];
 const categories=collections.includes("categories")?await db.categories.toArray():[];
 const goals=collections.includes("savings_goals")?await db.goals.toArray():[];
 if(collections.includes("accounts"))snapshot.collections.accounts=accounts.map(webAccountToCanonical);
 if(collections.includes("categories"))snapshot.collections.categories=categories.map(webCategoryToCanonical);
 if(collections.includes("transactions")){const rows=(await db.transactions.toArray()).filter(x=>!isPlatformLinkedTransaction(x.id));const mapped=rows.map(x=>webTransactionToCanonical(x,accounts,categories));assertCanonicalTransferPairs(mapped);snapshot.collections.transactions=mapped;}
 if(collections.includes("budgets")){
  const budgets=await db.budgets.toArray();
  // Preserve legacy budget categories that were removed or renamed by adding
  // snapshot-only recovered categories; never mutate the user's live categories.
  const recovered=recoverMissingBudgetCategories(budgets,categories);
  snapshot.collections.categories=[...(snapshot.collections.categories??[]),...recovered.map(webCategoryToCanonical)];
  const exportCategories=[...categories,...recovered];
  snapshot.collections.budgets=budgets.map(x=>webBudgetToCanonical(x,accounts,exportCategories));
 }
 if(collections.includes("savings_goals"))snapshot.collections.savings_goals=goals.map(x=>webGoalToCanonical(x,accounts));
 if(collections.includes("goal_contributions"))snapshot.collections.goal_contributions=(await db.goal_contributions.toArray()).map(x=>webGoalContributionToCanonical(x,goals,accounts));
 validateCanonicalSnapshot(snapshot);return snapshot;
}
