import { getLocalDatabase, type AccountRecord, type CategoryRecord } from "../database/local-database";
import {
  SYNC_PROTOCOL_VERSION, SYNC_SCHEMA_VERSION, validateCanonicalSnapshot,
  type CanonicalRecord, type CanonicalSnapshot,
} from "./contract";

const ZERO_DECIMAL = new Set(["BIF","CLP","DJF","GNF","ISK","JPY","KMF","KRW","PYG","RWF","UGX","VND","VUV","XAF","XOF","XPF"]);
const THREE_DECIMAL = new Set(["BHD","IQD","JOD","KWD","LYD","OMR","TND"]);

export function currencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new Error("Unsupported currency code.");
  return ZERO_DECIMAL.has(code) ? 0 : THREE_DECIMAL.has(code) ? 3 : 2;
}
function toMinor(amount: number, exponent: number): number {
  if (!Number.isFinite(amount)) throw new Error("Invalid account opening balance.");
  const minor = Math.round((amount + Number.EPSILON) * 10 ** exponent);
  if (!Number.isSafeInteger(minor)) throw new Error("Account opening balance exceeds the supported range.");
  return minor;
}
function base(row: { id: string; createdAt: string; updatedAt: string; deletedAt?: string }): Pick<CanonicalRecord,"id"|"createdAt"|"updatedAt"|"deletedAt"> {
  return { id: row.id, createdAt: row.createdAt, updatedAt: row.updatedAt, ...(row.deletedAt ? { deletedAt: row.deletedAt } : {}) };
}
export function webAccountToCanonical(row: AccountRecord): CanonicalRecord {
  return { ...base(row), name: row.name, accountType: row.account_type, currencyCode: row.currency.toUpperCase(),
    openingBalanceMinor: toMinor(row.opening_balance, currencyExponent(row.currency)), isArchived: row.is_archived };
}
export function webCategoryToCanonical(row: CategoryRecord): CanonicalRecord {
  return { ...base(row), name: row.name, type: row.type, icon: row.icon, color: row.color, isSystem: row.is_system };
}
/** Exports only explicitly supported collections. No other local data is silently represented as synced. */
export async function createWebCanonicalSnapshot(deviceId: string, collections: ("accounts"|"categories")[] = ["accounts","categories"], exportedAt = new Date().toISOString()): Promise<CanonicalSnapshot> {
  if (!deviceId.trim()) throw new Error("A stable device ID is required.");
  const db = getLocalDatabase();
  const snapshot: CanonicalSnapshot = { format:"budgetnest.sync-snapshot", protocolVersion:SYNC_PROTOCOL_VERSION,
    schemaVersion:SYNC_SCHEMA_VERSION, exportedAt, deviceId, collections:{} };
  if (collections.includes("accounts")) snapshot.collections.accounts = (await db.accounts.toArray()).map(webAccountToCanonical);
  if (collections.includes("categories")) snapshot.collections.categories = (await db.categories.toArray()).map(webCategoryToCanonical);
  validateCanonicalSnapshot(snapshot);
  return snapshot;
}
