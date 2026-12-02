import { strict as assert } from "node:assert";
import test from "node:test";
import { advanceRecurringDateFromAnchor, getDueRecurringDates } from "../recurring";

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
