import { getLocalDatabase } from "@/database/local-database";
import { validateSnapshot, type BackupSnapshot } from "./crypto";
const NAMES=["accounts","categories","recurring_rules","transactions","budgets","goals","goal_contributions","loans","loanPayments","subscriptions","subscriptionPayments","activity","settings","guestState"] as const;
export type SyncConflictPayload={collection:string;id:string;local:Record<string,unknown>;remote:Record<string,unknown>};
export async function createLocalSnapshot():Promise<BackupSnapshot>{
 const db=getLocalDatabase(),setting=await db.settings.get("syncDeviceId"),deviceId=typeof setting?.value==="string"?setting.value:crypto.randomUUID();
 if(!setting){const now=new Date().toISOString();await db.settings.put({id:"syncDeviceId",key:"syncDeviceId",value:deviceId,createdAt:now,updatedAt:now});}
 const collections:BackupSnapshot["collections"]={};
 for(const name of NAMES){const rows=await db.table(name).toArray() as Array<Record<string,unknown>>;collections[name]=name==="settings"?rows.filter(row=>row.id!=="syncDeviceId"&&row.id!=="syncBaseline"):rows;}
 const snapshot:BackupSnapshot={format:"budgetnest.snapshot",version:1,exportedAt:new Date().toISOString(),deviceId,collections};
 validateSnapshot(snapshot);
 return snapshot;
}
export async function getSyncBaseline():Promise<BackupSnapshot|undefined>{const row=await getLocalDatabase().settings.get("syncBaseline");return row?.value as BackupSnapshot|undefined;}
export async function saveSyncBaseline(collections:BackupSnapshot["collections"]){const db=getLocalDatabase(),now=new Date().toISOString(),value:BackupSnapshot={format:"budgetnest.snapshot",version:1,exportedAt:now,deviceId:"baseline",collections};await db.settings.put({id:"syncBaseline",key:"syncBaseline",value,createdAt:now,updatedAt:now});}
export async function applyMergedSnapshot(collections:BackupSnapshot["collections"]){
 const db=getLocalDatabase();
 await db.transaction("rw",NAMES.map(name=>db.table(name)),async()=>{
  for(const name of NAMES){const rows=collections[name]??[];const normalized=name==="loans"?rows.map(row=>({...row,category:typeof row.category==="string"?row.category:"personal_cash"})):rows;if(normalized.length)await db.table(name).bulkPut(normalized);}
 });
}
export async function saveSyncConflicts(items:Array<{collection:string;id:string;local:Record<string,unknown>;remote:Record<string,unknown>}>){
 const db=getLocalDatabase(),now=new Date().toISOString();
 await db.transaction("rw",db.syncConflicts,async()=>{
  for(const item of items){const conflictId=`${item.collection}:${item.id}`,old=await db.syncConflicts.where("conflictId").equals(conflictId).first();
   if(old?.status==="pending")continue;
   await db.syncConflicts.put({id:crypto.randomUUID(),conflictId,entityType:item.collection,entityId:item.id,localChangeId:"local-snapshot",remoteChangeId:"drive-snapshot",localPayload:item.local,remotePayload:item.remote,status:"pending",createdAt:now,updatedAt:now});
  }
 });
}
export async function listPendingSyncConflicts(){return getLocalDatabase().syncConflicts.where("status").equals("pending").toArray();}
export async function resolveSyncConflict(conflictId:string,resolution:"keep-local"|"keep-remote"){const db=getLocalDatabase(),c=await db.syncConflicts.where("conflictId").equals(conflictId).first();if(!c||c.status!=="pending"||!c.localPayload||!c.remotePayload)throw new Error("That sync conflict is no longer available.");const table=db.table(c.entityType),record=resolution==="keep-local"?c.localPayload:c.remotePayload;await db.transaction("rw",table,db.syncConflicts,async()=>{await table.put(record);await db.syncConflicts.update(c.id,{status:"resolved",resolution,updatedAt:new Date().toISOString()});});}
export async function countPendingSyncConflicts(){return getLocalDatabase().syncConflicts.where("status").equals("pending").count();}
