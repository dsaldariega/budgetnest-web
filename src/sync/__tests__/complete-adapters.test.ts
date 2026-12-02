import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import Dexie from "dexie";
import { closeLocalDatabase, getLocalDatabase } from "../../database/local-database";
import { createCompleteWebCanonicalSnapshot, webMonthlyRateToBps } from "../complete-adapters";

test("monthly percentage converts exactly to basis points", () => {
  assert.equal(webMonthlyRateToBps(5), 500);
  assert.equal(webMonthlyRateToBps(0.25), 25);
  assert.throws(() => webMonthlyRateToBps(0.001), /basis points/);
});

test("complete snapshot exports canonical collections but excludes internal sync metadata", async () => {
  Object.defineProperty(globalThis, "window", { value: {}, configurable: true });
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const db = getLocalDatabase();
  const now = "2026-12-02T00:00:00.000Z";
  await db.accounts.put({
    id: "account-1", name: "Cash", account_type: "cash", currency: "PHP",
    opening_balance: 100, is_archived: false, createdAt: now, updatedAt: now,
  });
  await db.settings.bulkPut([
    { id: "defaultCurrency", key: "defaultCurrency", value: "PHP", createdAt: now, updatedAt: now },
    { id: "syncDeviceId", key: "syncDeviceId", value: "device-secret-id", createdAt: now, updatedAt: now },
    { id: "syncBaseline", key: "syncBaseline", value: { private: "internal" }, createdAt: now, updatedAt: now },
  ]);
  const snapshot = await createCompleteWebCanonicalSnapshot("test-device", now);
  assert.equal(snapshot.collections.accounts?.length, 1);
  assert.equal(snapshot.collections.app_settings?.length, 1);
  assert.equal(snapshot.collections.app_settings?.[0]?.key, "defaultCurrency");
  assert.equal(snapshot.collections.recurring_rules?.length, 0);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});
