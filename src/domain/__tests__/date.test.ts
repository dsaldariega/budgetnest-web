import { strict as assert } from "node:assert"; import test from "node:test"; import { addBillingPeriod,daysBetween } from "../date";
test("billing periods are deterministic",()=>{assert.equal(addBillingPeriod("2026-01-15","weekly"),"2026-01-22");assert.equal(addBillingPeriod("2026-01-15","monthly"),"2026-02-15");assert.equal(addBillingPeriod("2026-01-15","quarterly"),"2026-04-15");assert.equal(addBillingPeriod("2026-01-15","yearly"),"2027-01-15");});
test("date differences are calendar days",()=>assert.equal(daysBetween("2026-01-01","2026-01-31"),30));
