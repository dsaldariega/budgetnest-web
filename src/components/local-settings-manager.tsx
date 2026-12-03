"use client";

import { ChangeEvent, useEffect, useState } from "react";
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack,
  TextField, ToggleButton, ToggleButtonGroup, Typography,
} from "@mui/material";
import { DownloadRounded, FileUploadRounded, PaletteRounded, SettingsRounded, BackupRounded } from "@mui/icons-material";
import { getLocalDatabase, listLocalAccounts, listLocalTransactions, recordLocalActivity, saveLocalTransaction } from "@/database";
import { useThemeMode } from "@/components/theme-provider";
import { GoogleDriveSyncManager } from "@/components/google-drive-sync-manager";
import { createCompleteWebCanonicalSnapshot } from "@/sync/complete-adapters";
import { restoreCompleteWebCanonicalSnapshot } from "@/sync/complete-import";
import { validateCanonicalSnapshot } from "@/sync/contract";

const currencies = [
  { code: "PHP", name: "Philippine Peso" }, { code: "USD", name: "US Dollar" },
  { code: "EUR", name: "Euro" }, { code: "GBP", name: "British Pound" },
  { code: "JPY", name: "Japanese Yen" }, { code: "SGD", name: "Singapore Dollar" },
  { code: "AUD", name: "Australian Dollar" }, { code: "CAD", name: "Canadian Dollar" },
  { code: "NZD", name: "New Zealand Dollar" }, { code: "AED", name: "UAE Dirham" },
  { code: "INR", name: "Indian Rupee" },
];

function csvEscape(value: unknown) {
  const raw = value == null ? "" : String(value);
  const text = /^[=+@-]/.test(raw) ? "'" + raw : raw;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; }
    else field += char;
  }
  if (field.length || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  return rows.filter(values => values.some(value => value.trim() !== ""));
}
function validDate(value: string) {
  const input = value.trim();
  let match = input.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let year: number, month: number, day: number;
  if (match) {
    year = Number(match[1]); month = Number(match[2]); day = Number(match[3]);
  } else {
    match = input.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!match) return null;
    const first = Number(match[1]), second = Number(match[2]);
    month = first > 12 ? second : first; day = first > 12 ? first : second; year = Number(match[3]);
  }
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day!
    ? date.toISOString().slice(0, 10) : null;
}
function download(filename: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  URL.revokeObjectURL(url);
}

export function LocalSettingsManager() {
  const { preference, setPreference } = useThemeMode();
  const [currency, setCurrency] = useState("PHP");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [exportingBackup, setExportingBackup] = useState(false);
  const [importingBackup, setImportingBackup] = useState(false);
  const [recordCounts, setRecordCounts] = useState<Record<string, number>>({});
  const [pendingBackupFile, setPendingBackupFile] = useState<File | null>(null);

  useEffect(() => {
    let active = true;
    const db = getLocalDatabase();
    void Promise.all([
      db.settings.get("defaultCurrency"),
      Promise.all(db.tables.filter(table => !["syncChanges", "syncConflicts", "guestState"].includes(table.name))
        .map(async table => [table.name, await table.count()] as const)),
    ]).then(([setting, counts]) => {
      if (!active) return;
      if (typeof setting?.value === "string") setCurrency(setting.value);
      setRecordCounts(Object.fromEntries(counts));
    }).catch(cause => {
      if (active) setError(cause instanceof Error ? cause.message : "Unable to load settings.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveCurrency(value: string) {
    setCurrency(value); setSaving(true); setError(""); setNotice("");
    try {
      const now = new Date().toISOString();
      await getLocalDatabase().settings.put({ id: "defaultCurrency", key: "defaultCurrency", value, createdAt: now, updatedAt: now });
      if (typeof window !== "undefined") window.dispatchEvent(new Event("budgetnest:data-changed"));
      setNotice("Default currency saved on this device.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save currency.");
    } finally { setSaving(false); }
  }

  async function exportFullBackup() {
    setExportingBackup(true); setError(""); setNotice("");
    try {
      const db = getLocalDatabase();
      const deviceSetting = await db.settings.get("syncDeviceId");
      const deviceId = typeof deviceSetting?.value === "string" && deviceSetting.value
        ? deviceSetting.value : crypto.randomUUID();
      const snapshot = await createCompleteWebCanonicalSnapshot(deviceId);
      const filename = "budgetnest-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      download(filename, JSON.stringify(snapshot, null, 2), "application/json;charset=utf-8");
      setNotice("Complete BudgetNest backup exported. Keep this file somewhere safe.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to create a complete backup. Check your local data for unresolved references.");
    } finally { setExportingBackup(false); }
  }

  function chooseFullBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    setPendingBackupFile(file);
  }

  async function importFullBackup() {
    const file = pendingBackupFile;
    if (!file) return;
    setPendingBackupFile(null);
    setImportingBackup(true); setError(""); setNotice("");
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("Choose a BudgetNest JSON backup smaller than 10 MB.");
      const parsed = JSON.parse(await file.text()) as unknown;
      validateCanonicalSnapshot(parsed);
      await restoreCompleteWebCanonicalSnapshot(parsed);
      setNotice("Complete BudgetNest backup imported successfully. Refreshing the page…");
      window.setTimeout(() => window.location.reload(), 250);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to import the BudgetNest backup.");
    } finally {
      setImportingBackup(false);
    }
  }

  async function exportTransactions() {
    setError(""); setNotice("");
    try {
      const [accounts, transactions] = await Promise.all([listLocalAccounts(), listLocalTransactions()]);
      const accountById = new Map(accounts.map(account => [account.id, account]));
      const headers = ["account_name", "currency", "transaction_type", "amount", "category", "description", "transaction_date"];
      const rows = transactions.filter(item => item.transaction_type !== "transfer").map(item => ({
        account_name: accountById.get(item.account_id)?.name ?? "",
        currency: accountById.get(item.account_id)?.currency ?? "",
        transaction_type: item.transaction_type, amount: Number(item.amount).toFixed(2),
        category: item.category ?? "", description: item.description ?? "",
        transaction_date: item.transaction_date,
      }));
      const csv = "\uFEFF" + [headers.join(","), ...rows.map(row => headers.map(key => csvEscape(row[key as keyof typeof row])).join(","))].join("\r\n");
      download("budgetnest-transactions-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
      setNotice("Transaction CSV exported.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to export transactions."); }
  }

  async function importTransactions(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setImporting(true); setError(""); setNotice("");
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Choose a CSV file smaller than 5 MB.");
      const parsed = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (parsed.length < 2) throw new Error("The CSV does not contain transaction rows.");
      const headers = parsed[0].map(value => value.trim().toLowerCase());
      const required = ["account_name", "currency", "transaction_type", "amount", "category", "description", "transaction_date"];
      const missing = required.filter(key => !headers.includes(key));
      if (missing.length) throw new Error("Missing CSV columns: " + missing.join(", "));
      if (parsed.length > 5001) throw new Error("Import is limited to 5,000 rows.");
      const column = (row: string[], key: string) => row[headers.indexOf(key)]?.trim() ?? "";
      const accounts = await listLocalAccounts();
      const existing = await listLocalTransactions();
      const candidates = parsed.slice(1).map((row, index) => {
        const accountName = column(row, "account_name");
        const accountCurrency = column(row, "currency").toUpperCase();
        const accountMatches = accounts.filter(item => item.name.trim().toLowerCase() === accountName.toLowerCase() && item.currency.toUpperCase() === accountCurrency && !item.is_archived);
        const account = accountMatches[0]!;
        const type = column(row, "transaction_type").toLowerCase();
        const amount = Number(column(row, "amount"));
        const date = validDate(column(row, "transaction_date"));
        if (accountMatches.length !== 1) throw new Error("CSV row " + (index + 2) + ": expected exactly one active account matching " + accountName + " (" + accountCurrency + ").");
        if (type !== "income" && type !== "expense") throw new Error("CSV row " + (index + 2) + ": only income and expense rows can be imported; paired transfers must be recreated in BudgetNest.");
        if (!Number.isFinite(amount) || amount <= 0) throw new Error("CSV row " + (index + 2) + ": amount must be greater than zero.");
        if (!date) throw new Error("CSV row " + (index + 2) + ": invalid transaction date.");
        return { account_id: account.id, transaction_type: type as "income" | "expense" | "transfer", amount, category: column(row, "category") || null, description: column(row, "description") || null, transaction_date: date, transfer_group_id: null, transfer_direction: null as "in" | "out" | null };
      });
      const seen = new Set(existing.map(item => JSON.stringify([
        item.account_id, item.transaction_type, Number(item.amount), item.transaction_date, item.category, item.description,
      ])));
      const unique = candidates.filter(candidate => {
        const key = JSON.stringify([
          candidate.account_id, candidate.transaction_type, candidate.amount, candidate.transaction_date,
          candidate.category, candidate.description,
        ]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      const db = getLocalDatabase();
      await db.transaction("rw", db.transactions, async () => {
        for (const item of unique) await saveLocalTransaction(item, false);
      });
      await recordLocalActivity("data.transactions_imported", "transaction", "csv-import", { imported: unique.length, skipped_duplicates: candidates.length - unique.length, source_file: file.name });
      setNotice("Imported " + unique.length + " transaction(s); skipped " + (candidates.length - unique.length) + " duplicate(s).");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to import transactions."); }
    finally { setImporting(false); }
  }

  return (
    <Stack spacing={3}>
      <Box className="budgetnest-page-header">
        <Typography variant="h4" fontWeight={700} letterSpacing={-0.8}>Settings</Typography>
        <Typography color="text.secondary" sx={{ mt: 0.7 }}>Manage preferences and data stored on this device.</Typography>
      </Box>
      {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
      {notice && <Alert severity="success" onClose={() => setNotice("")}>{notice}</Alert>}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(2, minmax(0, 1fr))" },
          gap: 3,
          alignItems: "stretch",
        }}
      >
              <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={1.2} alignItems="center">
                    <SettingsRounded color="primary" />
                    <Typography variant="h6" fontWeight={700}>General preferences</Typography>
                  </Stack>
                  <TextField select label="Default currency" value={currency} onChange={event => void saveCurrency(event.target.value)} disabled={loading || saving} helperText="Used as the default currency when creating new accounts. Existing account currencies are not changed." sx={{ maxWidth: 420 }}>
                    {currencies.map(item => <MenuItem key={item.code} value={item.code}>{item.code} — {item.name}</MenuItem>)}
                  </TextField>
                  {loading && <CircularProgress size={20} />}
                </Stack>
              </Paper>
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={1.2} alignItems="center">
                    <PaletteRounded color="primary" />
                    <Typography variant="h6" fontWeight={700}>Appearance</Typography>
                  </Stack>
                  <Typography variant="body2" color="text.secondary">Choose how BudgetNest looks on this device.</Typography>
                  <ToggleButtonGroup exclusive value={preference} onChange={(_, value) => { if (value) setPreference(value); }} size="small" sx={{ alignSelf: "flex-start", flexWrap: "wrap" }}>
                    <ToggleButton value="light">Light</ToggleButton>
                    <ToggleButton value="dark">Dark</ToggleButton>
                    <ToggleButton value="system">System</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
              </Paper>
      </Box>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
        <Stack spacing={2}>
          <Box>
            <Typography variant="h6" fontWeight={700}>Transaction data</Typography>
            <Typography variant="body2" color="text.secondary">Import or export income and expense records as CSV. Imported rows are validated and duplicates are skipped. Transfers are excluded so their paired account movements remain intact.</Typography>
          </Box>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2}>
            <Button variant="outlined" startIcon={<DownloadRounded />} onClick={() => void exportTransactions()}>Export transactions</Button>
            <Button variant="contained" component="label" startIcon={importing ? <CircularProgress size={16} color="inherit" /> : <FileUploadRounded />} disabled={importing}>
              {importing ? "Importing…" : "Import CSV"}
              <input hidden type="file" accept=".csv,text/csv" onChange={event => void importTransactions(event)} />
            </Button>
          </Stack>
        </Stack>
      </Paper>
      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, borderRadius: 1.5 }}>
        <Stack spacing={2}>
          <Box>
            <Stack direction="row" spacing={1.2} alignItems="center">
              <BackupRounded color="primary" />
              <Typography variant="h6" fontWeight={700}>Full local backup</Typography>
            </Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.8 }}>
              Export all supported BudgetNest financial collections into one versioned JSON snapshot. This includes accounts, transactions, budgets, goals and contributions, recurring rules, subscriptions and payments, loans and repayments, activity history, and app preferences. It does not include login credentials or Google authorization tokens.
            </Typography>
            <Alert severity="warning">
              Portable JSON backups, including the portable Google Drive backup, are not encrypted. Anyone with access to a backup file can read your financial records. Store backups securely and delete unnecessary copies. The existing encrypted Web Drive sync backup remains a separate option.
            </Alert>
          </Box>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.2}>
            <Button variant="contained" startIcon={exportingBackup ? <CircularProgress size={16} color="inherit" /> : <BackupRounded />} onClick={() => void exportFullBackup()} disabled={exportingBackup || importingBackup}>
              {exportingBackup ? "Preparing backup…" : "Export complete backup"}
            </Button>
            <Button variant="outlined" component="label" startIcon={importingBackup ? <CircularProgress size={16} color="inherit" /> : <FileUploadRounded />} disabled={exportingBackup || importingBackup}>
              {importingBackup ? "Importing…" : "Import backup to empty device"}
              <input hidden type="file" accept=".json,application/json" onChange={chooseFullBackup} />
            </Button>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {Object.values(recordCounts).reduce((sum, count) => sum + count, 0).toLocaleString()} local records across {Object.keys(recordCounts).length} local collections. Export is read-only and does not change data on this device.
          </Typography>
        </Stack>
      </Paper>
      <Dialog
        open={Boolean(pendingBackupFile)}
        onClose={() => {
          if (!importingBackup) setPendingBackupFile(null);
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle fontWeight={700}>Import BudgetNest backup?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary">
            {pendingBackupFile
              ? `You selected “${pendingBackupFile.name}”. BudgetNest will validate the file and restore it only to an empty local workspace.`
              : ""}
          </Typography>
          <Alert severity="warning" sx={{ mt: 2 }}>
            This is a data restore operation. Do not continue if this browser already contains financial records you want to keep.
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            color="inherit"
            onClick={() => setPendingBackupFile(null)}
            disabled={importingBackup}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void importFullBackup()}
            disabled={importingBackup || !pendingBackupFile}
            startIcon={importingBackup ? <CircularProgress size={16} color="inherit" /> : <BackupRounded />}
          >
            {importingBackup ? "Restoring…" : "Restore backup"}
          </Button>
        </DialogActions>
      </Dialog>
      <GoogleDriveSyncManager />
      <Alert severity="info">BudgetNest stores financial data locally in this browser. Drive can store either the existing encrypted Web sync backup or an unencrypted portable JSON backup. Drive is storage, not a live financial database.</Alert>
    </Stack>
  );
}
