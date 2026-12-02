"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Alert,Box,Button,CircularProgress,Divider,Paper,Stack,TextField,Typography} from "@mui/material";
import {CloudSyncRounded,KeyRounded} from "@mui/icons-material";
import {createLocalSnapshot,applyMergedSnapshot,saveSyncConflicts,getSyncBaseline,saveSyncBaseline,listPendingSyncConflicts,resolveSyncConflict} from "@/sync/snapshot";
import {createEncryptedBackup,decryptBackup,encryptSnapshotWithKey,unlockWithPassphrase,unlockWithRecoveryKey,assertEnvelope,mergeSnapshots,type EncryptedBackupEnvelope} from "@/sync/crypto";
import {downloadBudgetNestBackup,findBudgetNestBackup,uploadBudgetNestBackup} from "@/sync/google-drive";
import { PortableGoogleDriveBackup } from "@/components/portable-google-drive-backup";
declare global{interface Window{google?:{accounts:{oauth2:{initTokenClient(o:{client_id:string;scope:string;callback:(r:{access_token?:string;error?:string})=>void}):{requestAccessToken(o?:{prompt?:string}):void}}}}}}
const CLIENT_ID=process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID??"";
function saveRecoveryKey(value:string){const url=URL.createObjectURL(new Blob([value+"\n"],{type:"text/plain;charset=utf-8"})),a=document.createElement("a");a.href=url;a.download="budgetnest-recovery-key.txt";a.click();URL.revokeObjectURL(url);}
function envelope(value:unknown){assertEnvelope(value);return value as EncryptedBackupEnvelope;}
export function GoogleDriveSyncManager(){
 const[token,setToken]=useState(""),[pass,setPass]=useState(""),[recovery,setRecovery]=useState(""),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[connected,setConnected]=useState(false),[error,setError]=useState(""),[status,setStatus]=useState("Your financial data stays on this device until you choose to connect and sync."),[conflicts,setConflicts]=useState(0),[pending,setPending]=useState<Array<{id:string;conflictId:string;entityType:string;entityId:string;localPayload?:Record<string,unknown>;remotePayload?:Record<string,unknown>}>>([]);
 const client=useRef<{requestAccessToken(o?:{prompt?:string}):void}|null>(null),busyRef=useRef(false);
 useEffect(()=>{let active=true;const init=()=>{if(!active||!window.google?.accounts.oauth2)return;setReady(true);if(CLIENT_ID)client.current=window.google.accounts.oauth2.initTokenClient({client_id:CLIENT_ID,scope:"https://www.googleapis.com/auth/drive.appdata",callback:r=>{if(r.error||!r.access_token){setError(r.error||"Google authorization failed.");return;}setToken(r.access_token);setConnected(true);setError("");}});};
 const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;s.defer=true;s.onload=init;document.head.appendChild(s);if(window.google?.accounts.oauth2)init();return()=>{active=false;s.remove();};},[]);
 const connect=()=>{if(!CLIENT_ID){setError("Configure NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID in the frontend environment first.");return;}if(!client.current){setError("Google sign-in is still loading.");return;}client.current.requestAccessToken({prompt:"consent"});};
 const refreshConflicts=useCallback(async()=>{const rows=await listPendingSyncConflicts();setConflicts(rows.length);setPending(rows.map(row=>({id:row.id,conflictId:row.conflictId,entityType:row.entityType,entityId:row.entityId,localPayload:row.localPayload,remotePayload:row.remotePayload})));},[]);
 const restoreFromDrive=useCallback(async()=>{
  if(busyRef.current)return;
  if(!token){setError("Connect Google Drive first.");return;}
  if(!pass&&!recovery){setError("Enter your passphrase or recovery key to unlock the backup.");return;}
  busyRef.current=true;setBusy(true);setError("");
  try{
   const local=await createLocalSnapshot();
   const hasLocalData=Object.entries(local.collections).some(([name,rows])=>name==="settings"?rows.some(row=>row.id!=="syncDeviceId"&&row.id!=="syncBaseline"):rows.length>0);
   if(hasLocalData)throw new Error("Restore is available only on an empty local workspace. Use Sync now to merge data with an existing workspace.");
   const file=await findBudgetNestBackup(token);
   if(!file)throw new Error("No BudgetNest backup was found in this Google Drive app-data folder.");
   const remoteEnvelope=envelope(await downloadBudgetNestBackup(token,file.id));
   const key=pass?await unlockWithPassphrase(remoteEnvelope,pass):await unlockWithRecoveryKey(remoteEnvelope,recovery);
   const remote=await decryptBackup(remoteEnvelope,key);
   await applyMergedSnapshot(remote.collections);
   await saveSyncBaseline(remote.collections);
   await refreshConflicts();
   setStatus("Restore completed. Your encrypted Drive backup has been restored to this device.");
   window.dispatchEvent(new Event("budgetnest:data-changed"));
  }catch(e){setError(e instanceof Error?e.message:"Unable to restore the Drive backup.");}
  finally{busyRef.current=false;setBusy(false);}
 },[token,pass,recovery,refreshConflicts]);
 const sync=useCallback(async()=>{
  if(busyRef.current)return;if(!token){setError("Connect Google Drive first.");return;}if(!pass&&!recovery){setError("Enter your passphrase or recovery key to unlock the backup.");return;}
  busyRef.current=true;setBusy(true);setError("");
  try{
   const local=await createLocalSnapshot(),file=await findBudgetNestBackup(token);
   if(!file){if(!pass)throw new Error("The first backup must be created with your recovery passphrase.");const first=await createEncryptedBackup(local,pass);await uploadBudgetNestBackup(token,first.envelope);await saveSyncBaseline(local.collections);saveRecoveryKey(first.recoveryKey);setStatus("Encrypted backup created. Your recovery key was downloaded—store it offline and separately from Drive.");await refreshConflicts();return;}
   const remoteEnvelope=envelope(await downloadBudgetNestBackup(token,file.id)),key=pass?await unlockWithPassphrase(remoteEnvelope,pass):await unlockWithRecoveryKey(remoteEnvelope,recovery),remote=await decryptBackup(remoteEnvelope,key),baseline=await getSyncBaseline(),result=mergeSnapshots(local,remote,baseline);
   if(result.conflicts.length){await saveSyncConflicts(result.conflicts);await refreshConflicts();setStatus(`${result.conflicts.length} conflicting record(s) need review. Nothing was uploaded or overwritten.`);return;}
   const next=await encryptSnapshotWithKey({...local,exportedAt:new Date().toISOString(),collections:result.merged},remoteEnvelope,key);await uploadBudgetNestBackup(token,next,file);await saveSyncBaseline(result.merged);const current=await createLocalSnapshot();if(JSON.stringify(current.collections)!==JSON.stringify(local.collections)){setStatus("Local data changed during sync. The uploaded snapshot is kept as the new baseline; run Sync now to merge the newer local changes.");return;}await applyMergedSnapshot(result.merged);
   await refreshConflicts();setStatus(`Sync completed at ${new Date().toLocaleTimeString()}.`);window.dispatchEvent(new Event("budgetnest:data-changed"));
  }catch(e){setError(e instanceof Error?e.message:"Synchronization failed.");}finally{busyRef.current=false;setBusy(false);}
 },[token,pass,recovery,refreshConflicts]);

async function resolve(conflictId:string,resolution:"keep-local"|"keep-remote"){await resolveSyncConflict(conflictId,resolution);await refreshConflicts();setStatus("Conflict resolved. Run Sync now to publish the selected version.");window.dispatchEvent(new Event("budgetnest:data-changed"));}
useEffect(()=>{if(!token||(!pass&&!recovery))return;const run=()=>{if(document.visibilityState==="visible"&&navigator.onLine)void sync();};const timer=window.setInterval(run,120000);window.addEventListener("online",run);window.addEventListener("focus",run);return()=>{window.clearInterval(timer);window.removeEventListener("online",run);window.removeEventListener("focus",run);};},[token,pass,recovery,sync]);
 return <Paper variant="outlined" sx={{p:{xs:2,sm:3},borderRadius:1.5}}><Stack spacing={2}>
  <Stack direction="row" spacing={1.2} alignItems="center"><CloudSyncRounded color="primary"/><Box><Typography variant="h6" fontWeight={700}>Encrypted Google Drive backup</Typography><Typography variant="body2" color="text.secondary">Your data is encrypted in this browser before upload. Drive is storage, not your financial database.</Typography></Box></Stack>
  {error&&<Alert severity="error" onClose={()=>setError("")}>{error}</Alert>}
  <Alert severity="warning">Keep your passphrase and downloaded recovery key safe. BudgetNest cannot recover them. Losing both makes the backup unrecoverable.</Alert>
  <Stack direction={{xs:"column",sm:"row"}} spacing={1}><Button variant="outlined" onClick={connect} disabled={!ready||busy}>{connected?"Reconnect Google Drive":"Connect Google Drive"}</Button><Button variant="contained" startIcon={busy?<CircularProgress size={16} color="inherit"/>:<CloudSyncRounded/>} onClick={()=>void sync()} disabled={busy||!token}>{busy?"Working…":"Sync now"}</Button><Button variant="outlined" onClick={()=>void restoreFromDrive()} disabled={busy||!token}>Restore to empty device</Button></Stack>
  <TextField label="Recovery passphrase" type="password" value={pass} onChange={e=>setPass(e.target.value)} helperText="At least 12 characters. Held in page memory only."/>
  <Divider/><Stack direction="row" spacing={1} alignItems="center"><KeyRounded color="action"/><Typography fontWeight={700} variant="subtitle2">Recovery key (optional)</Typography></Stack>
  <TextField label="64-character recovery key" value={recovery} onChange={e=>setRecovery(e.target.value)} helperText="Alternative to your passphrase when restoring an existing backup."/>
  <Typography variant="body2" color="text.secondary">{status}</Typography>
  {conflicts>0&&<Paper variant="outlined" sx={{p:2,borderRadius:1.5}}><Stack spacing={1.5}><Typography fontWeight={700}>Sync conflicts</Typography><Typography variant="body2" color="text.secondary">These records changed on both sides. Choose which version should remain on this device.</Typography>{pending.map(item=><Stack key={item.id} spacing={1}><Typography variant="subtitle2">{item.entityType+" · "+item.entityId}</Typography><Typography variant="caption" color="text.secondary">Local: {JSON.stringify(item.localPayload).slice(0,180)}</Typography><Typography variant="caption" color="text.secondary">Drive: {JSON.stringify(item.remotePayload).slice(0,180)}</Typography><Stack direction="row" spacing={1}><Button size="small" onClick={()=>void resolve(item.conflictId,"keep-local")}>Keep local</Button><Button size="small" onClick={()=>void resolve(item.conflictId,"keep-remote")}>Keep Drive</Button></Stack></Stack>)}</Stack></Paper>}
  <Typography variant="caption" color="text.secondary">Sync checks run every 2 minutes while this page is open, visible, and online. Restore is allowed only when the local workspace is empty. Google authorization and the unlock secret must be renewed after reload or expiry.</Typography>
  {token && <PortableGoogleDriveBackup token={token} />}
 </Stack></Paper>;
}
