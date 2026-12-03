import test from "node:test";
import assert from "node:assert/strict";
import {
  parseTransactionsCsv,
  serializeTransactionsCsv,
  type TransactionCsvRow,
} from "../transaction-csv";

const sample: TransactionCsvRow[] = [
  {
    id: "txn-1", account_id: "cash-1", transaction_type: "expense",
    amount: 125.5, category: "Food, dining", description: "Lunch, with team",
    transaction_date: "2026-12-03", transfer_group_id: null, transfer_direction: null,
  },
  {
    id: "txn-2", account_id: "cash-1", transaction_type: "transfer",
    amount: 500, category: null, description: "Move to bank",
    transaction_date: "2026-12-03", transfer_group_id: "group-1", transfer_direction: "out",
  },
];

test("transaction CSV round trips commas, quotes, and newlines", () => {
  const csv = serializeTransactionsCsv(sample);
  const result = parseTransactionsCsv(csv);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.rows, sample);
});

test("transaction CSV rejects files with a different header", () => {
  const result = parseTransactionsCsv("date,amount\n2026-12-03,100");
  assert.equal(result.rows.length, 0);
  assert.match(result.errors[0], /not a BudgetNest/);
});

test("transaction CSV reports malformed and invalid rows", () => {
  const csv = serializeTransactionsCsv(sample).replace("125.5", "-1");
  const result = parseTransactionsCsv(csv);
  assert.equal(result.rows.length, 1);
  assert.match(result.errors[0], /Row 2/);
});

test("transaction CSV rejects incomplete transfer metadata", () => {
  const csv = serializeTransactionsCsv(sample).replace("group-1,out", ",");
  const result = parseTransactionsCsv(csv);
  assert.equal(result.rows.length, 1);
  assert.match(result.errors[0], /transfer details/);
});
