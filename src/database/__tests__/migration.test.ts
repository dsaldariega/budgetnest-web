import "fake-indexeddb/auto";
import Dexie from "dexie";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { closeLocalDatabase, getLocalDatabase } from "../local-database";
import { ensureLocalFinancialData } from "../migration";

Object.defineProperty(globalThis, "window", {
  value: { dispatchEvent: () => true },
  configurable: true,
});

afterEach(async () => {
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});

test("legacy migration preserves both sides of account transfers", async () => {
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const now = "2026-12-02T00:00:00.000Z";
  const migrated = await ensureLocalFinancialData(async () => ({
    defaultCurrency: "PHP",
    accounts: [
      { id: "cash", name: "Cash", account_type: "cash", currency: "PHP", opening_balance: 1000 },
      { id: "bank", name: "Bank", account_type: "bank", currency: "PHP", opening_balance: 0 },
    ],
    transactions: [
      {
        id: "transfer-out", account_id: "cash", transaction_type: "transfer",
        amount: 250, category: null, description: "Move to bank",
        transaction_date: "2026-12-01", transfer_group_id: "transfer-1",
        transfer_direction: "out", created_at: now,
      },
      {
        id: "transfer-in", account_id: "bank", transaction_type: "transfer",
        amount: 250, category: null, description: "Move to bank",
        transaction_date: "2026-12-01", transfer_group_id: "transfer-1",
        transfer_direction: "in", created_at: now,
      },
    ],
  }));
  assert.equal(migrated, true);
  const rows = await getLocalDatabase().transactions.toArray();
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map(row => [row.id, row.transfer_direction]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    [["transfer-in", "in"], ["transfer-out", "out"]],
  );
});

test("legacy migration rejects incomplete transfer groups without setting the migration marker", async () => {
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  await assert.rejects(
    () => ensureLocalFinancialData(async () => ({
      accounts: [
        { id: "cash", name: "Cash", account_type: "cash", currency: "PHP", opening_balance: 1000 },
      ],
      transactions: [
        {
          id: "transfer-out", account_id: "cash", transaction_type: "transfer",
          amount: 250, category: null, description: null,
          transaction_date: "2026-12-01", transfer_group_id: "transfer-1",
          transfer_direction: "out",
        },
      ],
    })),
    /one outgoing and one incoming entry/,
  );
  assert.equal((await getLocalDatabase().settings.get("local-financial-data-v1"))?.value, undefined);
});
