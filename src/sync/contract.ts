/**
 * Platform-neutral BudgetNest sync contract.
 *
 * This module contains no database, browser, React, or Expo dependencies.
 * Persisted platform records must be adapted to this shape before sync.
 */
export const SYNC_PROTOCOL_VERSION = 1 as const;
export const SYNC_SCHEMA_VERSION = 1 as const;

export const SYNC_COLLECTIONS = [
  "accounts",
  "categories",
  "recurring_rules",
  "transactions",
  "budgets",
  "savings_goals",
  "goal_contributions",
  "subscriptions",
  "subscription_payments",
  "loans",
  "loan_payments",
  "activity_logs",
  "app_settings",
] as const;

export type SyncCollection = typeof SYNC_COLLECTIONS[number];
export type CanonicalRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Null/absent means live. A timestamp is a replicated delete tombstone. */
  deletedAt?: string | null;
  [field: string]: unknown;
};
export type CanonicalSnapshot = {
  format: "budgetnest.sync-snapshot";
  protocolVersion: typeof SYNC_PROTOCOL_VERSION;
  schemaVersion: typeof SYNC_SCHEMA_VERSION;
  exportedAt: string;
  deviceId: string;
  collections: Partial<Record<SyncCollection, CanonicalRecord[]>>;
};

const MONEY_FIELDS = new Set([
  "openingBalanceMinor", "amountMinor", "targetAmountMinor", "currentAmountMinor",
  "principalMinor", "interestPaidMinor", "principalPaidMinor",
]);

export function validateCanonicalSnapshot(value: unknown): asserts value is CanonicalSnapshot {
  if (!isObject(value) || value.format !== "budgetnest.sync-snapshot" ||
      value.protocolVersion !== SYNC_PROTOCOL_VERSION || value.schemaVersion !== SYNC_SCHEMA_VERSION ||
      !isIsoDate(value.exportedAt) || typeof value.deviceId !== "string" || !value.deviceId.trim() ||
      !isObject(value.collections)) {
    throw new Error("Unsupported or malformed BudgetNest sync snapshot.");
  }

  for (const [name, rows] of Object.entries(value.collections)) {
    if (!SYNC_COLLECTIONS.includes(name as SyncCollection) || !Array.isArray(rows)) {
      throw new Error(`Unsupported sync collection: ${name}`);
    }
    const ids = new Set<string>();
    for (const row of rows) {
      if (!isObject(row) || typeof row.id !== "string" || !row.id.trim() ||
          !isIsoDate(row.createdAt) || !isIsoDate(row.updatedAt) ||
          (row.deletedAt !== undefined && row.deletedAt !== null && !isIsoDate(row.deletedAt))) {
        throw new Error(`Invalid canonical record in ${name}.`);
      }
      if (ids.has(row.id)) throw new Error(`Duplicate record ID in ${name}: ${row.id}`);
      ids.add(row.id);
      for (const [field, fieldValue] of Object.entries(row)) {
        if (MONEY_FIELDS.has(field) && fieldValue !== undefined &&
            (!Number.isSafeInteger(fieldValue) || (fieldValue as number) < 0)) {
          throw new Error(`Money field ${field} must be a non-negative safe integer in minor units.`);
        }
      }
    }
  }
}

/** Converts a decimal major-unit value into integer minor units without binary-float drift. */
export function toMinorUnits(amount: number, currencyExponent = 2): number {
  if (!Number.isFinite(amount) || !Number.isInteger(currencyExponent) ||
      currencyExponent < 0 || currencyExponent > 3) {
    throw new Error("Invalid amount or currency exponent.");
  }
  const result = Math.round((amount + Number.EPSILON) * (10 ** currencyExponent));
  if (!Number.isSafeInteger(result)) throw new Error("Amount exceeds the supported safe integer range.");
  return result;
}

export function fromMinorUnits(amountMinor: number, currencyExponent = 2): number {
  if (!Number.isSafeInteger(amountMinor) || !Number.isInteger(currencyExponent) ||
      currencyExponent < 0 || currencyExponent > 3) {
    throw new Error("Invalid minor-unit amount or currency exponent.");
  }
  return amountMinor / (10 ** currencyExponent);
}

/** Stable JSON for hashing and equality checks across IndexedDB and SQLite adapters. */
export function canonicalizeSnapshot(snapshot: CanonicalSnapshot): string {
  validateCanonicalSnapshot(snapshot);
  const collections = Object.fromEntries(
    Object.entries(snapshot.collections)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, rows]) => [
        name,
        [...(rows ?? [])]
          .sort((a, b) => a.id.localeCompare(b.id))
          .map(sortObject),
      ]),
  );
  return JSON.stringify(sortObject({ ...snapshot, collections }));
}

function sortObject(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortObject);
  if (isObject(value)) return Object.fromEntries(
    Object.keys(value).sort().map(key => [key, sortObject(value[key])]),
  );
  return value;
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) &&
    /^\d{4}-\d{2}-\d{2}T/.test(value);
}
