"use client";
import { useState } from "react";
import { Alert, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { BackupRounded, FileDownloadRounded, FileUploadRounded } from "@mui/icons-material";
import { createCompleteWebCanonicalSnapshot } from "@/sync/complete-adapters";
import { validateCanonicalSnapshot, type CanonicalSnapshot } from "@/sync/contract";
import { restoreCompleteWebCanonicalSnapshot } from "@/sync/complete-import";
import { downloadPortableBudgetNestBackup, findPortableBudgetNestBackup, uploadPortableBudgetNestBackup } from "@/sync/google-drive";

export function PortableGoogleDriveBackup({ token }: { token: string }) {
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(""),[error,setError]=useState("");
 async function exportBackup(){
  if(!token||busy)return;setBusy(true);setError("");setStatus("");
  try{const snapshot=await createCompleteWebCanonicalSnapshot("web-"+crypto.randomUUID());await uploadPortableBudgetNestBackup(token,snapshot);setStatus("Portable backup uploaded. It can be restored by BudgetNest Web or Mobile.");}
  catch(e){setError(e instanceof Error?e.message:"Unable to upload the portable backup.");}finally{setBusy(false);}
 }
 async function restoreBackup(){
  if(!token||busy)return;setBusy(true);setError("");setStatus("");
  try{const file=await findPortableBudgetNestBackup(token);if(!file)throw new Error("No portable BudgetNest backup was found in this Google Drive app-data folder.");const value=await downloadPortableBudgetNestBackup(token,file.id);validateCanonicalSnapshot(value);await restoreCompleteWebCanonicalSnapshot(value as CanonicalSnapshot);window.dispatchEvent(new Event("budgetnest:data-changed"));setStatus("Portable backup restored to this empty workspace.");}
  catch(e){setError(e instanceof Error?e.message:"Unable to restore the portable backup.");}finally{setBusy(false);}
 }
 return <Paper variant="outlined" sx={{p:{xs:2,sm:3},borderRadius:1.5}}><Stack spacing={1.5}>
  <Stack direction="row" spacing={1.2} alignItems="center"><BackupRounded color="primary"/><Typography variant="h6" fontWeight={700}>Portable Google Drive backup</Typography></Stack>
  <Typography variant="body2" color="text.secondary">Uses the shared BudgetNest JSON snapshot format for Web and Mobile. This is backup and restore, not live two-way sync.</Typography>
  <Alert severity="warning">This portable backup is not encrypted. Anyone with access to the backup file can read its financial records. Your existing encrypted Web Drive backup remains separate and unchanged.</Alert>
  {error&&<Alert severity="error">{error}</Alert>}{status&&<Alert severity="success">{status}</Alert>}
  <Stack direction={{xs:"column",sm:"row"}} spacing={1}>
   <Button variant="contained" startIcon={busy?<CircularProgress size={16} color="inherit"/>:<FileUploadRounded/>} onClick={()=>void exportBackup()} disabled={busy||!token}>Upload portable backup</Button>
   <Button variant="outlined" startIcon={<FileDownloadRounded/>} onClick={()=>void restoreBackup()} disabled={busy||!token}>Restore to empty workspace</Button>
  </Stack>
 </Stack></Paper>;
}
