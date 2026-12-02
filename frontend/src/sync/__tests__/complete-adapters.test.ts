import test from "node:test";
import assert from "node:assert/strict";
import { webMonthlyRateToBps } from "../complete-adapters";
test("monthly percentage converts exactly to basis points",()=>{assert.equal(webMonthlyRateToBps(5),500);assert.equal(webMonthlyRateToBps(0.25),25);assert.throws(()=>webMonthlyRateToBps(0.001),/basis points/);});
