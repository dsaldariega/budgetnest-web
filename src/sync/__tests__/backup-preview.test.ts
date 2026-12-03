import test from "node:test";
import assert from "node:assert/strict";
import { createCanonicalBackupPreview } from "../backup-preview";

const stamp = "2026-12-02T00:00:00.000Z";
const snapshot = (collections: Record<string, unknown[]> = {}) => ({
  format: "budgetnest.sync-snapshot",
  protocolVersion: 1,
  schemaVersion: 1,
  exportedAt: stamp,
  deviceId: "web-device-1",
  collections,
});

test("backup preview reports only populated collections and total record count", () => {
  const preview = createCanonicalBackupPreview(snapshot({
    accounts: [
      { id: "a1", name: "Cash", openingBalanceMinor: 100, createdAt: stamp, updatedAt: stamp },
      { id: "a2", name: "Bank", openingBalanceMinor: 200, createdAt: stamp, updatedAt: stamp },
    ],
    transactions: [
      { id: "t1", amountMinor: 50, createdAt: stamp, updatedAt: stamp },
    ],
    loans: [],
  }));

  assert.deepEqual(preview, {
    exportedAt: stamp,
    deviceId: "web-device-1",
    totalRecords: 3,
    collections: [
      { name: "accounts", count: 2 },
      { name: "transactions", count: 1 },
    ],
  });
});

test("backup preview accepts a valid empty snapshot", () => {
  assert.deepEqual(createCanonicalBackupPreview(snapshot()), {
    exportedAt: stamp,
    deviceId: "web-device-1",
    totalRecords: 0,
    collections: [],
  });
});

test("backup preview rejects malformed or unsupported snapshots", () => {
  assert.throws(() => createCanonicalBackupPreview({ ...snapshot(), schemaVersion: 99 }), /Unsupported/);
  assert.throws(() => createCanonicalBackupPreview(snapshot({ unknown: [] })), /Unsupported sync collection/);
});
