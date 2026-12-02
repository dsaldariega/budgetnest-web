import assert from "node:assert/strict";
import test from "node:test";
import { calculateGoalSavedAmount } from "../goal";

test("goal saved amount includes separately recorded contributions", () => {
  assert.equal(calculateGoalSavedAmount(1500, [{ amount: 250 }, { amount: 750 }]), 2500);
});

test("goal saved amount supports goals without contributions", () => {
  assert.equal(calculateGoalSavedAmount(1500, []), 1500);
});
