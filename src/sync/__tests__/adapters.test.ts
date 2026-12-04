import test from "node:test";
import assert from "node:assert/strict";
import { resolveWebTransactionCategory, webTransactionToCanonical, assertCanonicalTransferPairs, recoverMissingBudgetCategories } from "../adapters";
const stamp="2026-12-02T00:00:00.000Z";
const account={id:"a",name:"Cash",account_type:"cash" as const,currency:"PHP",opening_balance:0,is_archived:false,createdAt:stamp,updatedAt:stamp};
const category={id:"food",name:"Food",type:"expense" as const,icon:null,color:null,is_system:false,createdAt:stamp,updatedAt:stamp};
const txn={id:"t1",account_id:"a",transaction_type:"expense" as const,amount:12.34,category:"food",description:"Lunch",transaction_date:stamp,transfer_group_id:null,transfer_direction:null,createdAt:stamp,updatedAt:stamp};
test("web transaction category names resolve to stable category IDs",()=>{assert.equal(resolveWebTransactionCategory(txn,[category]),"food");assert.equal(resolveWebTransactionCategory({...txn,category:"Missing"},[category]),null);assert.throws(()=>resolveWebTransactionCategory(txn,[category,{...category,id:"food2"}]),/ambiguous/);});
test("web transaction maps amounts and dates to canonical minor units",()=>{const row=webTransactionToCanonical(txn,[account],[category]);assert.equal(row.amountMinor,1234);assert.equal(row.categoryId,"food");assert.equal(row.occurredAt,stamp);});
test("transfer pairs must contain one matching in and out entry",()=>{const common={createdAt:stamp,updatedAt:stamp,type:"transfer",transferGroupId:"g1",amountMinor:500,currencyCode:"PHP",deletedAt:undefined};const pair=[{...common,id:"out",accountId:"a",transferDirection:"out"},{...common,id:"in",accountId:"b",transferDirection:"in"}];assert.doesNotThrow(()=>assertCanonicalTransferPairs(pair));assert.throws(()=>assertCanonicalTransferPairs(pair.slice(0,1)),/incomplete/);});

test("missing legacy budget categories are recovered in the export snapshot without changing live categories",()=>{
 const budget={id:"budget-1",user_id:"local",account_id:"a",name:"Dining",category:"Food & dining",amount:500,period:"monthly" as const,start_date:"2026-12-01",end_date:null,createdAt:stamp,updatedAt:stamp};
 const recovered=recoverMissingBudgetCategories([budget],[]);
 assert.equal(recovered.length,1);
 assert.equal(recovered[0].name,"Food & dining");
 assert.equal(recovered[0].type,"expense");
 assert.equal(recoverMissingBudgetCategories([budget],[{...category,name:"Food & dining"}]).length,0);
});
