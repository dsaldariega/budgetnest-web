import type { Table } from "dexie";
import { getLocalDatabase, type AccountRecord, type LocalRecord, type TransactionRecord } from "./local-database";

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
export async function saveLocalAccount(input: AccountInput) { const { id, ...rest } = input; return new LocalRepository(getLocalDatabase().accounts).put({ id: id || newId(), ...rest }); }
export async function updateLocalAccount(id: string, patch: Partial<Omit<AccountRecord, "id" | "createdAt" | "updatedAt">>) { return new LocalRepository(getLocalDatabase().accounts).update(id, patch); }
export async function removeLocalAccount(id: string) { return new LocalRepository(getLocalDatabase().accounts).remove(id); }
export async function listLocalTransactions(includeDeleted = false) { return new LocalRepository(getLocalDatabase().transactions).list(includeDeleted); }
export async function saveLocalTransaction(input: TransactionInput) { const { id, ...rest } = input; return new LocalRepository(getLocalDatabase().transactions).put({ id: id || newId(), ...rest }); }
export async function updateLocalTransaction(id: string, patch: Partial<Omit<TransactionRecord, "id" | "createdAt" | "updatedAt">>) { return new LocalRepository(getLocalDatabase().transactions).update(id, patch); }
export async function removeLocalTransaction(id: string) { const db = getLocalDatabase(); const existing = await db.transactions.get(id); if (!existing || existing.deletedAt) return; if (existing.transfer_group_id) { await db.transaction("rw", db.transactions, async () => { const siblings = await db.transactions.where("transfer_group_id").equals(existing.transfer_group_id!).toArray(); const now = timestamp(); for (const row of siblings) await db.transactions.put({ ...row, updatedAt: now, deletedAt: now }); }); return; } await new LocalRepository(db.transactions).remove(id); }
export async function saveLocalTransfer(input: Omit<TransactionInput, "id" | "transfer_direction" | "transfer_group_id"> & { destinationAccountId: string }) { const db = getLocalDatabase(); const groupId = newId(); const now = timestamp(); const { destinationAccountId, ...common } = input; const source: TransactionRecord = { ...common, id: newId(), createdAt: now, updatedAt: now, transfer_group_id: groupId, transfer_direction: "out" }; const destination: TransactionRecord = { ...common, id: newId(), account_id: destinationAccountId, createdAt: now, updatedAt: now, transfer_group_id: groupId, transfer_direction: "in" }; await db.transaction("rw", db.transactions, async () => { await db.transactions.bulkPut([source, destination]); }); return { source, destination }; }
