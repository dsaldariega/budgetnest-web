import { getLocalDatabase, type AccountRecord, type CategoryRecord, type TransactionRecord } from "../database/local-database";
import {
  SYNC_PROTOCOL_VERSION, SYNC_SCHEMA_VERSION, toMinorUnits, validateCanonicalSnapshot,
  type CanonicalRecord, type CanonicalSnapshot,
} from "./contract";

const ZERO_DECIMAL = new Set(["BIF","CLP","DJF","GNF","ISK","JPY","KMF","KRW","PYG","RWF","UGX","VND","VUV","XAF","XOF","XPF"]);
const THREE_DECIMAL = new Set(["BHD","IQD","JOD","KWD","LYD","OMR","TND"]);
export function currencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error("Unsupported currency code.");
  return ZERO_DECIMAL.has(code) ? 0 : THREE_DECIMAL.has(code) ? 3 : 2;
}
function base(row: { id:string; createdAt:string; updatedAt:string; deletedAt?:string }): Pick<CanonicalRecord,"id"|"createdAt"|"updatedAt"|"deletedAt"> {
  return { id:row.id, createdAt:row.createdAt, updatedAt:row.updatedAt, ...(row.deletedAt ? {deletedAt:row.deletedAt}: {}) };
}
export function webAccountToCanonical(row: AccountRecord): CanonicalRecord {
  return { ...base(row), name:row.name, accountType:row.account_type, currencyCode:row.currency.toUpperCase(),
    openingBalanceMinor:toMinorUnits(row.opening_balance,currencyExponent(row.currency)), isArchived:row.is_archived };
}
export function webCategoryToCanonical(row: CategoryRecord): CanonicalRecord {
  return { ...base(row), name:row.name, type:row.type, icon:row.icon, color:row.color, isSystem:row.is_system };
}
const LINKED_TRANSACTION_PREFIXES = ["loan-","loan-payment-","subscription-payment-","goal-contribution-"];
export function isPlatformLinkedTransaction(id:string):boolean {
  return LINKED_TRANSACTION_PREFIXES.some(prefix=>id.startsWith(prefix));
}
export function assertTwoDecimalCurrency(currency:string):void {
  if(currencyExponent(currency)!==2) throw new Error("This platform stores transaction amounts at two decimal places; this currency requires a different precision and cannot be exported losslessly yet.");
}
export function resolveWebTransactionCategory(row:TransactionRecord,categories:CategoryRecord[]):string|null {
  if(row.transaction_type==="transfer") return null;
  if(row.category===null || !row.category.trim()) return null;
  const matches=categories.filter(category=>category.type===row.transaction_type && category.name.trim().toLocaleLowerCase()===row.category!.trim().toLocaleLowerCase());
  if(matches.length!==1) throw new Error(matches.length===0
    ? `Transaction category "${row.category}" has no matching category record.`
    : `Transaction category "${row.category}" is ambiguous; it must be resolved before sync.`);
  return matches[0].id;
}
export function webTransactionToCanonical(row:TransactionRecord,accounts:AccountRecord[],categories:CategoryRecord[]):CanonicalRecord {
  const account=accounts.find(item=>item.id===row.account_id);
  if(!account) throw new Error(`Transaction ${row.id} references a missing account.`);
  assertTwoDecimalCurrency(account.currency);
  if(!Number.isFinite(row.amount)||row.amount<0) throw new Error(`Transaction ${row.id} has an invalid amount.`);
  const amountMinor=toMinorUnits(row.amount,2);
  if(Math.abs(row.amount*100-amountMinor)>1e-7) throw new Error(`Transaction ${row.id} has more than two decimal places.`);
  if(row.transaction_type==="transfer" && (!row.transfer_group_id || !row.transfer_direction)) throw new Error(`Transfer ${row.id} is missing its pair metadata.`);
  if(row.transaction_type!=="transfer" && (row.transfer_group_id || row.transfer_direction)) throw new Error(`Non-transfer transaction ${row.id} contains transfer metadata.`);
  return { ...base(row), accountId:row.account_id, categoryId:resolveWebTransactionCategory(row,categories),
    transferGroupId:row.transfer_group_id, transferDirection:row.transfer_direction, type:row.transaction_type,
    amountMinor, description:row.description??"", notes:null, occurredAt:row.transaction_date, currencyCode:account.currency.toUpperCase() };
}
export function assertCanonicalTransferPairs(rows:CanonicalRecord[]):void {
  const groups=new Map<string,CanonicalRecord[]>();
  for(const row of rows) if(row.type==="transfer") {
    const group=row.transferGroupId;
    if(typeof group!=="string"||!group) throw new Error(`Transfer ${row.id} is missing a transfer group.`);
    groups.set(group,[...(groups.get(group)??[]),row]);
  }
  for(const [group,pair] of groups) {
    const directions=pair.map(row=>row.transferDirection).sort().join(",");
    if(pair.length!==2||directions!=="in,out"||pair[0].accountId===pair[1].accountId||
      pair[0].amountMinor!==pair[1].amountMinor||pair[0].currencyCode!==pair[1].currencyCode||
      pair[0].deletedAt!==pair[1].deletedAt) throw new Error(`Transfer group ${group} is incomplete or inconsistent.`);
  }
}
/** Transactions require their account and category reference collections in the same snapshot. */
export async function createWebCanonicalSnapshot(deviceId:string,collections:("accounts"|"categories"|"transactions")[]=["accounts","categories","transactions"],exportedAt=new Date().toISOString()):Promise<CanonicalSnapshot>{
  if(!deviceId.trim()) throw new Error("A stable device ID is required.");
  if(collections.includes("transactions")&&(!collections.includes("accounts")||!collections.includes("categories"))) throw new Error("Transaction snapshots must include accounts and categories.");
  const db=getLocalDatabase();
  const snapshot:CanonicalSnapshot={format:"budgetnest.sync-snapshot",protocolVersion:SYNC_PROTOCOL_VERSION,schemaVersion:SYNC_SCHEMA_VERSION,exportedAt,deviceId,collections:{}};
  const accounts=collections.includes("accounts")?await db.accounts.toArray():[];
  const categories=collections.includes("categories")?await db.categories.toArray():[];
  if(collections.includes("accounts")) snapshot.collections.accounts=accounts.map(webAccountToCanonical);
  if(collections.includes("categories")) snapshot.collections.categories=categories.map(webCategoryToCanonical);
  if(collections.includes("transactions")) {
    const transactions=(await db.transactions.toArray()).filter(row=>!isPlatformLinkedTransaction(row.id));
    const mapped=transactions.map(row=>webTransactionToCanonical(row,accounts,categories));
    assertCanonicalTransferPairs(mapped);
    snapshot.collections.transactions=mapped;
  }
  validateCanonicalSnapshot(snapshot);
  return snapshot;
}
