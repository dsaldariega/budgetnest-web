import test from "node:test";
import assert from "node:assert/strict";
import {createEncryptedBackup,decryptBackup,unlockWithPassphrase,unlockWithRecoveryKey,mergeSnapshots,type BackupSnapshot} from "../crypto";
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
test("independent records merge and divergent same-id edits become conflicts",()=>{
 const local=snap({accounts:[{id:"same",name:"Local"},{id:"local",name:"Local"}]});
 const remote=snap({accounts:[{id:"same",name:"Remote"},{id:"remote",name:"Remote"}]});
 const merged=mergeSnapshots(local,remote);
 assert.equal(merged.merged.accounts.length,3);
 assert.equal(merged.conflicts.length,1);
 assert.equal(merged.conflicts[0].id,"same");
});
