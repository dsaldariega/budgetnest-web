import test from "node:test";
import assert from "node:assert/strict";
import { parseTransactionsCsv, serializeTransactionsCsv, type TransactionCsvRow } from "../transaction-csv";

test("transaction CSV export can be imported without losing quoted fields", () => {
  const rows: TransactionCsvRow[] = [{
    id: "tx-1",
    account_id: "cash-account",
    transaction_type: "expense",
    amount: 125.5,
    category: "Food & dining",
    description: 'Lunch, "special" edition',
    transaction_date: "2026-12-04",
    transfer_group_id: null,
    transfer_direction: null,
  }];
  const parsed = parseTransactionsCsv(serializeTransactionsCsv(rows));
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(parsed.rows, rows);
});

test("transaction CSV template header is valid and imports no records", () => {
  const parsed = parseTransactionsCsv(serializeTransactionsCsv([]));
  assert.deepEqual(parsed.rows, []);
  assert.deepEqual(parsed.errors, []);
});

test("transaction CSV rejects malformed dates and incomplete transfer entries", () => {
  const malformed = [
    "id,account_id,transaction_type,amount,category,description,transaction_date,transfer_group_id,transfer_direction",
    "bad-date,cash,expense,10,Food,Test,2026-02-30,,",
    "bad-transfer,cash,transfer,10,,Move,2026-12-04,group-1,",
  ].join("\n");
  const parsed = parseTransactionsCsv(malformed);
  assert.equal(parsed.rows.length, 0);
  assert.equal(parsed.errors.length, 2);
});
