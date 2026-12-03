"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Link, Paper, Stack, Typography,
} from "@mui/material";
import { BackupRounded, FileDownloadRounded, FileUploadRounded, RefreshRounded, OpenInNewRounded } from "@mui/icons-material";
import { createCompleteWebCanonicalSnapshot } from "@/sync/complete-adapters";
import { restoreCompleteWebCanonicalSnapshot } from "@/sync/complete-import";
import { createCanonicalBackupPreview, type CanonicalBackupPreview } from "@/sync/backup-preview";
import type { CanonicalSnapshot } from "@/sync/contract";
import {
  downloadPortableBudgetNestBackup, listPortableBudgetNestBackups, uploadPortableBudgetNestBackup,
  type DriveFile, type DriveFolder,
} from "@/sync/google-drive";

const collectionLabels: Record<string, string> = {
  accounts: "Accounts", categories: "Categories", recurring_rules: "Recurring schedules",
  transactions: "Transactions", budgets: "Budgets", savings_goals: "Savings goals",
  goal_contributions: "Goal contributions", subscriptions: "Subscriptions",
  subscription_payments: "Subscription payments", loans: "Loans", loan_payments: "Loan payments",
  activity_logs: "Activity history", app_settings: "Portable settings",
};

function downloadJson(filename: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  URL.revokeObjectURL(url);
}

export function PortableGoogleDriveBackup({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [folder, setFolder] = useState<DriveFolder | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [pendingSnapshot, setPendingSnapshot] = useState<CanonicalSnapshot | null>(null);
  const [preview, setPreview] = useState<CanonicalBackupPreview | null>(null);

  useEffect(() => {
    let active = true;
    void listPortableBudgetNestBackups(token).then(result => {
      if (!active) return;
      setFolder(result.folder);
      setFiles(result.files);
      setSelectedId(current => result.files.some(file => file.id === current) ? current : result.files[0]?.id ?? "");
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to list Google Drive backups.");
    });
    return () => { active = false; };
  }, [token]);

  const refreshBackups = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const result = await listPortableBudgetNestBackups(token);
      setFolder(result.folder);
      setFiles(result.files);
      setSelectedId(current => result.files.some(file => file.id === current) ? current : result.files[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to list Google Drive backups.");
    } finally { setBusy(false); }
  }, [token]);

  async function exportBackup() {
    if (!token || !folder || busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const snapshot = await createCompleteWebCanonicalSnapshot("web-" + crypto.randomUUID());
      const uploaded = await uploadPortableBudgetNestBackup(token, snapshot, folder.id);
      setStatus("A new backup was uploaded. Previous backups were kept for recovery.");
      const result = await listPortableBudgetNestBackups(token);
      setFolder(result.folder); setFiles(result.files); setSelectedId(uploaded.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to upload the portable backup.");
    } finally { setBusy(false); }
  }

  async function downloadSelected() {
    if (!token || !selectedId || busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const value = await downloadPortableBudgetNestBackup(token, selectedId);
      const file = files.find(item => item.id === selectedId);
      downloadJson(file?.name ?? "budgetnest-backup.json", value);
      setStatus("Backup downloaded to this device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to download the selected backup.");
    } finally { setBusy(false); }
  }

  async function prepareRestore() {
    if (!token || !selectedId || busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      const value = await downloadPortableBudgetNestBackup(token, selectedId);
      const nextPreview = createCanonicalBackupPreview(value);
      setPendingSnapshot(value as CanonicalSnapshot);
      setPreview(nextPreview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to prepare the portable backup restore.");
    } finally { setBusy(false); }
  }

  async function confirmRestore() {
    if (!pendingSnapshot || busy) return;
    setBusy(true); setError(""); setStatus("");
    try {
      await restoreCompleteWebCanonicalSnapshot(pendingSnapshot);
      window.dispatchEvent(new Event("budgetnest:data-changed"));
      setStatus("Portable backup restored to this empty workspace.");
      setPendingSnapshot(null); setPreview(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to restore the portable backup.");
    } finally { setBusy(false); }
  }

  function cancelRestore() {
    if (busy) return;
    setPendingSnapshot(null); setPreview(null);
  }

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1.2} alignItems="center">
          <BackupRounded color="primary" />
          <Typography variant="h6" fontWeight={700}>My Drive · BudgetNest</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          Backups are ordinary JSON files in your Google Drive. You can open the folder, download files, copy them, or delete old backups yourself. Upload creates a new dated backup and never silently overwrites an earlier copy.
        </Typography>
        {folder && (
          <Link href={`https://drive.google.com/drive/folders/${folder.id}`} target="_blank" rel="noopener noreferrer" underline="hover" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, width: "fit-content" }}>
            Open BudgetNest folder in Google Drive <OpenInNewRounded fontSize="inherit" />
          </Link>
        )}
        <Alert severity="warning">
          Portable backups are not encrypted. Anyone with access to these files can read the financial records. Keep your Google account secure and remove backup copies you no longer need.
        </Alert>
        {error && <Alert severity="error">{error}</Alert>}
        {status && <Alert severity="success">{status}</Alert>}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <Button variant="contained" startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <FileUploadRounded />} onClick={() => void exportBackup()} disabled={busy || !folder}>
            Upload new backup
          </Button>
          <Button variant="outlined" startIcon={<RefreshRounded />} onClick={() => void refreshBackups()} disabled={busy}>
            Refresh list
          </Button>
        </Stack>
        <Stack spacing={1}>
          <Typography variant="subtitle2">Available backups ({files.length})</Typography>
          {files.length === 0 ? (
            <Typography variant="body2" color="text.secondary">No BudgetNest backups found yet. Upload your first backup to create one.</Typography>
          ) : files.map(file => (
            <Paper key={file.id} variant="outlined" sx={{ p: 1.5, borderColor: selectedId === file.id ? "primary.main" : "divider" }}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
                <Button color={selectedId === file.id ? "primary" : "inherit"} variant="text" onClick={() => setSelectedId(file.id)} sx={{ justifyContent: "flex-start", flex: 1, textTransform: "none", minWidth: 0, overflowWrap: "anywhere" }}>
                  <Stack alignItems="flex-start" sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600}>{file.name}</Typography>
                    <Typography variant="caption" color="text.secondary">{file.modifiedTime ? new Date(file.modifiedTime).toLocaleString() : "Date unavailable"}</Typography>
                  </Stack>
                </Button>
                {selectedId === file.id && <Typography variant="caption" color="primary">Selected</Typography>}
              </Stack>
            </Paper>
          ))}
        </Stack>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <Button variant="outlined" startIcon={<FileDownloadRounded />} onClick={() => void downloadSelected()} disabled={busy || !selectedId}>
            Download selected JSON
          </Button>
          <Button variant="outlined" startIcon={<BackupRounded />} onClick={() => void prepareRestore()} disabled={busy || !selectedId}>
            Restore selected backup
          </Button>
        </Stack>
      </Stack>

      <Dialog open={Boolean(pendingSnapshot && preview)} onClose={cancelRestore} fullWidth maxWidth="sm">
        <DialogTitle>Review portable backup restore</DialogTitle>
        <DialogContent dividers>
          {preview && (
            <Stack spacing={1.5}>
              <Alert severity="warning">Restore is allowed only into an empty BudgetNest workspace. Review the backup contents before continuing.</Alert>
              <Typography variant="body2"><strong>Backup date:</strong> {new Date(preview.exportedAt).toLocaleString()}</Typography>
              <Typography variant="body2"><strong>Source device:</strong> {preview.deviceId}</Typography>
              <Typography variant="body2"><strong>Total records:</strong> {preview.totalRecords}</Typography>
              <Typography variant="subtitle2">Included data</Typography>
              {preview.collections.length ? preview.collections.map(item => (
                <Stack key={item.name} direction="row" justifyContent="space-between">
                  <Typography variant="body2">{collectionLabels[item.name] ?? item.name}</Typography>
                  <Typography variant="body2" fontWeight={600}>{item.count}</Typography>
                </Stack>
              )) : <Typography variant="body2" color="text.secondary">This backup contains no records.</Typography>}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelRestore} disabled={busy}>Cancel</Button>
          <Button variant="contained" onClick={() => void confirmRestore()} disabled={busy || !pendingSnapshot}>
            {busy ? "Restoring…" : "Confirm restore"}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
