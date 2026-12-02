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
export function validateSnapshot(s:BackupSnapshot) {
 const allowed=["accounts","categories","recurring_rules","transactions","budgets","goals","goal_contributions","loans","loanPayments","subscriptions","subscriptionPayments","activity","settings","guestState"];
 if(!s||s.format!=="budgetnest.snapshot"||s.version!==1||!s.collections||typeof s.collections!=="object"||Array.isArray(s.collections)) throw new Error("The backup data format is invalid or unsupported.");
 for(const name of Object.keys(s.collections)) {
  if(!allowed.includes(name)||!Array.isArray(s.collections[name])) throw new Error(`Unsupported backup collection: ${name}`);
  if(s.collections[name].some(r=>!r||typeof r.id!=="string"||!r.id)) throw new Error(`Invalid record in ${name}.`);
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
 return {merged,conflicts};
}
