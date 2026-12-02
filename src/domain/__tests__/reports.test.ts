import { test } from "node:test";
import { strict as assert } from "node:assert";
import { buildFinancialReport, getReportRange } from "../reports";

const accounts = [
  { id: "cash-php", currency: "PHP" },
  { id: "bank-usd", currency: "USD" },
];

test("report ranges cover this month, three calendar months, and year to date", () => {
  const now = new Date(2026, 11, 2, 12);
  assert.deepEqual(getReportRange("month", now), { start: "2026-12-01", end: "2026-12-02" });
  assert.deepEqual(getReportRange("quarter", now), { start: "2026-10-01", end: "2026-12-02" });
  assert.deepEqual(getReportRange("year", now), { start: "2026-01-01", end: "2026-12-02" });
});

test("reports separate currencies, exclude transfers, and count linked cash movements once", () => {
  const report = buildFinancialReport(accounts, [
    { id: "salary", account_id: "cash-php", transaction_type: "income", amount: 30000, category: "Salary", transaction_date: "2026-12-01" },
    { id: "loan-proceeds", account_id: "cash-php", transaction_type: "income", amount: 10000, category: "Loan proceeds", transaction_date: "2026-12-01" },
    { id: "loan-repayment", account_id: "cash-php", transaction_type: "expense", amount: 2500, category: "Loan repayment", transaction_date: "2026-12-02" },
    { id: "subscription-payment", account_id: "cash-php", transaction_type: "expense", amount: 500, category: "Subscriptions", transaction_date: "2026-12-02" },
    { id: "goal-contribution", account_id: "cash-php", transaction_type: "expense", amount: 1000, category: "Savings", transaction_date: "2026-12-02" },
    { id: "internal-transfer", account_id: "cash-php", transaction_type: "transfer", amount: 8000, category: null, transaction_date: "2026-12-02" },
    { id: "usd-income", account_id: "bank-usd", transaction_type: "income", amount: 100, category: "Contract", transaction_date: "2026-12-02" },
    { id: "deleted", account_id: "cash-php", transaction_type: "expense", amount: 999, category: "Deleted", transaction_date: "2026-12-02", deletedAt: "2026-12-02T00:00:00.000Z" },
    { id: "outside-period", account_id: "cash-php", transaction_type: "expense", amount: 400, category: "Earlier", transaction_date: "2026-11-30" },
  ], "month", new Date(2026, 11, 2, 12));

  assert.deepEqual(report.summary, [
    { currency: "PHP", income: 40000, expenses: 4000, net: 36000, incomeCount: 2, expenseCount: 3 },
    { currency: "USD", income: 100, expenses: 0, net: 100, incomeCount: 1, expenseCount: 0 },
  ]);
  assert.deepEqual(report.categories, [
    { currency: "PHP", category: "Loan repayment", amount: 2500, transactionCount: 1 },
    { currency: "PHP", category: "Savings", amount: 1000, transactionCount: 1 },
    { currency: "PHP", category: "Subscriptions", amount: 500, transactionCount: 1 },
  ]);
});

test("monthly trend is year-to-date and does not merge different currencies", () => {
  const report = buildFinancialReport(accounts, [
    { id: "jan-php", account_id: "cash-php", transaction_type: "income", amount: 1000, category: null, transaction_date: "2026-01-12" },
    { id: "dec-php", account_id: "cash-php", transaction_type: "expense", amount: 200, category: "Food", transaction_date: "2026-12-02" },
    { id: "dec-usd", account_id: "bank-usd", transaction_type: "expense", amount: 10, category: "Tools", transaction_date: "2026-12-02" },
  ], "month", new Date(2026, 11, 2, 12));

  assert.deepEqual(report.monthlyTrend, [
    { month: "2026-01", currency: "PHP", income: 1000, expenses: 0 },
    { month: "2026-12", currency: "PHP", income: 0, expenses: 200 },
    { month: "2026-12", currency: "USD", income: 0, expenses: 10 },
  ]);
});
