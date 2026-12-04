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

  const idsByCollection = new Map<string, Set<string>>();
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
    idsByCollection.set(name, ids);
    if (name === "loan_payments") {
      for (const row of rows as CanonicalRecord[]) {
        if (row.allocationMethod !== undefined &&
            row.allocationMethod !== "manual" && row.allocationMethod !== "automatic") {
          throw new Error(`Invalid loan payment allocation method in record ${row.id}.`);
        }
      }
    }
  }

  // The validation loop above has checked every supplied collection and record.
  // Narrow the unknown JSON payload only after those runtime checks succeed.
  const collections = value.collections as Partial<Record<SyncCollection, CanonicalRecord[]>>;

  // Partial snapshots are valid. When both sides of a relationship are present,
  // validate the reference so a sync payload cannot silently carry a broken graph.
  const references: Array<[SyncCollection, string, SyncCollection]> = [
    ["recurring_rules", "accountId", "accounts"],
    ["recurring_rules", "categoryId", "categories"],
    ["transactions", "accountId", "accounts"],
    ["transactions", "categoryId", "categories"],
    ["budgets", "accountId", "accounts"],
    ["budgets", "categoryId", "categories"],
    ["savings_goals", "accountId", "accounts"],
    ["goal_contributions", "goalId", "savings_goals"],
    ["subscriptions", "accountId", "accounts"],
    ["subscriptions", "categoryId", "categories"],
    ["subscription_payments", "subscriptionId", "subscriptions"],
    ["loans", "accountId", "accounts"],
    ["loan_payments", "loanId", "loans"],
  ];

  for (const [source, field, target] of references) {
    const sourceRows = collections[source];
    const targetIds = idsByCollection.get(target);
    if (!sourceRows || !targetIds) continue;
    for (const row of sourceRows) {
      const reference = row[field];
      if (reference === null || reference === undefined) continue;
      if (typeof reference !== "string" || !targetIds.has(reference)) {
        throw new Error(`${source} record ${row.id} references missing ${target} record ${String(reference)}.`);
      }
    }
  }

  const transactions = collections.transactions;
  if (transactions) {
    const groups = new Map<string, CanonicalRecord[]>();
    for (const row of transactions) {
      if (row.type !== "transfer") continue;
      if (typeof row.transferGroupId !== "string" || !row.transferGroupId.trim()) {
        throw new Error(`Transfer ${row.id} is missing a transfer group.`);
      }
      const group = groups.get(row.transferGroupId) ?? [];
      group.push(row);
      groups.set(row.transferGroupId, group);
    }
    for (const [groupId, rows] of groups) {
      const outgoing = rows.filter(row => row.transferDirection === "out");
      const incoming = rows.filter(row => row.transferDirection === "in");
      if (rows.length !== 2 || outgoing.length !== 1 || incoming.length !== 1) {
        throw new Error(`Transfer group ${groupId} must contain one outgoing and one incoming entry.`);
      }
      const [source, destination] = [outgoing[0]!, incoming[0]!];
      if (source.accountId === destination.accountId ||
          source.amountMinor !== destination.amountMinor ||
          source.currencyCode !== destination.currencyCode ||
          source.deletedAt !== destination.deletedAt) {
        throw new Error(`Transfer group ${groupId} contains inconsistent entries.`);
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
