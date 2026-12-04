import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Dexie from "dexie";
import { closeLocalDatabase, getLocalDatabase } from "../../database/local-database";
import { createCompleteWebCanonicalSnapshot } from "../complete-adapters";
import { restoreCompleteWebCanonicalSnapshot } from "../complete-import";
import { validateCanonicalSnapshot, type CanonicalSnapshot } from "../contract";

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
  const fresh = getLocalDatabase();
  await fresh.settings.bulkPut([
    { id:"syncDeviceId",key:"syncDeviceId",value:"new-device",createdAt:now,updatedAt:now },
    { id:"syncBaseline",key:"syncBaseline",value:{ stale:true },createdAt:now,updatedAt:now },
  ]);
  await fresh.syncChanges.put({ id:"change-1",changeId:"change-1",entityType:"transaction",entityId:"old",operation:"create",deviceId:"old-device",version:1,updatedAt:now,createdAt:now });
  await fresh.syncConflicts.put({ id:"conflict-1",conflictId:"transaction:old",entityType:"transaction",entityId:"old",localChangeId:"change-1",remoteChangeId:"remote-change-1",status:"pending",createdAt:now,updatedAt:now });
  await restoreCompleteWebCanonicalSnapshot(snapshot);
  const restored=getLocalDatabase();
  assert.equal((await restored.accounts.get("a1"))?.name,"Cash");
  assert.equal((await restored.transactions.get("t1"))?.amount,25.5);
  assert.equal((await restored.goals.get("g1"))?.current_amount,250);
  assert.equal((await restored.settings.get("syncDeviceId"))?.value,"new-device");
  assert.equal(await restored.settings.get("syncBaseline"),undefined);
  assert.equal(await restored.syncChanges.count(),0);
  assert.equal(await restored.syncConflicts.count(),0);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});

test("complete backup preserves recurring rules with a missing category using a recovery placeholder", async () => {
  Object.defineProperty(globalThis, "window", { value: { dispatchEvent() {} }, configurable: true });
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const db = getLocalDatabase();
  const now = "2026-12-02T00:00:00.000Z";
  await db.accounts.put({ id:"cash",name:"Cash",account_type:"cash",currency:"PHP",opening_balance:0,is_archived:false,createdAt:now,updatedAt:now });
  await db.recurring_rules.put({
    id:"7a10de13-f52b-4bdc-a523-f10fed72681f",name:"Monthly salary",type:"income",amount:1000,
    account_id:"cash",category_id:"missing-category-id",frequency:"monthly",interval_count:1,
    start_date:"2026-12-01",next_occurrence_date:"2027-01-01",end_date:null,is_active:true,
    notes:null,createdAt:now,updatedAt:now,
  });

  const snapshot = await createCompleteWebCanonicalSnapshot("test-device",now);
  const recovered = snapshot.collections.categories?.find(category => category.id === "missing-category-id");
  assert.equal(recovered?.type,"income");
  assert.match(String(recovered?.name),/^Recovered category/);

  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  await restoreCompleteWebCanonicalSnapshot(snapshot);
  const restored = getLocalDatabase();
  assert.equal((await restored.recurring_rules.get("7a10de13-f52b-4bdc-a523-f10fed72681f"))?.category_id,"missing-category-id");
  assert.equal((await restored.categories.get("missing-category-id"))?.name,recovered?.name);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});

test("canonical JSON restore replaces an occupied workspace and keeps the local device identity", async () => {
  Object.defineProperty(globalThis, "window", { value: { dispatchEvent() {} }, configurable: true });
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const db=getLocalDatabase();
  const now="2026-12-02T00:00:00.000Z";
  await db.accounts.put({ id:"imported-account",name:"Imported Cash",account_type:"cash",currency:"PHP",opening_balance:500,is_archived:false,createdAt:now,updatedAt:now });
  const snapshot=await createCompleteWebCanonicalSnapshot("backup-device",now);

  await db.accounts.put({ id:"existing-account",name:"Existing Workspace",account_type:"cash",currency:"PHP",opening_balance:1000,is_archived:false,createdAt:now,updatedAt:now });
  await db.transactions.put({ id:"existing-transaction",account_id:"existing-account",transaction_type:"expense",amount:25,category:"Food",description:"Old record",transaction_date:"2026-12-01",transfer_group_id:null,transfer_direction:null,createdAt:now,updatedAt:now });
  await db.settings.put({ id:"syncDeviceId",key:"syncDeviceId",value:"this-browser-device",createdAt:now,updatedAt:now });

  await restoreCompleteWebCanonicalSnapshot(snapshot);
  const restored=getLocalDatabase();
  assert.equal((await restored.accounts.get("imported-account"))?.name,"Imported Cash");
  assert.equal(await restored.accounts.get("existing-account"),undefined);
  assert.equal(await restored.transactions.get("existing-transaction"),undefined);
  assert.equal(await restored.accounts.count(),1);
  assert.equal((await restored.settings.get("syncDeviceId"))?.value,"this-browser-device");
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});

test("canonical restore round-trips every supported business collection and transfer pair", async () => {
  Object.defineProperty(globalThis, "window", { value: { dispatchEvent() {} }, configurable: true });
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  const db = getLocalDatabase();
  const now = "2026-12-02T00:00:00.000Z";
  await db.accounts.bulkPut([
    { id:"cash",name:"Cash",account_type:"cash",currency:"PHP",opening_balance:1000,is_archived:false,createdAt:now,updatedAt:now },
    { id:"bank",name:"Bank",account_type:"bank",currency:"PHP",opening_balance:500,is_archived:false,createdAt:now,updatedAt:now },
  ]);
  await db.categories.bulkPut([
    { id:"food",name:"Food",type:"expense",icon:"restaurant",color:null,is_system:false,createdAt:now,updatedAt:now },
    { id:"salary",name:"Salary",type:"income",icon:"payments",color:null,is_system:false,createdAt:now,updatedAt:now },
  ]);
  await db.recurring_rules.put({
    id:"recurring-1",name:"Monthly groceries",type:"expense",amount:50,account_id:"cash",category_id:"food",
    frequency:"monthly",interval_count:1,start_date:"2026-12-01",next_occurrence_date:"2027-01-01",
    end_date:null,is_active:true,notes:null,createdAt:now,updatedAt:now,
  });
  await db.transactions.bulkPut([
    { id:"expense-1",account_id:"cash",transaction_type:"expense",amount:25.5,category:"Food",description:"Lunch",transaction_date:"2026-12-01",transfer_group_id:null,transfer_direction:null,createdAt:now,updatedAt:now },
    { id:"transfer-out",account_id:"cash",transaction_type:"transfer",amount:100,category:null,description:"Move to bank",transaction_date:"2026-12-01",transfer_group_id:"transfer-1",transfer_direction:"out",createdAt:now,updatedAt:now },
    { id:"transfer-in",account_id:"bank",transaction_type:"transfer",amount:100,category:null,description:"Move to bank",transaction_date:"2026-12-01",transfer_group_id:"transfer-1",transfer_direction:"in",createdAt:now,updatedAt:now },
  ]);
  await db.budgets.put({ id:"budget-1",user_id:"local",account_id:"cash",name:"Food budget",category:"Food",amount:500,period:"monthly",start_date:"2026-12-01",end_date:null,createdAt:now,updatedAt:now });
  await db.goals.put({ id:"goal-1",user_id:"local",account_id:"cash",name:"Emergency fund",target_amount:5000,current_amount:250,target_date:null,status:"active",createdAt:now,updatedAt:now });
  await db.goal_contributions.put({ id:"contribution-1",goal_id:"goal-1",amount:50,contributed_at:"2026-12-01",note:"Monthly saving",createdAt:now,updatedAt:now });
  await db.loans.put({ id:"loan-1",user_id:"local",account_id:"cash",category:"personal_cash",name:"Personal loan",principal_amount:1000,monthly_interest_rate:1,interest_type:"reducing_balance",term_months:12,start_date:"2026-01-01",due_date:"2027-01-01",notes:null,status:"active",createdAt:now,updatedAt:now });
  await db.loanPayments.put({ id:"loan-payment-1",user_id:"local",loan_id:"loan-1",amount:100,principal_paid:90,interest_paid:10,payment_date:"2026-12-01",notes:null,allocation_method:"manual",createdAt:now,updatedAt:now });
  await db.subscriptions.put({ id:"subscription-1",user_id:"local",account_id:"cash",name:"Cloud storage",amount:20,billing_frequency:"monthly",next_billing_date:"2027-01-01",category:"Food",notes:null,is_active:true,createdAt:now,updatedAt:now });
  await db.subscriptionPayments.put({ id:"subscription-payment-1",user_id:"local",subscription_id:"subscription-1",amount:20,billing_date:"2026-12-01",paid_date:"2026-12-02",notes:null,createdAt:now,updatedAt:now });
  await db.activity.put({ id:"activity-1",action:"transaction.created",entity_type:"transaction",entity_id:"expense-1",details:{source:"test"},created_at:now,createdAt:now,updatedAt:now });
  await db.settings.put({ id:"defaultCurrency",key:"defaultCurrency",value:"PHP",createdAt:now,updatedAt:now });

  const snapshot = await createCompleteWebCanonicalSnapshot("roundtrip-device",now);
  assert.equal(Object.keys(snapshot.collections).length,13);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  await restoreCompleteWebCanonicalSnapshot(snapshot);

  const restored = getLocalDatabase();
  assert.equal((await restored.accounts.count()),2);
  assert.equal((await restored.categories.count()),2);
  assert.equal((await restored.recurring_rules.get("recurring-1"))?.category_id,"food");
  assert.equal((await restored.transactions.get("expense-1"))?.amount,25.5);
  assert.equal((await restored.transactions.get("transfer-out"))?.transfer_direction,"out");
  assert.equal((await restored.transactions.get("transfer-in"))?.transfer_direction,"in");
  assert.equal((await restored.budgets.get("budget-1"))?.category,"Food");
  assert.equal((await restored.goals.get("goal-1"))?.current_amount,250);
  assert.equal((await restored.goal_contributions.get("contribution-1"))?.amount,50);
  assert.equal((await restored.loans.get("loan-1"))?.monthly_interest_rate,1);
  assert.equal((await restored.loanPayments.get("loan-payment-1"))?.allocation_method,"manual");
  assert.equal((await restored.subscriptions.get("subscription-1"))?.category,"Food");
  assert.equal((await restored.subscriptionPayments.get("subscription-payment-1"))?.paid_date,"2026-12-02");
  assert.equal((await restored.activity.get("activity-1"))?.action,"transaction.created");
  assert.equal((await restored.settings.get("defaultCurrency"))?.value,"PHP");
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});


test("downloadable sample backup validates and restores a populated workspace", async () => {
  Object.defineProperty(globalThis, "window", { value: { dispatchEvent() {} }, configurable: true });
  const sample = JSON.parse(readFileSync("public/templates/budgetnest-sample-data.json", "utf8")) as CanonicalSnapshot;
  assert.doesNotThrow(() => validateCanonicalSnapshot(sample));
  assert.equal(sample.collections.transactions?.length, 30);
  assert.equal(sample.collections.accounts?.length, 3);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
  await restoreCompleteWebCanonicalSnapshot(sample);
  const db = getLocalDatabase();
  assert.equal(await db.accounts.count(), 3);
  assert.equal(await db.transactions.count(), 30);
  assert.equal(await db.categories.count(), 8);
  assert.equal(await db.budgets.count(), 3);
  assert.equal(await db.goals.count(), 3);
  assert.equal(await db.recurring_rules.count(), 3);
  assert.equal(await db.subscriptions.count(), 2);
  assert.equal(await db.loans.count(), 1);
  await closeLocalDatabase();
  await Dexie.delete("BudgetNest");
});
