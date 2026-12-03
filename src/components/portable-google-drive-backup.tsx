"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { BackupRounded, FileDownloadRounded, FileUploadRounded } from "@mui/icons-material";
import { createCompleteWebCanonicalSnapshot } from "@/sync/complete-adapters";
import { restoreCompleteWebCanonicalSnapshot } from "@/sync/complete-import";
import { createCanonicalBackupPreview, type CanonicalBackupPreview } from "@/sync/backup-preview";
import type { CanonicalSnapshot } from "@/sync/contract";
import {
  downloadPortableBudgetNestBackup,
  findPortableBudgetNestBackup,
  uploadPortableBudgetNestBackup,
} from "@/sync/google-drive";

const collectionLabels: Record<string, string> = {
  accounts: "Accounts",
  categories: "Categories",
  recurring_rules: "Recurring schedules",
  transactions: "Transactions",
  budgets: "Budgets",
  savings_goals: "Savings goals",
  goal_contributions: "Goal contributions",
  subscriptions: "Subscriptions",
  subscription_payments: "Subscription payments",
  loans: "Loans",
  loan_payments: "Loan payments",
  activity_logs: "Activity history",
  app_settings: "Portable settings",
};

export function PortableGoogleDriveBackup({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pendingSnapshot, setPendingSnapshot] = useState<CanonicalSnapshot | null>(null);
  const [preview, setPreview] = useState<CanonicalBackupPreview | null>(null);

  async function exportBackup() {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const snapshot = await createCompleteWebCanonicalSnapshot("web-" + crypto.randomUUID());
      await uploadPortableBudgetNestBackup(token, snapshot);
      setStatus("Portable backup uploaded. It can be restored by BudgetNest Web or Mobile.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to upload the portable backup.");
    } finally {
      setBusy(false);
    }
  }

  async function prepareRestore() {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const file = await findPortableBudgetNestBackup(token);
      if (!file) throw new Error("No portable BudgetNest backup was found in this Google Drive app-data folder.");
      const value = await downloadPortableBudgetNestBackup(token, file.id);
      const nextPreview = createCanonicalBackupPreview(value);
      setPendingSnapshot(value as CanonicalSnapshot);
      setPreview(nextPreview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to prepare the portable backup restore.");
    } finally {
      setBusy(false);
    }
  }

  async function confirmRestore() {
    if (!pendingSnapshot || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await restoreCompleteWebCanonicalSnapshot(pendingSnapshot);
      window.dispatchEvent(new Event("budgetnest:data-changed"));
      setStatus("Portable backup restored to this empty workspace.");
      setPendingSnapshot(null);
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to restore the portable backup.");
    } finally {
      setBusy(false);
    }
  }

  function cancelRestore() {
    if (busy) return;
    setPendingSnapshot(null);
    setPreview(null);
  }

  return (
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1.2} alignItems="center">
          <BackupRounded color="primary" />
          <Typography variant="h6" fontWeight={700}>Portable Google Drive backup</Typography>
        </Stack>
        <Typography variant="body2" color="text.secondary">
          Uses the shared BudgetNest JSON snapshot format for Web and Mobile. This is backup and restore, not live two-way sync.
        </Typography>
        <Alert severity="warning">
          This portable backup is not encrypted. Anyone with access to the backup file can read its financial records. Your existing encrypted Web Drive backup remains separate and unchanged.
        </Alert>
        {error && <Alert severity="error">{error}</Alert>}
        {status && <Alert severity="success">{status}</Alert>}
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
          <Button
            variant="contained"
            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : <FileUploadRounded />}
            onClick={() => void exportBackup()}
            disabled={busy || !token}
          >
            Upload portable backup
          </Button>
          <Button
            variant="outlined"
            startIcon={<FileDownloadRounded />}
            onClick={() => void prepareRestore()}
            disabled={busy || !token}
          >
            Restore to empty workspace
          </Button>
        </Stack>
      </Stack>

      <Dialog open={Boolean(pendingSnapshot && preview)} onClose={cancelRestore} fullWidth maxWidth="sm">
        <DialogTitle>Review portable backup restore</DialogTitle>
        <DialogContent dividers>
          {preview && (
            <Stack spacing={1.5}>
              <Alert severity="warning">
                Restore is allowed only into an empty BudgetNest workspace. Review the backup contents before continuing.
              </Alert>
              <Typography variant="body2">
                <strong>Backup date:</strong> {new Date(preview.exportedAt).toLocaleString()}
              </Typography>
              <Typography variant="body2">
                <strong>Source device:</strong> {preview.deviceId}
              </Typography>
              <Typography variant="body2" fontWeight={700}>
                <strong>Total records:</strong> {preview.totalRecords}
              </Typography>
              <Typography variant="subtitle2">Included data</Typography>
              {preview.collections.length > 0 ? (
                <Stack spacing={0.5}>
                  {preview.collections.map(item => (
                    <Stack key={item.name} direction="row" justifyContent="space-between">
                      <Typography variant="body2">{collectionLabels[item.name] ?? item.name}</Typography>
                      <Typography variant="body2" fontWeight={600}>{item.count}</Typography>
                    </Stack>
                  ))}
                </Stack>
              ) : (
                <Typography variant="body2" color="text.secondary">This backup contains no records.</Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelRestore} disabled={busy}>Cancel</Button>
          <Button variant="contained" color="primary" onClick={() => void confirmRestore()} disabled={busy || !pendingSnapshot}>
            {busy ? "Restoring…" : "Confirm restore"}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
}
