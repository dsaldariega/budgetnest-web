import { strict as assert } from "node:assert";
import test from "node:test";
import { addSubscriptionBillingPeriod } from "../subscription";

test("subscription billing dates preserve month ends",()=>{
 assert.equal(addSubscriptionBillingPeriod("2026-01-31","monthly"),"2026-02-28");
 assert.equal(addSubscriptionBillingPeriod("2026-01-31","quarterly"),"2026-04-30");
 assert.equal(addSubscriptionBillingPeriod("2026-01-31","yearly"),"2027-01-31");
 assert.equal(addSubscriptionBillingPeriod("2026-01-01","weekly"),"2026-01-08");
});
