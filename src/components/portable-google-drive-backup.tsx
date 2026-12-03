"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  Box, Link, Paper, Stack, Typography,
} from "@mui/material";
import { CloudDownloadRounded, CloudUploadRounded, OpenInNewRounded, RefreshRounded } from "@mui/icons-material";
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
    setBusy(true);
    setError("");
    try {
      const result = await listPortableBudgetNestBackups(token);
      setFolder(result.folder);
      setFiles(result.files);
      setSelectedId(current => result.files.some(file => file.id === current) ? current : result.files[0]?.id ?? "");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to list Google Drive backups.");
    } finally {
      setBusy(false);
    }
  }, [token]);

  async function saveToDrive() {
    if (!token || !folder || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const snapshot = await createCompleteWebCanonicalSnapshot("web-" + crypto.randomUUID());
      const uploaded = await uploadPortableBudgetNestBackup(token, snapshot, folder.id);
      setStatus("A new backup was saved to Google Drive. Previous backups were kept.");
      const result = await listPortableBudgetNestBackups(token);
      setFolder(result.folder);
      setFiles(result.files);
      setSelectedId(uploaded.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save the Google Drive backup.");
    } finally {
      setBusy(false);
    }
  }

  async function prepareImport() {
    if (!token || !selectedId || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const value = await downloadPortableBudgetNestBackup(token, selectedId);
      const nextPreview = createCanonicalBackupPreview(value);
      setPendingSnapshot(value as CanonicalSnapshot);
      setPreview(nextPreview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to prepare the Google Drive backup.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!pendingSnapshot || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await restoreCompleteWebCanonicalSnapshot(pendingSnapshot);
      window.dispatchEvent(new Event("budgetnest:data-changed"));
      setStatus("Google Drive backup imported into this empty workspace.");
      setPendingSnapshot(null);
      setPreview(null);
      window.setTimeout(() => window.location.reload(), 250);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to import the Google Drive backup.");
    } finally {
      setBusy(false);
    }
  }

  function cancelImport() {
    if (busy) return;
    setPendingSnapshot(null);
    setPreview(null);
  }

  return (
    <Stack spacing={1.5} sx={{ width: "100%" }}>
      {folder && (
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Link href={`https://drive.google.com/drive/folders/${folder.id}`} target="_blank" rel="noopener noreferrer" underline="hover" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>
            Open BudgetNest folder <OpenInNewRounded fontSize="inherit" />
          </Link>
          <Button
            variant="text"
            size="small"
            aria-label="Refresh Google Drive backups"
            onClick={() => void refreshBackups()}
            disabled={busy}
            sx={{ minWidth: 40, px: 1, flexShrink: 0 }}
          >
            <RefreshRounded />
          </Button>
        </Stack>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      {status && <Alert severity="success">{status}</Alert>}

      <Box>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {files.length ? "Select a backup below, then choose an action." : "Create your first backup or connect later to import one."}
        </Typography>
        {files.length > 0 && (
          <Stack spacing={1} sx={{ mb: 1.5 }}>
            {files.map(file => (
              <Paper
                key={file.id}
                variant="outlined"
                sx={{ p: 1.25, borderColor: selectedId === file.id ? "primary.main" : "divider" }}
              >
                <Button
                  color={selectedId === file.id ? "primary" : "inherit"}
                  variant="text"
                  onClick={() => setSelectedId(file.id)}
                  sx={{ justifyContent: "flex-start", textTransform: "none", width: "100%", minWidth: 0 }}
                >
                  <Stack alignItems="flex-start" sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={600} sx={{ overflowWrap: "anywhere" }}>{file.name}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {file.modifiedTime ? new Date(file.modifiedTime).toLocaleString() : "Date unavailable"}
                    </Typography>
                  </Stack>
                </Button>
              </Paper>
            ))}
          </Stack>
        )}
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            fullWidth
            variant="contained"
            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <CloudUploadRounded />}
            onClick={() => void saveToDrive()}
            disabled={busy || !folder}
            sx={{ minWidth: 0 }}
          >
            {busy ? "Working…" : "Back up"}
          </Button>
          <Button
            fullWidth
            variant="outlined"
            startIcon={busy ? <CircularProgress size={16} /> : <CloudDownloadRounded />}
            onClick={() => void prepareImport()}
            disabled={busy || !selectedId}
            sx={{ minWidth: 0 }}
          >
            Restore
          </Button>
        </Stack>
      </Box>

      <Alert severity="warning">
        Google Drive backups are ordinary, unencrypted JSON files. Anyone with access to them can read your financial records.
      </Alert>

      <Dialog open={Boolean(pendingSnapshot && preview)} onClose={cancelImport} fullWidth maxWidth="sm">
        <DialogTitle>Review Google Drive backup</DialogTitle>
        <DialogContent dividers>
          {preview && (
            <Stack spacing={1.5}>
              <Alert severity="warning">
                This backup can only be restored into an empty BudgetNest workspace. Review its contents before continuing.
              </Alert>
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
          <Button onClick={cancelImport} disabled={busy}>Cancel</Button>
          <Button variant="contained" onClick={() => void confirmImport()} disabled={busy || !pendingSnapshot}>
            {busy ? "Importing…" : "Confirm import"}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
