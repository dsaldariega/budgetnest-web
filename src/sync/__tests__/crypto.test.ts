import test from "node:test";
import assert from "node:assert/strict";
import {createEncryptedBackup,decryptBackup,unlockWithPassphrase,unlockWithRecoveryKey,mergeSnapshots,validateSnapshot,type BackupSnapshot} from "../crypto";
const snap=(collections:BackupSnapshot["collections"]):BackupSnapshot=>({format:"budgetnest.snapshot",version:1,exportedAt:"2026-12-01T00:00:00.000Z",deviceId:"test-device",collections});
const account=(id:string,name="Cash",extra:Record<string,unknown>={})=>({
 id,name,account_type:"cash",currency:"PHP",opening_balance:0,is_archived:false,
 createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z",...extra,
});
test("backup can be decrypted with passphrase and recovery key",async()=>{
 const original=snap({accounts:[account("account-1")]});
 const result=await createEncryptedBackup(original,"a-strong-passphrase-2026");
 assert.deepEqual(await decryptBackup(result.envelope,await unlockWithPassphrase(result.envelope,"a-strong-passphrase-2026")),original);
 assert.deepEqual(await decryptBackup(result.envelope,await unlockWithRecoveryKey(result.envelope,result.recoveryKey)),original);
});
test("wrong passphrase and tampered ciphertext are rejected",async()=>{
 const result=await createEncryptedBackup(snap({accounts:[account("account-1")]}),"a-strong-passphrase-2026");
 await assert.rejects(()=>unlockWithPassphrase(result.envelope,"incorrect-passphrase"));
 const key=await unlockWithPassphrase(result.envelope,"a-strong-passphrase-2026");
 const tampered={...result.envelope,payload:{...result.envelope.payload,ciphertext:result.envelope.payload.ciphertext.slice(0,-4)+"AAAA"}};
 await assert.rejects(()=>decryptBackup(tampered,key));
});
test("snapshot validation accepts every current local business collection",()=>{
 const collections={accounts:[],categories:[],recurring_rules:[],transactions:[],budgets:[],goals:[],goal_contributions:[],loans:[],loanPayments:[],subscriptions:[],subscriptionPayments:[],activity:[],settings:[],guestState:[]};
 assert.doesNotThrow(()=>validateSnapshot(snap(collections)));
});
test("snapshot validation rejects unknown collections and malformed records",()=>{
 assert.throws(()=>validateSnapshot(snap({unexpected:[{id:"x"}]} as never)),/Unsupported backup collection/);
 assert.throws(()=>validateSnapshot(snap({accounts:[{id:"missing-fields",createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z"}]})),/Invalid name/);
});
test("baseline merge accepts a one-sided edit without conflict",()=>{const b=snap({accounts:[account("same","Original")]}),l=snap({accounts:[account("same","Local")]}),r=snap({accounts:[{id:"same",name:"Original"}]});const x=mergeSnapshots(l,r,b);assert.deepEqual(x.merged.accounts,l.collections.accounts);assert.equal(x.conflicts.length,0);});
test("baseline merge reports concurrent edits",()=>{const b=snap({accounts:[{id:"same",name:"Original"}]}),l=snap({accounts:[{id:"same",name:"Local"}]}),r=snap({accounts:[account("same","Remote")]});assert.equal(mergeSnapshots(l,r,b).conflicts.length,1);});
test("independent records merge and divergent same-id edits become conflicts",()=>{
 const local=snap({accounts:[{id:"same",name:"Local"},{id:"local",name:"Local"}]});
 const remote=snap({accounts:[{id:"same",name:"Remote"},{id:"remote",name:"Remote"}]});
 const merged=mergeSnapshots(local,remote);
 assert.equal(merged.merged.accounts.length,3);
 assert.equal(merged.conflicts.length,1);
 assert.equal(merged.conflicts[0].id,"same");
});
test("delete tombstones propagate when only one side changed from baseline",()=>{
 const baseline=snap({accounts:[account("same","Cash")]});
 const local=snap({accounts:[account("same","Cash",{deletedAt:"2026-12-02T00:00:00.000Z"})]});
 const remote=snap({accounts:[{id:"same",name:"Cash"}]});
 const merged=mergeSnapshots(local,remote,baseline);
 assert.equal(merged.conflicts.length,0);
 assert.equal(merged.merged.accounts[0].deletedAt,"2026-12-02T00:00:00.000Z");
});
test("identical tombstones do not create a conflict",()=>{
 const baseline=snap({accounts:[{id:"same",name:"Cash"}]});
 const tombstone=account("same","Cash",{deletedAt:"2026-12-02T00:00:00.000Z"});
 const result=mergeSnapshots(snap({accounts:[tombstone]}),snap({accounts:[tombstone]}),baseline);
 assert.equal(result.conflicts.length,0);
});

test("snapshot validation rejects orphaned goal contributions", () => {
 const invalid=snap({accounts:[account("account-1")],goals:[],goal_contributions:[{
  id:"contribution-1",goal_id:"missing-goal",amount:100,contributed_at:"2026-12-01",
  note:null,createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z",
 }]});
 assert.throws(()=>validateSnapshot(invalid),/references missing goals/);
});
test("snapshot validation rejects unpaired account transfers", () => {
 const invalid=snap({accounts:[account("account-1")],transactions:[{
  id:"transfer-out",account_id:"account-1",transaction_type:"transfer",amount:100,
  transaction_date:"2026-12-01",transfer_group_id:"group-1",transfer_direction:"out",
  createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z",
 }]});
 assert.throws(()=>validateSnapshot(invalid),/one outgoing and one incoming/);
});
