import test from "node:test";
import assert from "node:assert/strict";
import {createEncryptedBackup,decryptBackup,unlockWithPassphrase,unlockWithRecoveryKey,mergeSnapshots,validateSnapshot,type BackupSnapshot} from "../crypto";
const snap=(collections:BackupSnapshot["collections"]):BackupSnapshot=>({format:"budgetnest.snapshot",version:1,exportedAt:"2026-12-01T00:00:00.000Z",deviceId:"test-device",collections});
test("backup can be decrypted with passphrase and recovery key",async()=>{
 const original=snap({accounts:[{id:"account-1",name:"Cash"}]});
 const result=await createEncryptedBackup(original,"a-strong-passphrase-2026");
 assert.deepEqual(await decryptBackup(result.envelope,await unlockWithPassphrase(result.envelope,"a-strong-passphrase-2026")),original);
 assert.deepEqual(await decryptBackup(result.envelope,await unlockWithRecoveryKey(result.envelope,result.recoveryKey)),original);
});
test("wrong passphrase and tampered ciphertext are rejected",async()=>{
 const result=await createEncryptedBackup(snap({accounts:[{id:"account-1"}]}),"a-strong-passphrase-2026");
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
 assert.throws(()=>validateSnapshot(snap({accounts:[{name:"missing id"}]})),/Invalid record/);
});
test("baseline merge accepts a one-sided edit without conflict",()=>{const b=snap({accounts:[{id:"same",name:"Original"}]}),l=snap({accounts:[{id:"same",name:"Local"}]}),r=snap({accounts:[{id:"same",name:"Original"}]});const x=mergeSnapshots(l,r,b);assert.deepEqual(x.merged.accounts,l.collections.accounts);assert.equal(x.conflicts.length,0);});
test("baseline merge reports concurrent edits",()=>{const b=snap({accounts:[{id:"same",name:"Original"}]}),l=snap({accounts:[{id:"same",name:"Local"}]}),r=snap({accounts:[{id:"same",name:"Remote"}]});assert.equal(mergeSnapshots(l,r,b).conflicts.length,1);});
test("independent records merge and divergent same-id edits become conflicts",()=>{
 const local=snap({accounts:[{id:"same",name:"Local"},{id:"local",name:"Local"}]});
 const remote=snap({accounts:[{id:"same",name:"Remote"},{id:"remote",name:"Remote"}]});
 const merged=mergeSnapshots(local,remote);
 assert.equal(merged.merged.accounts.length,3);
 assert.equal(merged.conflicts.length,1);
 assert.equal(merged.conflicts[0].id,"same");
});
test("delete tombstones propagate when only one side changed from baseline",()=>{
 const baseline=snap({accounts:[{id:"same",name:"Cash"}]});
 const local=snap({accounts:[{id:"same",name:"Cash",deletedAt:"2026-12-02T00:00:00.000Z"}]});
 const remote=snap({accounts:[{id:"same",name:"Cash"}]});
 const merged=mergeSnapshots(local,remote,baseline);
 assert.equal(merged.conflicts.length,0);
 assert.equal(merged.merged.accounts[0].deletedAt,"2026-12-02T00:00:00.000Z");
});
test("identical tombstones do not create a conflict",()=>{
 const baseline=snap({accounts:[{id:"same",name:"Cash"}]});
 const tombstone={id:"same",name:"Cash",deletedAt:"2026-12-02T00:00:00.000Z"};
 const result=mergeSnapshots(snap({accounts:[tombstone]}),snap({accounts:[tombstone]}),baseline);
 assert.equal(result.conflicts.length,0);
});
