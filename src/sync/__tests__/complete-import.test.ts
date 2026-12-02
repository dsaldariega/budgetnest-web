import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import Dexie from "dexie";
import { closeLocalDatabase, getLocalDatabase } from "../../database/local-database";
import { createCompleteWebCanonicalSnapshot } from "../complete-adapters";
import { restoreCompleteWebCanonicalSnapshot } from "../complete-import";

test("canonical restore round-trips representative web data", async () => {
  Object.defineProperty(globalThis, "window", { value: { dispatchEvent() {} }, configurable: true });
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const db = getLocalDatabase();
  const now = "2026-12-02T00:00:00.000Z";
  await db.accounts.put({ id:"a1",name:"Cash",account_type:"cash",currency:"PHP",opening_balance:1000,is_archived:false,createdAt:now,updatedAt:now });
  await db.categories.put({ id:"c1",name:"Food",type:"expense",icon:"restaurant",color:null,is_system:false,createdAt:now,updatedAt:now });
  await db.transactions.put({ id:"t1",account_id:"a1",transaction_type:"expense",amount:25.5,category:"Food",description:"Lunch",transaction_date:"2026-12-01",transfer_group_id:null,transfer_direction:null,createdAt:now,updatedAt:now });
  await db.goals.put({ id:"g1",user_id:"local",account_id:"a1",name:"Emergency",target_amount:5000,current_amount:250,target_date:null,status:"active",createdAt:now,updatedAt:now });
  const snapshot=await createCompleteWebCanonicalSnapshot("test-device",now);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  await restoreCompleteWebCanonicalSnapshot(snapshot);
  const restored=getLocalDatabase();
  assert.equal((await restored.accounts.get("a1"))?.name,"Cash");
  assert.equal((await restored.transactions.get("t1"))?.amount,25.5);
  assert.equal((await restored.goals.get("g1"))?.current_amount,250);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});

test("canonical restore refuses to overwrite an occupied workspace", async () => {
  Object.defineProperty(globalThis, "window", { value: {}, configurable: true });
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const db=getLocalDatabase();
  const now="2026-12-02T00:00:00.000Z";
  await db.accounts.put({ id:"a1",name:"Existing",account_type:"cash",currency:"PHP",opening_balance:0,is_archived:false,createdAt:now,updatedAt:now });
  const snapshot=await createCompleteWebCanonicalSnapshot("test-device",now);
  await assert.rejects(()=>restoreCompleteWebCanonicalSnapshot(snapshot),/empty local workspace/);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});
