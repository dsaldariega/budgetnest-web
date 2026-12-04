export const BACKUP_FORMAT = "budgetnest.encrypted-backup";
export const BACKUP_VERSION = 1;
export const PBKDF2_ITERATIONS = 600_000;
export type WrappedKey = { iv: string; ciphertext: string };
export type EncryptedBackupEnvelope = {
  format: typeof BACKUP_FORMAT; version: typeof BACKUP_VERSION; schemaVersion: number; keyId: string; createdAt: string;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  passphraseWrappedKey: WrappedKey; recoveryWrappedKey: WrappedKey;
  payload: { algorithm: "AES-256-GCM"; iv: string; ciphertext: string };
};
export type BackupSnapshot = { format: "budgetnest.snapshot"; version: 1; exportedAt: string; deviceId: string; collections: Record<string, Array<Record<string, unknown>>> };
const enc = new TextEncoder(), dec = new TextDecoder();
/** Copy bytes into a definite ArrayBuffer accepted by the Web Crypto DOM types. */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}
function toB64(bytes: Uint8Array) { let s=""; for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000)); return btoa(s); }
function fromB64(s: string) { return Uint8Array.from(atob(s), c=>c.charCodeAt(0)); }
function random(n:number) { return crypto.getRandomValues(new Uint8Array(n)); }
function aad(id:string, schema:number) { return enc.encode(`${BACKUP_FORMAT}:v${BACKUP_VERSION}:${id}:schema-${schema}`); }
async function importAes(raw:Uint8Array) { return crypto.subtle.importKey("raw",toArrayBuffer(raw),{name:"AES-GCM"},false,["encrypt","decrypt"]); }
async function encrypt(key:CryptoKey, plain:Uint8Array, additionalData:Uint8Array):Promise<WrappedKey> {
 const iv=random(12), ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv:toArrayBuffer(iv),additionalData:toArrayBuffer(additionalData),tagLength:128},key,toArrayBuffer(plain));
 return {iv:toB64(iv),ciphertext:toB64(new Uint8Array(ciphertext))};
}
async function decrypt(key:CryptoKey, value:WrappedKey, additionalData:Uint8Array) {
 return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:toArrayBuffer(fromB64(value.iv)),additionalData:toArrayBuffer(additionalData),tagLength:128},key,toArrayBuffer(fromB64(value.ciphertext))));
}
async function derive(passphrase:string,salt:Uint8Array) {
 if(passphrase.length<12) throw new Error("Use a recovery passphrase with at least 12 characters.");
 const material=await crypto.subtle.importKey("raw",toArrayBuffer(enc.encode(passphrase)),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt:toArrayBuffer(salt),iterations:PBKDF2_ITERATIONS,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export async function createEncryptedBackup(snapshot:BackupSnapshot,passphrase:string) {
 validateSnapshot(snapshot);
 const raw=random(32), dek=await importAes(raw), salt=random(16), keyId=crypto.randomUUID(), recovery=random(32);
 const passKey=await derive(passphrase,salt), recoveryKey=await importAes(recovery);
 const [passphraseWrappedKey,recoveryWrappedKey,payload]=await Promise.all([
  encrypt(passKey,raw,enc.encode(`${keyId}:passphrase:v1`)),
  encrypt(recoveryKey,raw,enc.encode(`${keyId}:recovery:v1`)),
  encrypt(dek,enc.encode(JSON.stringify(snapshot)),aad(keyId,BACKUP_VERSION)),
 ]);
 return {
  envelope:{format:BACKUP_FORMAT,version:BACKUP_VERSION,schemaVersion:BACKUP_VERSION,keyId,createdAt:new Date().toISOString(),
   kdf:{name:"PBKDF2" as const,hash:"SHA-256" as const,iterations:PBKDF2_ITERATIONS,salt:toB64(salt)},
   passphraseWrappedKey,recoveryWrappedKey,payload:{algorithm:"AES-256-GCM" as const,...payload}} satisfies EncryptedBackupEnvelope,
  recoveryKey:Array.from(recovery,b=>b.toString(16).padStart(2,"0")).join("")
 };
}
export function assertEnvelope(v:unknown):asserts v is EncryptedBackupEnvelope {
 const e=v as EncryptedBackupEnvelope;
 if(!e||e.format!==BACKUP_FORMAT||e.version!==BACKUP_VERSION||e.schemaVersion!==BACKUP_VERSION||!e.keyId||
  e.kdf?.name!=="PBKDF2"||e.kdf.hash!=="SHA-256"||e.kdf.iterations!==PBKDF2_ITERATIONS||!e.kdf.salt||
  !e.passphraseWrappedKey?.iv||!e.passphraseWrappedKey.ciphertext||!e.recoveryWrappedKey?.iv||!e.recoveryWrappedKey.ciphertext||
  e.payload?.algorithm!=="AES-256-GCM"||!e.payload.iv||!e.payload.ciphertext) throw new Error("This is not a supported BudgetNest encrypted backup.");
}
export async function unlockWithPassphrase(e:EncryptedBackupEnvelope,passphrase:string) {
 assertEnvelope(e); const key=await derive(passphrase,fromB64(e.kdf.salt));
 return importAes(await decrypt(key,e.passphraseWrappedKey,enc.encode(`${e.keyId}:passphrase:v1`)));
}
export async function unlockWithRecoveryKey(e:EncryptedBackupEnvelope,value:string) {
 assertEnvelope(e); const normalized=value.replace(/[\s-]/g,"").toLowerCase();
 if(!/^[a-f0-9]{64}$/.test(normalized)) throw new Error("The recovery key must contain 64 hexadecimal characters.");
 const raw=Uint8Array.from(normalized.match(/.{2}/g)!,x=>parseInt(x,16)), key=await importAes(raw);
 return importAes(await decrypt(key,e.recoveryWrappedKey,enc.encode(`${e.keyId}:recovery:v1`)));
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validTimestamp(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));

}
function requireString(row: Record<string, unknown>, field: string, collection: string): string {
  const value = row[field];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Invalid ${field} in ${collection} record ${String(row.id)}.`);
  return value;
}
function requireNumber(row: Record<string, unknown>, field: string, collection: string, minimum = 0): number {
  const value = row[field];
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) throw new Error(`Invalid ${field} in ${collection} record ${String(row.id)}.`);
  return value;
}
function requireEnum(row: Record<string, unknown>, field: string, values: readonly string[], collection: string) {
  const value = requireString(row, field, collection);
  if (!values.includes(value)) throw new Error(`Unsupported ${field} in ${collection} record ${String(row.id)}.`);
  return value;
}
function validateLocalRecord(collection: string, row: Record<string, unknown>) {
  switch (collection) {
    case "accounts":
      requireString(row, "name", collection); requireEnum(row, "account_type", ["cash","bank","e_wallet","credit","investment","other"], collection);
      if (!/^[A-Z]{3}$/.test(requireString(row,"currency",collection))) throw new Error("Invalid account currency.");
      requireNumber(row,"opening_balance",collection,Number.NEGATIVE_INFINITY);
      if (typeof row.is_archived !== "boolean") throw new Error("Invalid account archive status.");
      break;
    case "categories":
      requireString(row,"name",collection); requireEnum(row,"type",["income","expense"],collection);
      if(typeof row.is_system!=="boolean")throw new Error("Invalid category system flag.");
      break;
    case "recurring_rules":
      requireString(row,"name",collection); requireString(row,"account_id",collection); requireString(row,"category_id",collection);
      requireEnum(row,"type",["income","expense"],collection); requireNumber(row,"amount",collection,Number.MIN_VALUE);
      requireEnum(row,"frequency",["daily","weekly","monthly","yearly"],collection);
      if(!Number.isInteger(row.interval_count)||Number(row.interval_count)<1)throw new Error("Invalid recurring interval.");
      requireString(row,"start_date",collection);requireString(row,"next_occurrence_date",collection);
      if(typeof row.is_active!=="boolean")throw new Error("Invalid recurring active flag.");
      break;
    case "transactions":
      requireString(row,"account_id",collection);requireEnum(row,"transaction_type",["income","expense","transfer"],collection);
      requireNumber(row,"amount",collection,Number.MIN_VALUE);requireString(row,"transaction_date",collection);
      if(row.transaction_type==="transfer"){
        requireString(row,"transfer_group_id",collection);requireEnum(row,"transfer_direction",["in","out"],collection);
      } else if(row.transfer_group_id!=null||row.transfer_direction!=null) throw new Error("Non-transfer transaction contains transfer metadata.");
      break;
    case "budgets":
      requireString(row,"account_id",collection);requireString(row,"name",collection);requireString(row,"category",collection);
      requireNumber(row,"amount",collection,Number.MIN_VALUE);requireEnum(row,"period",["weekly","monthly","yearly","custom"],collection);
      requireString(row,"start_date",collection);
      break;
    case "goals":
      requireString(row,"account_id",collection);requireString(row,"name",collection);
      requireNumber(row,"target_amount",collection,Number.MIN_VALUE);requireNumber(row,"current_amount",collection);
      requireEnum(row,"status",["active","completed","paused"],collection);
      break;
    case "goal_contributions":
      requireString(row,"goal_id",collection);requireNumber(row,"amount",collection,Number.MIN_VALUE);requireString(row,"contributed_at",collection);
      break;
    case "loans":
      requireString(row,"account_id",collection);requireString(row,"name",collection);
      if(row.category!==undefined&&!["personal_cash","car_auto","housing_mortgage","other"].includes(String(row.category)))throw new Error("Invalid loan category.");
      requireNumber(row,"principal_amount",collection,Number.MIN_VALUE);requireNumber(row,"monthly_interest_rate",collection);
      requireEnum(row,"interest_type",["flat_rate","reducing_balance"],collection);
      if(!Number.isInteger(row.term_months)||Number(row.term_months)<1)throw new Error("Invalid loan term.");
      requireString(row,"start_date",collection);requireEnum(row,"status",["active","paid","paused"],collection);
      break;
    case "loanPayments":
      requireString(row,"loan_id",collection);requireNumber(row,"amount",collection,Number.MIN_VALUE);
      requireNumber(row,"principal_paid",collection);requireNumber(row,"interest_paid",collection);
      requireString(row,"payment_date",collection);requireEnum(row,"allocation_method",["manual","automatic"],collection);
      if(Number(row.principal_paid)+Number(row.interest_paid)>Number(row.amount)+0.01)throw new Error("Loan payment allocation exceeds its amount.");
      break;
    case "subscriptions":
      requireString(row,"account_id",collection);requireString(row,"name",collection);
      requireNumber(row,"amount",collection,Number.MIN_VALUE);requireEnum(row,"billing_frequency",["weekly","monthly","quarterly","yearly"],collection);
      requireString(row,"next_billing_date",collection);if(typeof row.is_active!=="boolean")throw new Error("Invalid subscription active flag.");
      break;
    case "subscriptionPayments":
      requireString(row,"subscription_id",collection);requireNumber(row,"amount",collection,Number.MIN_VALUE);
      requireString(row,"billing_date",collection);requireString(row,"paid_date",collection);
      break;
    case "activity":
      requireString(row,"action",collection);requireString(row,"created_at",collection);
      if(!isRecord(row.details))throw new Error("Invalid activity details.");
      break;
    case "settings":
      requireString(row,"key",collection);
      break;
    case "guestState":
      if(!isRecord(row.state))throw new Error("Invalid guest state record.");
      break;
  }
}
export function validateSnapshot(value: unknown): asserts value is BackupSnapshot {
  if (!isRecord(value) || value.format !== "budgetnest.snapshot" || value.version !== 1 ||
      !validTimestamp(value.exportedAt) || typeof value.deviceId !== "string" || !value.deviceId.trim() ||
      !isRecord(value.collections)) {
    throw new Error("The backup data format is invalid or unsupported.");
  }
  const allowed = ["accounts","categories","recurring_rules","transactions","budgets","goals","goal_contributions","loans","loanPayments","subscriptions","subscriptionPayments","activity","settings","guestState"];
  const rowsByCollection = new Map<string, Record<string, unknown>[]>();
  for (const [name, rows] of Object.entries(value.collections)) {
    if (!allowed.includes(name) || !Array.isArray(rows)) throw new Error(`Unsupported backup collection: ${name}`);
    const ids = new Set<string>();
    const records: Record<string, unknown>[] = [];
    for (const item of rows) {
      if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() ||
          !validTimestamp(item.createdAt) || !validTimestamp(item.updatedAt) ||
          (item.deletedAt !== undefined && !validTimestamp(item.deletedAt))) {
        throw new Error(`Invalid record in ${name}.`);
      }
      if (ids.has(item.id)) throw new Error(`Duplicate record ID in ${name}: ${item.id}`);
      ids.add(item.id);
      validateLocalRecord(name,item);
      records.push(item);
    }
    rowsByCollection.set(name,records);
  }
  const requireReference=(source:string,field:string,target:string,targetField="id")=>{
    const targetIds=new Set((rowsByCollection.get(target)??[]).map(row=>String(row[targetField])));
    for(const row of rowsByCollection.get(source)??[]){
      if(!targetIds.has(String(row[field])))throw new Error(`${source} record ${String(row.id)} references missing ${target} record ${String(row[field])}.`);
    }
  };
  requireReference("recurring_rules","account_id","accounts");
  requireReference("recurring_rules","category_id","categories");
  requireReference("transactions","account_id","accounts");
  requireReference("budgets","account_id","accounts");
  requireReference("goals","account_id","accounts");
  requireReference("goal_contributions","goal_id","goals");
  requireReference("loans","account_id","accounts");
  requireReference("loanPayments","loan_id","loans");
  requireReference("subscriptions","account_id","accounts");
  requireReference("subscriptionPayments","subscription_id","subscriptions");
  const accounts=new Map((rowsByCollection.get("accounts")??[]).map(row=>[String(row.id),row]));
  const transferGroups=new Map<string,Record<string,unknown>[]>();
  for(const row of rowsByCollection.get("transactions")??[]){
    if(row.transaction_type!=="transfer")continue;
    const group=String(row.transfer_group_id);
    transferGroups.set(group,[...(transferGroups.get(group)??[]),row]);
  }
  for(const [group,rows] of transferGroups){
    const outgoing=rows.filter(row=>row.transfer_direction==="out"),incoming=rows.filter(row=>row.transfer_direction==="in");
    if(rows.length!==2||outgoing.length!==1||incoming.length!==1)throw new Error(`Transfer group ${group} must contain one outgoing and one incoming entry.`);
    const source=outgoing[0]!,destination=incoming[0]!;
    const sourceAccount=accounts.get(String(source.account_id)),destinationAccount=accounts.get(String(destination.account_id));
    if(source.account_id===destination.account_id||source.amount!==destination.amount||source.transaction_date!==destination.transaction_date||
      sourceAccount?.currency!==destinationAccount?.currency||source.deletedAt!==destination.deletedAt)throw new Error(`Transfer group ${group} contains inconsistent entries.`);
  }
}

export async function decryptBackup(e:EncryptedBackupEnvelope,key:CryptoKey):Promise<BackupSnapshot> {
 assertEnvelope(e);
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:toArrayBuffer(fromB64(e.payload.iv)),additionalData:toArrayBuffer(aad(e.keyId,e.schemaVersion)),tagLength:128},key,toArrayBuffer(fromB64(e.payload.ciphertext)));
 const s=JSON.parse(dec.decode(plain)) as BackupSnapshot; validateSnapshot(s); return s;
}
export async function encryptSnapshotWithKey(s:BackupSnapshot,e:EncryptedBackupEnvelope,key:CryptoKey):Promise<EncryptedBackupEnvelope> {
 validateSnapshot(s); const payload=await encrypt(key,enc.encode(JSON.stringify(s)),aad(e.keyId,e.schemaVersion));
 return {...e,createdAt:new Date().toISOString(),payload:{algorithm:"AES-256-GCM",...payload}};
}
function stable(v:unknown):string {
 if(Array.isArray(v))return `[${v.map(stable).join(",")}]`;
 if(v&&typeof v==="object")return `{${Object.keys(v as object).sort().map(k=>JSON.stringify(k)+":"+stable((v as Record<string,unknown>)[k])).join(",")}}`;
 return JSON.stringify(v);
}
export function mergeSnapshots(local:BackupSnapshot,remote:BackupSnapshot,baseline?:BackupSnapshot) {
 validateSnapshot(local);validateSnapshot(remote);if(baseline)validateSnapshot(baseline);
 const merged:BackupSnapshot["collections"]={},conflicts:Array<{collection:string;id:string;local:Record<string,unknown>;remote:Record<string,unknown>}>=[];
 for(const name of new Set([...Object.keys(local.collections),...Object.keys(remote.collections)])) {
  const lm=new Map((local.collections[name]??[]).map(row=>[String(row.id),row]));
  const rm=new Map((remote.collections[name]??[]).map(row=>[String(row.id),row]));
  const bm=new Map((baseline?.collections[name]??[]).map(row=>[String(row.id),row]));
  const ids=new Set([...lm.keys(),...rm.keys()]),rows:Array<Record<string,unknown>>=[];
  for(const id of ids) {
   const l=lm.get(id),r=rm.get(id),b=bm.get(id);
   if(!l){if(r)rows.push(r);continue;} if(!r){rows.push(l);continue;}
   if(stable(l)===stable(r)){rows.push(l);continue;}
   if(b){const localChanged=stable(l)!==stable(b),remoteChanged=stable(r)!==stable(b);
    if(localChanged&&remoteChanged){conflicts.push({collection:name,id,local:l,remote:r});rows.push(l);}
    else rows.push(remoteChanged?r:l);
   }else{conflicts.push({collection:name,id,local:l,remote:r});rows.push(l);}
  }
  merged[name]=rows;
 }
 validateSnapshot({...local,exportedAt:new Date().toISOString(),collections:merged});
 return {merged,conflicts};
}
