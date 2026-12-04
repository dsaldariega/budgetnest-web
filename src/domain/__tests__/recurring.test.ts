import { strict as assert } from "node:assert";
import test from "node:test";
import { advanceRecurringDateFromAnchor, buildRecurringGenerationPreview, getDueRecurringDates, hasMatchingManualRecurringTransaction } from "../recurring";

test("monthly recurring dates remain anchored and clamp month ends", () => {
  assert.equal(advanceRecurringDateFromAnchor("2026-01-31", 1, "monthly"), "2026-02-28");
  assert.equal(advanceRecurringDateFromAnchor("2026-01-31", 2, "monthly"), "2026-03-31");
  assert.equal(advanceRecurringDateFromAnchor("2024-01-31", 1, "monthly"), "2024-02-29");
});
test("yearly recurrence preserves leap-day anchor", () => {
  assert.equal(advanceRecurringDateFromAnchor("2024-02-29", 1, "yearly"), "2025-02-28");
  assert.equal(advanceRecurringDateFromAnchor("2024-02-29", 4, "yearly"), "2028-02-29");
});
test("due dates honor interval and inclusive end date", () => {
  assert.deepEqual(getDueRecurringDates({
    startDate: "2026-01-31", nextOccurrenceDate: "2026-01-31",
    throughDate: "2026-04-30", endDate: "2026-03-31",
    frequency: "monthly", intervalCount: 1,
  }), ["2026-01-31", "2026-02-28", "2026-03-31"]);
});
test("weekly intervals and occurrence cap are enforced", () => {
  assert.deepEqual(getDueRecurringDates({
    startDate: "2026-01-04", nextOccurrenceDate: "2026-01-04",
    throughDate: "2026-01-25", frequency: "weekly", intervalCount: 2,
  }), ["2026-01-04", "2026-01-18"]);
  assert.throws(() => getDueRecurringDates({
    startDate: "2026-01-01", nextOccurrenceDate: "2026-01-01",
    throughDate: "2027-01-01", frequency: "weekly", intervalCount: 1, maxOccurrences: 2,
  }), /Too many/);
});


test("daily recurring dates advance by calendar days and honor intervals", () => {
  assert.deepEqual(getDueRecurringDates({
    startDate: "2026-01-01", nextOccurrenceDate: "2026-01-01",
    throughDate: "2026-01-06", frequency: "daily", intervalCount: 2,
  }), ["2026-01-01", "2026-01-03", "2026-01-05"]);
  assert.equal(advanceRecurringDateFromAnchor("2026-01-01", 3, "daily"), "2026-01-04");
});

test("generation preview includes only active schedules with due occurrences", () => {
  const preview = buildRecurringGenerationPreview([
    { id: "daily", name: "Daily", is_active: true, start_date: "2026-01-01", next_occurrence_date: "2026-01-03", frequency: "daily", interval_count: 1, end_date: null },
    { id: "paused", name: "Paused", is_active: false, start_date: "2026-01-01", next_occurrence_date: "2026-01-01", frequency: "daily", interval_count: 1, end_date: null },
    { id: "future", name: "Future", is_active: true, start_date: "2026-02-01", next_occurrence_date: "2026-02-01", frequency: "monthly", interval_count: 1, end_date: null },
  ], "2026-01-05");

  assert.deepEqual(preview, [{
    rule: { id: "daily", name: "Daily", is_active: true, start_date: "2026-01-01", next_occurrence_date: "2026-01-03", frequency: "daily", interval_count: 1, end_date: null },
    dates: ["2026-01-03", "2026-01-04", "2026-01-05"],
  }]);
});

test("generation preview returns empty for a blank date or no due schedules", () => {
  const rules = [{ id: "future", name: "Future", is_active: true, start_date: "2026-02-01", next_occurrence_date: "2026-02-01", frequency: "monthly" as const, interval_count: 1, end_date: null }];
  assert.deepEqual(buildRecurringGenerationPreview(rules, ""), []);
  assert.deepEqual(buildRecurringGenerationPreview(rules, "2026-01-31"), []);
});

test("generation preview surfaces invalid schedule dates", () => {
  assert.throws(() => buildRecurringGenerationPreview([{
    id: "invalid", name: "Invalid", is_active: true, start_date: "2026-02-30", next_occurrence_date: "2026-02-30", frequency: "monthly", interval_count: 1, end_date: null,
  }], "2026-03-31"), /valid date/i);
});


test("manual income and expense transactions match only exact recurring occurrences", () => {
  for (const type of ["income", "expense"] as const) {
    const rule = { type, amount: 25000, account_id: "account-1", category_id: type === "income" ? "Salary" : "Bills & utilities" };
    const manual = {
      id: "manual-1", account_id: "account-1", transaction_type: type,
      amount: 25000, category: rule.category_id, transaction_date: "2026-12-03",
    };
    assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-03", [manual]), true);
    assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-04", [manual]), false);
    assert.equal(hasMatchingManualRecurringTransaction({ ...rule, amount: 25001 }, "2026-12-03", [manual]), false);
    assert.equal(hasMatchingManualRecurringTransaction({ ...rule, account_id: "account-2" }, "2026-12-03", [manual]), false);
    assert.equal(hasMatchingManualRecurringTransaction({ ...rule, category_id: "Other" }, "2026-12-03", [manual]), false);
    assert.equal(hasMatchingManualRecurringTransaction({ ...rule, type: type === "income" ? "expense" : "income" }, "2026-12-03", [manual]), false);
  }
});

test("recurring matching ignores deleted, generated, linked, and transfer transactions", () => {
  const rule = { type: "income" as const, amount: 25000, account_id: "account-1", category_id: "Salary" };
  const base = { id: "manual-1", account_id: "account-1", transaction_type: "income" as const, amount: 25000, category: "Salary", transaction_date: "2026-12-03" };
  assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-03", [{ ...base, deletedAt: "2026-12-04" }]), false);
  assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-03", [{ ...base, recurring_rule_id: "rule-1" }]), false);
  assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-03", [{ ...base, id: "subscription-payment-1" }]), false);
  assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-03", [{ ...base, transaction_type: "transfer" }]), false);
  assert.equal(hasMatchingManualRecurringTransaction(rule, "2026-12-03", [{ ...base, transfer_group_id: "transfer-1" }]), false);
});
