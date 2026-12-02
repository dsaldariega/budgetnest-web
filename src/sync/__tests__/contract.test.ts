import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeSnapshot, fromMinorUnits, toMinorUnits, validateCanonicalSnapshot,
  type CanonicalSnapshot,
} from "../contract";

const snapshot = (collections: CanonicalSnapshot["collections"]): CanonicalSnapshot => ({
  format: "budgetnest.sync-snapshot", protocolVersion: 1, schemaVersion: 1,
  exportedAt: "2026-12-02T00:00:00.000Z", deviceId: "test-device", collections,
});
const account = (id: string, openingBalanceMinor = 12345) => ({
  id, name: "Cash", openingBalanceMinor,
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z",
});

test("canonical contract validates records and money uses integer minor units", () => {
  assert.doesNotThrow(() => validateCanonicalSnapshot(snapshot({ accounts: [account("a")] })));
  assert.equal(toMinorUnits(123.45), 12345);
  assert.equal(toMinorUnits(123), 12300);
  assert.equal(fromMinorUnits(12345), 123.45);
  assert.equal(toMinorUnits(1234, 0), 1234);
});

test("canonical serialization is stable across collection and record ordering", () => {
  const left = snapshot({ accounts: [account("b"), account("a")] });
  const right = snapshot({ accounts: [account("a"), account("b")] });
  assert.equal(canonicalizeSnapshot(left), canonicalizeSnapshot(right));
});

test("contract rejects duplicate IDs, invalid timestamps, and decimal money fields", () => {
  assert.throws(() => validateCanonicalSnapshot(snapshot({ accounts: [account("a"), account("a")] })), /Duplicate/);
  assert.throws(() => validateCanonicalSnapshot(snapshot({ accounts: [{ ...account("a"), updatedAt: "yesterday" }] })), /Invalid canonical record/);
  assert.throws(() => validateCanonicalSnapshot(snapshot({ accounts: [account("a", 12.5)] })), /safe integer/);
});

test("contract rejects unsupported collections and protocol versions", () => {
  assert.throws(() => validateCanonicalSnapshot(snapshot({ unknown: [] } as never)), /Unsupported sync collection/);
  assert.throws(() => validateCanonicalSnapshot({ ...snapshot({}), protocolVersion: 2 }), /Unsupported/);
});

test("minor-unit conversion rejects invalid precision and unsafe amounts", () => {
  assert.throws(() => toMinorUnits(10, 4), /Invalid amount/);
  assert.throws(() => fromMinorUnits(Number.MAX_SAFE_INTEGER + 1), /Invalid minor-unit/);
});

test("canonical contract rejects unsupported loan payment allocation methods", () => {
  assert.throws(() => validateCanonicalSnapshot(snapshot({
    loan_payments: [{
      id: "payment-1", createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-02T00:00:00.000Z", allocationMethod: "unsupported",
    }],
  })), /allocation method/);
});


test("canonical validation checks relationships when referenced collections are present", () => {
  const base = snapshot({
    accounts: [account("account-1")],
    categories: [{ id: "category-1", name: "Food", type: "expense", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z" }],
    transactions: [{
      id: "tx-1", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z",
      accountId: "missing-account", categoryId: "category-1", type: "expense", amountMinor: 100,
      description: "Test", occurredAt: "2026-12-02T00:00:00.000Z", currencyCode: "PHP",
    }],
  });
  assert.throws(() => validateCanonicalSnapshot(base), /references missing accounts/);
});

test("canonical validation rejects broken transfer pairs", () => {
  const base = snapshot({
    accounts: [account("account-1"), account("account-2")],
    transactions: [{
      id: "tx-out", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z",
      accountId: "account-1", transferGroupId: "group-1", transferDirection: "out",
      type: "transfer", amountMinor: 100, currencyCode: "PHP", occurredAt: "2026-12-02T00:00:00.000Z",
    }],
  });
  assert.throws(() => validateCanonicalSnapshot(base), /Transfer group group-1/);
});