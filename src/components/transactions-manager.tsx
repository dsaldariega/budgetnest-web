"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  AddRounded,
  ArrowDownwardRounded,
  ArrowUpwardRounded,
  CompareArrowsRounded,
  DeleteOutlineRounded,
  DownloadRounded,
  UploadFileRounded,
  FileDownloadRounded,
  EditOutlined,
  FilterAltOffRounded,
  MoreHorizRounded,
  RefreshRounded,
  SearchRounded,
  SwapHorizRounded,
} from "@mui/icons-material";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  Menu,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { listLocalAccounts, listLocalTransactions, saveLocalTransaction, saveLocalTransfer, updateLocalTransaction, removeLocalTransaction, recordLocalActivity } from "@/database";
import { parseTransactionsCsv, serializeTransactionsCsv, type TransactionCsvRow } from "@/sync/transaction-csv";
import { SuccessToast } from "@/components/success-toast";

type TransactionType = "income" | "expense" | "transfer";
type TransferDirection = "in" | "out";
type Account = {
  id: string;
  name: string;
  currency: string;
  opening_balance: number;
  is_archived: boolean;
};
type Transaction = {
  id: string;
  user_id: string;
  account_id: string;
  transaction_type: TransactionType;
  amount: number;
  category: string | null;
  description: string | null;
  transaction_date: string;
  transfer_group_id: string | null;
  transfer_direction: TransferDirection | null;
  created_at: string;
};
type FormValue = {
  transaction_type: TransactionType;
  account_id: string;
  destination_account_id: string;
  amount: string;
  category: string;
  description: string;
  transaction_date: string;
};
const categories: Record<"income" | "expense", string[]> = {
  income: [
    "Salary",
    "Business",
    "Freelance",
    "Investment",
    "Gift",
    "Other income",
  ],
  expense: [
    "Food & dining",
    "Groceries",
    "Transportation",
    "Housing",
    "Bills & utilities",
    "Shopping",
    "Health",
    "Education",
    "Entertainment",
    "Travel",
    "Personal care",
    "Family",
    "Other expense",
  ],
};
const todayLocal = () => {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
};
const blankForm = (): FormValue => ({
  transaction_type: "expense",
  account_id: "",
  destination_account_id: "",
  amount: "",
  category: "Food & dining",
  description: "",
  transaction_date: todayLocal(),
});
function money(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return (
      currency +
      " " +
      amount.toLocaleString("en-PH", { maximumFractionDigits: 2 })
    );
  }
}
function dateLabel(value: string) {
  return new Date(value + "T00:00:00").toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
function downloadCsvFile(filename: string, rows: TransactionCsvRow[]) {
  const blob = new Blob([serializeTransactionsCsv(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function TransactionDialog({
  open,
  accounts,
  initial,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  accounts: Account[];
  initial: FormValue;
  saving: boolean;
  onClose: () => void;
  onSave: (value: FormValue) => void;
}) {
  const [form, setForm] = useState(initial);
  const [formError, setFormError] = useState("");
  const availableDestinations = accounts.filter(
    (a) => a.id !== form.account_id,
  );
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.transaction_date)
      return setFormError("Choose a transaction date.");
    if (!form.account_id)
      return setFormError("Choose an account for this transaction.");
    if (!Number.isFinite(amount) || amount <= 0)
      return setFormError("Enter an amount greater than zero.");
    if (form.transaction_type === "transfer" && !form.destination_account_id)
      return setFormError("Choose a destination account.");
    if (
      form.transaction_type === "transfer" &&
      form.account_id === form.destination_account_id
    )
      return setFormError("Source and destination accounts must be different.");
    if (form.transaction_type !== "transfer" && !form.category.trim())
      return setFormError("Choose a category.");
    onSave({
      ...form,
      amount: String(amount),
      category:
        form.transaction_type === "transfer" ? "" : form.category.trim(),
      description: form.description.trim(),
    });
  }
  return (
    <Dialog
      scroll="paper"
      open={open}
      onClose={saving ? undefined : onClose}
      fullWidth
      maxWidth="sm"
    >
      <Box
        component="form"
        onSubmit={submit}
        sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          {initial.account_id ? "Edit transaction" : "Add a transaction"}
        </DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" variant="body2" sx={{ mb: 2 }}>
            Record money moving into, out of, or between your accounts.
          </Typography>
          <Stack spacing={2}>
            <FormControl fullWidth>
              <InputLabel id="transaction-type-label">
                Transaction type
              </InputLabel>
              <Select
                labelId="transaction-type-label"
                label="Transaction type"
                value={form.transaction_type}
                onChange={(e) =>
                  setForm((v) => ({
                    ...v,
                    transaction_type: e.target.value as TransactionType,
                    category:
                      e.target.value === "income" ? "Salary" : "Food & dining",
                  }))
                }
              >
                <MenuItem value="expense">Expense</MenuItem>
                <MenuItem value="income">Income</MenuItem>
                <MenuItem value="transfer">Transfer</MenuItem>
              </Select>
            </FormControl>
            <TextField
              select
              label={
                form.transaction_type === "transfer"
                  ? "From account"
                  : "Account"
              }
              value={form.account_id}
              onChange={(e) =>
                setForm((v) => ({
                  ...v,
                  account_id: e.target.value,
                  destination_account_id:
                    v.destination_account_id === e.target.value
                      ? ""
                      : v.destination_account_id,
                }))
              }
              fullWidth
            >
              {accounts.map((a) => (
                <MenuItem key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </MenuItem>
              ))}
            </TextField>
            {form.transaction_type === "transfer" && (
              <TextField
                select
                label="To account"
                value={form.destination_account_id}
                onChange={(e) =>
                  setForm((v) => ({
                    ...v,
                    destination_account_id: e.target.value,
                  }))
                }
                fullWidth
              >
                {availableDestinations.map((a) => (
                  <MenuItem key={a.id} value={a.id}>
                    {a.name} · {a.currency}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label="Amount"
              type="number"
              value={form.amount}
              onChange={(e) =>
                setForm((v) => ({ ...v, amount: e.target.value }))
              }
              fullWidth
              required
              inputProps={{ min: "0.01", step: "any" }}
              
            />
            {form.transaction_type !== "transfer" && (
              <TextField
                select
                label="Category"
                value={form.category}
                onChange={(e) =>
                  setForm((v) => ({ ...v, category: e.target.value }))
                }
                fullWidth
              >
                {categories[form.transaction_type].map((c) => (
                  <MenuItem key={c} value={c}>
                    {c}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label="Date"
              type="date"
              value={form.transaction_date}
              onChange={(e) =>
                setForm((v) => ({ ...v, transaction_date: e.target.value }))
              }
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              label="Description (optional)"
              placeholder="Add a note..."
              value={form.description}
              onChange={(e) =>
                setForm((v) => ({ ...v, description: e.target.value }))
              }
              fullWidth
              multiline
              minRows={2}
              inputProps={{ maxLength: 240 }}
            />
            {form.transaction_type === "transfer" && (
              <Alert severity="info">
                Transfers are recorded as a matching outflow and inflow. Both
                accounts must use the same currency.
              </Alert>
            )}
            {formError && <Alert severity="error">{formError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="inherit" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              "Save transaction"
            )}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export function TransactionsManager() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [form, setForm] = useState<FormValue>(blankForm());
  const [menu, setMenu] = useState<{
    element: HTMLElement;
    transaction: Transaction;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [monthFilter, setMonthFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(100);
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<TransactionCsvRow[]>([]);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importName, setImportName] = useState("");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadController = useRef<AbortController | null>(null);

  const loadData = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const { signal } = controller;
    try {
      if (signal.aborted) return;
      const [localAccounts, localTransactions] = await Promise.all([listLocalAccounts(), listLocalTransactions()]);
      if (signal.aborted) return;
      setError("");
      setAccounts(localAccounts.map((a) => ({ ...a, created_at: a.createdAt })) as Account[]);
      setTransactions(localTransactions.filter((t) => !t.id.startsWith("loan-") && !t.id.startsWith("loan-payment-") && !t.id.startsWith("subscription-payment-") && !t.id.startsWith("goal-contribution-") && !t.id.startsWith("recurring-")).map((t) => ({ ...t, created_at: t.createdAt, user_id: "local" })) as Transaction[]);
    } catch (loadError) {
      if (!signal.aborted) setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load transactions.",
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadData(); });
    return () => { active = false; loadController.current?.abort(); };
  }, [loadData]);

  function openCreate() {
    setEditing(null);
    const first = accounts.find((a) => !a.is_archived);
    setForm({ ...blankForm(), account_id: first?.id ?? "" });
    setDialogOpen(true);
  }
  function openEdit(item: Transaction) {
    if (item.transaction_type === "transfer") {
      setNotice(
        "To change a transfer, delete it and create it again so both sides stay matched.",
      );
      setMenu(null);
      return;
    }
    setEditing(item);
    setForm({
      transaction_type: item.transaction_type,
      account_id: item.account_id,
      destination_account_id: "",
      amount: String(item.amount),
      category: item.category ?? "",
      description: item.description ?? "",
      transaction_date: item.transaction_date,
    });
    setMenu(null);
    setDialogOpen(true);
  }
  async function saveTransaction(value: FormValue) {
    setSaving(true);
    setError("");
    setNotice("");
    const source = accounts.find((a) => a.id === value.account_id);
    const destination = accounts.find(
      (a) => a.id === value.destination_account_id,
    );
    if (!source || source.is_archived) {
      setError("Choose an active account.");
      setSaving(false);
      return;
    }
    if (
      value.transaction_type === "transfer" &&
      (!destination || destination.is_archived)
    ) {
      setError("Choose an active destination account.");
      setSaving(false);
      return;
    }
    if (
      value.transaction_type === "transfer" &&
      source.currency !== destination?.currency
    ) {
      setError(
        "Transfers between different currencies are not supported yet. Use accounts with the same currency.",
      );
      setSaving(false);
      return;
    }

    const common = {
      account_id: source.id,
      amount: Number(value.amount),
      description: value.description || null,
      transaction_date: value.transaction_date,
    };

    try {
      if (editing) {
        await updateLocalTransaction(editing.id, { ...common, transaction_type: value.transaction_type, category: value.category });
      } else if (value.transaction_type === "transfer") {
        await saveLocalTransfer({ ...common, transaction_type: "transfer", category: null, destinationAccountId: destination!.id });
      } else {
        await saveLocalTransaction({ ...common, transaction_type: value.transaction_type, category: value.category, transfer_group_id: null, transfer_direction: null });
      }

      setDialogOpen(false);
      setNotice(editing ? "Transaction updated." : "Transaction added.");
      await loadData();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save transaction.",
      );
    } finally {
      setSaving(false);
    }
  }
  async function deleteTransaction() {
    if (!deleteTarget) return;
    setSaving(true);
    setError("");
    try {
      await removeLocalTransaction(deleteTarget.id);
      setDeleteTarget(null);
      setNotice(
        deleteTarget.transfer_group_id
          ? "Transfer deleted from both accounts."
          : "Transaction deleted.",
      );
      await loadData();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete transaction.",
      );
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  }

  function exportTransactions() {
    const visibleIds = new Set(filtered.map(item => item.id));
    const selected = transactions.filter(item => visibleIds.has(item.id));
    const transferGroups = new Set(selected.filter(item => item.transfer_group_id).map(item => item.transfer_group_id));
    const exportRows = transactions.filter(item =>
      visibleIds.has(item.id) || Boolean(item.transfer_group_id && transferGroups.has(item.transfer_group_id))
    );
    const csvRows: TransactionCsvRow[] = exportRows.map(item => ({
      id: item.id,
      account_id: item.account_id,
      transaction_type: item.transaction_type,
      amount: Number(item.amount),
      category: item.category,
      description: item.description,
      transaction_date: item.transaction_date,
      transfer_group_id: item.transfer_group_id,
      transfer_direction: item.transfer_direction,
    }));
    downloadCsvFile(`budgetnest-transactions-${todayLocal()}.csv`, csvRows);
    setNotice(`Exported ${csvRows.length} transaction entries.`);
  }

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = parseTransactionsCsv(await file.text());
      const activeAccountIds = new Set(accounts.filter(account => !account.is_archived).map(account => account.id));
      const accountErrors = parsed.rows
        .filter(row => !activeAccountIds.has(row.account_id))
        .map(row => `Transaction ${row.id}: its account is missing or inactive on this device.`);
      const unavailableAccountIds = new Set(parsed.rows.filter(row => !activeAccountIds.has(row.account_id)).map(row => row.id));
      const grouped = new Map<string, TransactionCsvRow[]>();
      parsed.rows.filter(row => row.transaction_type === "transfer").forEach(row => {
        const group = row.transfer_group_id!;
        grouped.set(group, [...(grouped.get(group) ?? []), row]);
      });
      const invalidTransferGroups = new Set<string>();
      const transferErrors = Array.from(grouped, ([group, rows]) => {
        const outgoing = rows.filter(row => row.transfer_direction === "out");
        const incoming = rows.filter(row => row.transfer_direction === "in");
        const source = accounts.find(account => account.id === outgoing[0]?.account_id);
        const destination = accounts.find(account => account.id === incoming[0]?.account_id);
        const validPair = rows.length === 2 && outgoing.length === 1 && incoming.length === 1 &&
          outgoing[0].amount === incoming[0].amount &&
          outgoing[0].transaction_date === incoming[0].transaction_date &&
          outgoing[0].account_id !== incoming[0].account_id &&
          source?.currency === destination?.currency &&
          !source?.is_archived && !destination?.is_archived;
        if (!validPair) invalidTransferGroups.add(group);
        return validPair ? null : `Transfer group ${group}: both matching entries must be present and use active, same-currency accounts.`;
      }).filter((message): message is string => Boolean(message));
      const existing = await listLocalTransactions();
      const existingIds = new Set(existing.map(row => row.id));
      const signature = (row: TransactionCsvRow | (typeof existing)[number]) =>
        [row.account_id, row.transaction_type, row.amount, row.category ?? "", row.description ?? "", row.transaction_date, row.transfer_direction ?? ""].join("|");
      const signatures = new Set(existing.filter(row => !row.deletedAt).map(signature));
      const duplicateRows = parsed.rows.filter(row =>
        existingIds.has(row.id) || signatures.has(signature(row))
      );
      const duplicateIds = new Set(duplicateRows.map(row => row.id));
      const duplicateTransferGroups = new Set(duplicateRows.filter(row => row.transfer_group_id).map(row => row.transfer_group_id));
      const filteredRows = parsed.rows.filter(row =>
        !unavailableAccountIds.has(row.id) &&
        !duplicateIds.has(row.id) &&
        !(row.transfer_group_id && (duplicateTransferGroups.has(row.transfer_group_id) || invalidTransferGroups.has(row.transfer_group_id)))
      );
      setImportRows(filteredRows);
      setImportErrors([...parsed.errors, ...accountErrors, ...transferErrors]);
      setImportName(file.name);
      setImportOpen(true);
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : "Unable to read this CSV file.");
    }
  }

  async function confirmImport() {
    setImporting(true);
    setError("");
    try {
      const transfers = new Map<string, TransactionCsvRow[]>();
      const ordinary = importRows.filter(row => row.transaction_type !== "transfer");
      importRows.filter(row => row.transaction_type === "transfer").forEach(row => {
        const group = row.transfer_group_id!;
        transfers.set(group, [...(transfers.get(group) ?? []), row]);
      });
      let imported = 0;
      for (const row of ordinary) {
        await saveLocalTransaction({
          account_id: row.account_id,
          transaction_type: row.transaction_type as "income" | "expense",
          amount: row.amount,
          category: row.category!,
          description: row.description,
          transaction_date: row.transaction_date,
          transfer_group_id: null,
          transfer_direction: null,
        }, false);
        imported += 1;
      }
      for (const rows of transfers.values()) {
        const outgoing = rows.find(row => row.transfer_direction === "out")!;
        const incoming = rows.find(row => row.transfer_direction === "in")!;
        await saveLocalTransfer({
          account_id: outgoing.account_id,
          destinationAccountId: incoming.account_id,
          transaction_type: "transfer",
          amount: outgoing.amount,
          category: null,
          description: outgoing.description,
          transaction_date: outgoing.transaction_date,
        }, false);
        imported += 2;
      }
      await recordLocalActivity("data.transactions_imported", "transaction", crypto.randomUUID(), {
        imported_count: imported,
        ordinary_count: ordinary.length,
        transfer_groups: transfers.size,
        source: "CSV",
      });
      setImportOpen(false);
      setImportRows([]);
      setImportErrors([]);
      setNotice(`Imported ${imported} transaction entries.`);
      await loadData();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Unable to import transactions.");
    } finally {
      setImporting(false);
    }
  }

  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts],
  );
  const activeAccounts = accounts.filter((a) => !a.is_archived);
  const filtered = transactions.filter((t) => {
    const account = accountById.get(t.account_id);
    const text = [t.category, t.description, account?.name]
      .join(" ")
      .toLowerCase();
    return (
      (typeFilter === "all" || t.transaction_type === typeFilter) &&
      (accountFilter === "all" || t.account_id === accountFilter) &&
      (monthFilter === "all" ||
        t.transaction_date.slice(0, 7) === monthFilter) &&
      (!search || text.includes(search.toLowerCase()))
    );
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const paginatedFiltered = filtered.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
  const months = Array.from(
    new Set(transactions.map((t) => t.transaction_date.slice(0, 7))),
  )
    .sort()
    .reverse();
  const monthStart = todayLocal().slice(0, 7);
  const currentMonth = transactions.filter(
    (t) => t.transaction_date.slice(0, 7) === monthStart,
  );
  const totalByCurrency = (
    items: Transaction[],
    type: "income" | "expense",
  ) => {
    const totals = new Map<string, number>();
    items
      .filter((t) => t.transaction_type === type)
      .forEach((t) => {
        const currency = accountById.get(t.account_id)?.currency ?? "PHP";
        totals.set(currency, (totals.get(currency) ?? 0) + Number(t.amount));
      });
    return (
      Array.from(totals, ([currency, amount]) => money(amount, currency)).join(
        " · ",
      ) || "—"
    );
  };
  const balanceFor = (account: Account) =>
    Number(account.opening_balance) +
    transactions
      .filter((t) => t.account_id === account.id)
      .reduce((sum, t) => {
        if (
          t.transaction_type === "income" ||
          (t.transaction_type === "transfer" && t.transfer_direction === "in")
        )
          return sum + Number(t.amount);
        return sum - Number(t.amount);
      }, 0);
  const monthsLabel = (m: string) =>
    new Date(m + "-01T00:00:00").toLocaleDateString("en-PH", {
      month: "long",
      year: "numeric",
    });

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        alignItems={{ xs: "stretch", sm: "center" }}
        justifyContent="space-between"
        spacing={2}
       className="budgetnest-page-header">
        <Box>
          <Typography variant="h4" fontWeight={700} letterSpacing={-0.8}>
            Transactions
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.7 }}>
            Track every peso coming in, going out, or moving between accounts.
          </Typography>
        </Box>
        <Button
          variant="contained"
          color="primary"
          startIcon={<AddRounded />}
          onClick={openCreate}
          disabled={activeAccounts.length === 0}
          sx={{
            bgcolor: "primary.main",
            color: "primary.contrastText",
            "&:hover": { bgcolor: "primary.dark" },
            "&.Mui-disabled": {
              bgcolor: "action.disabledBackground",
              color: "action.disabled",
            },
          }}
        >
          Add transaction
        </Button>
      </Stack>
      {error && (
        <Alert severity="error" onClose={() => setError("")}>
          {error}
        </Alert>
      )}
      <SuccessToast message={notice} onClose={() => setNotice("")} />
      {activeAccounts.length === 0 && !loading && (
        <Alert
          severity="info"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => router.push("/accounts")}
            >
              Go to accounts
            </Button>
          }
        >
          Add an active account before recording transactions.
        </Alert>
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(3,minmax(0,1fr))" },
          gap: 2,
        }}
      >
        <Paper variant="outlined" sx={{ p: 2.3, borderRadius: 1.5 }}>
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Avatar sx={{ bgcolor: "success.light", color: "success.dark" }}>
              <ArrowDownwardRounded />
            </Avatar>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Income this month
              </Typography>
              <Typography variant="h6" fontWeight={700}>
                {totalByCurrency(currentMonth, "income")}
              </Typography>
            </Box>
          </Stack>
        </Paper>
        <Paper variant="outlined" sx={{ p: 2.3, borderRadius: 1.5 }}>
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Avatar sx={{ bgcolor: "error.light", color: "error.dark" }}>
              <ArrowUpwardRounded />
            </Avatar>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Expenses this month
              </Typography>
              <Typography variant="h6" fontWeight={700}>
                {totalByCurrency(currentMonth, "expense")}
              </Typography>
            </Box>
          </Stack>
        </Paper>
        <Paper variant="outlined" sx={{ p: 2.3, borderRadius: 1.5 }}>
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Avatar sx={{ bgcolor: "action.hover", color: "primary.main" }}>
              <CompareArrowsRounded />
            </Avatar>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Transactions this month
              </Typography>
              <Typography variant="h6" fontWeight={700}>
                {
                  currentMonth.filter((t) => t.transfer_direction !== "in")
                    .length
                }
              </Typography>
            </Box>
          </Stack>
        </Paper>
      </Box>
      {activeAccounts.length > 0 && (
        <Box>
          <Typography variant="h6" fontWeight={700} sx={{ mb: 1.5 }}>
            Account balances
          </Typography>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                sm: "repeat(2,minmax(0,1fr))",
                xl: "repeat(3,minmax(0,1fr))",
              },
              gap: 1.5,
            }}
          >
            {activeAccounts.map((a) => (
              <Paper
                key={a.id}
                variant="outlined"
                sx={{ p: 2, borderRadius: 1.5 }}
              >
                <Typography variant="body2" color="text.secondary">
                  {a.name}
                </Typography>
                <Typography variant="h6" fontWeight={700} sx={{ mt: 0.5 }}>
                  {money(balanceFor(a), a.currency)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Starting balance + transactions
                </Typography>
              </Paper>
            ))}
          </Box>
        </Box>
      )}
      <Stack spacing={1.5}>
        <Stack
          direction={{ xs: "column", xl: "row" }}
          alignItems={{ xs: "stretch", xl: "center" }}
          justifyContent="space-between"
          spacing={1.5}
        >
          <Box>
            <Typography variant="h6" fontWeight={700}>
              Transaction history
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {filtered.length} records
            </Typography>
          </Box>
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            flexWrap="wrap"
            alignItems="center"
            sx={{
              minWidth: 0,
              flex: { xs: "1 1 auto", xl: "0 1 auto" },
              "& > .MuiFormControl-root, & > .MuiTextField-root": {
                flex: { xs: "1 1 100%", sm: "0 1 auto" },
                minWidth: { xs: "100%", sm: 125 },
              },
            }}
          >
            <TextField
              size="small"
              placeholder="Search transactions"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded fontSize="small" />
                  </InputAdornment>
                ),
              }}
              sx={{ minWidth: { sm: 220 }, flex: { sm: "1 1 220px" } }}
            />
            <TextField
              select
              size="small"
              label="Type"
              value={typeFilter}
              onChange={(e) => { setTypeFilter(e.target.value); setPage(0); }}
              sx={{ minWidth: { sm: 125 } }}
            >
              <MenuItem value="all">All types</MenuItem>
              <MenuItem value="income">Income</MenuItem>
              <MenuItem value="expense">Expense</MenuItem>
              <MenuItem value="transfer">Transfer</MenuItem>
            </TextField>
            <TextField
              select
              size="small"
              label="Account"
              value={accountFilter}
              onChange={(e) => { setAccountFilter(e.target.value); setPage(0); }}
              sx={{ minWidth: { sm: 150 } }}
            >
              <MenuItem value="all">All accounts</MenuItem>
              {accounts.map((a) => (
                <MenuItem key={a.id} value={a.id}>
                  {a.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Month"
              value={monthFilter}
              onChange={(e) => { setMonthFilter(e.target.value); setPage(0); }}
              sx={{ minWidth: { sm: 145 } }}
            >
              <MenuItem value="all">All time</MenuItem>
              {months.map((m) => (
                <MenuItem key={m} value={m}>
                  {monthsLabel(m)}
                </MenuItem>
              ))}
            </TextField>
            <Stack direction="row" spacing={0.5} alignItems="center">
              <Tooltip title="Clear filters">
                <span>
                  <IconButton
                    onClick={() => {
                      setSearch("");
                      setTypeFilter("all");
                      setAccountFilter("all");
                      setMonthFilter("all");
                      setPage(0);
                    }}
                    disabled={!search && typeFilter === "all" && accountFilter === "all" && monthFilter === "all"}
                    aria-label="Clear transaction filters"
                  >
                    <FilterAltOffRounded />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Refresh">
                <span>
                  <IconButton onClick={() => void loadData()} disabled={loading}>
                    <RefreshRounded />
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>
          </Stack>
        </Stack>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          flexWrap="wrap"
          justifyContent="flex-end"
          alignItems="center"
        >
          <Button size="small" variant="outlined" startIcon={<DownloadRounded />} onClick={exportTransactions} disabled={filtered.length === 0} sx={{ minHeight: 40 }}>
            Export CSV
          </Button>
          <Button size="small" variant="outlined" startIcon={<UploadFileRounded />} onClick={() => fileInputRef.current?.click()} disabled={loading || accounts.length === 0} sx={{ minHeight: 40 }}>
            Import CSV
          </Button>
          <Button size="small" color="inherit" variant="text" startIcon={<FileDownloadRounded />} onClick={() => downloadCsvFile("budgetnest-transactions-template.csv", [])} sx={{ minHeight: 40 }}>
            Download template
          </Button>
          <Button size="small" color="inherit" variant="text" startIcon={<FileDownloadRounded />} disabled={activeAccounts.length === 0} onClick={() => {
            const account = activeAccounts[0];
            const sampleCount = 1500;
            const expenseCategories = [
              "Food & dining", "Groceries", "Transportation", "Housing",
              "Bills & utilities", "Shopping", "Health", "Education",
              "Entertainment", "Travel", "Personal care", "Family", "Other expense",
            ];
            const incomeCategories = [
              "Salary", "Business", "Freelance", "Investment", "Gift", "Other income",
            ];
            const expenseDescriptions = [
              "Lunch", "Weekly groceries", "Fuel", "Electricity bill",
              "Online purchase", "Pharmacy", "Internet bill", "Household supplies",
              "Transport fare", "Dining out", "School expenses", "Monthly rent",
              "Streaming subscription", "Medical checkup", "Personal purchase",
            ];
            const incomeDescriptions = [
              "Monthly salary", "Freelance project", "Business revenue",
              "Cashback", "Investment return", "Side income", "Gift received",
            ];
            const today = new Date();
            const seed = (value: number) => {
              const x = Math.sin(value * 127.1 + 311.7) * 43758.5453;
              return x - Math.floor(x);
            };
            const sampleRows: TransactionCsvRow[] = Array.from(
              { length: sampleCount },
              (_, index) => {
                const isIncome = seed(index + 1) < 0.22;
                const categoryList = isIncome ? incomeCategories : expenseCategories;
                const descriptionList = isIncome ? incomeDescriptions : expenseDescriptions;
                const dayOffset = Math.floor(seed(index + 101) * 365);
                const transactionDate = new Date(today);
                transactionDate.setDate(today.getDate() - dayOffset);
                const transactionType = isIncome ? "income" : "expense";
                const amount = isIncome
                  ? Math.round((700 + seed(index + 201) * 64000) * 100) / 100
                  : Math.round((35 + seed(index + 201) * 12500) * 100) / 100;
                return {
                  id: crypto.randomUUID(),
                  account_id: account.id,
                  transaction_type: transactionType,
                  amount,
                  category: categoryList[Math.floor(seed(index + 301) * categoryList.length)],
                  description: descriptionList[Math.floor(seed(index + 401) * descriptionList.length)],
                  transaction_date: [
                    transactionDate.getFullYear(),
                    String(transactionDate.getMonth() + 1).padStart(2, "0"),
                    String(transactionDate.getDate()).padStart(2, "0"),
                  ].join("-"),
                  transfer_group_id: null,
                  transfer_direction: null,
                };
              },
            );
            downloadCsvFile("budgetnest-transactions-sample-1500.csv", sampleRows);
            setNotice(`Generated ${sampleRows.length.toLocaleString()} sample transactions for your ${account.name} account. Review the CSV before importing.`);
          }} sx={{ minHeight: 40 }}>
            Sample CSV (1,500)
          </Button>
          <input ref={fileInputRef} type="file" accept=".csv,text/csv" hidden onChange={handleImportFile} />
        </Stack>
      </Stack>
      {loading ? (
        <Paper
          sx={{
            minHeight: 220,
            display: "grid",
            placeItems: "center",
            borderRadius: 1.5,
          }}
        >
          <CircularProgress size={28} />
        </Paper>
      ) : filtered.length === 0 ? (
        <Paper
          variant="outlined"
          sx={{
            p: { xs: 3, md: 5 },
            minHeight: 240,
            display: "grid",
            placeItems: "center",
            textAlign: "center",
            borderRadius: 1.5,
          }}
        >
          <Stack alignItems="center" spacing={1.2} sx={{ maxWidth: 390 }}>
            <Avatar
              variant="rounded"
              sx={{
                width: 58,
                height: 58,
                bgcolor: "action.hover",
                color: "text.secondary",
              }}
            >
              <SwapHorizRounded fontSize="large" />
            </Avatar>
            <Typography variant="h6">
              {transactions.length
                ? "No matching transactions"
                : "Your money story starts here"}
            </Typography>
            <Typography color="text.secondary" variant="body2">
              {transactions.length
                ? "Try changing or clearing your filters."
                : activeAccounts.length
                  ? "Record your first income, expense, or transfer to see your account balances update."
                  : "Add an active account first, then record your first transaction."}
            </Typography>
            {!transactions.length && activeAccounts.length > 0 && (
              <Button
                variant="contained"
                color="primary"
                startIcon={<AddRounded />}
                onClick={openCreate}
                sx={{
                  mt: 1,
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  "&:hover": { bgcolor: "primary.dark" },
                }}
              >
                Add your first transaction
              </Button>
            )}
            {!transactions.length && activeAccounts.length === 0 && (
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
                Create an account from the Accounts screen to get started.
              </Typography>
            )}
          </Stack>
        </Paper>
      ) : (
        <>
          <Box sx={{ display: { xs: "grid", sm: "none" }, gap: 1.25 }}>
            {paginatedFiltered.map((t) => {
              const account = accountById.get(t.account_id);
              const isTransfer = t.transaction_type === "transfer";
              const isIncoming = t.transaction_type === "income" || (isTransfer && t.transfer_direction === "in");
              const label = isTransfer ? (t.transfer_direction === "out" ? "Transfer out" : "Transfer in") : t.transaction_type;
              return (
                <Paper key={t.id} variant="outlined" sx={{ p: 1.75, borderRadius: 1.5, minWidth: 0 }}>
                  <Stack spacing={1.25}>
                    <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" fontWeight={700}>
                          {t.category ?? (isTransfer ? "Account transfer" : "Uncategorised")}
                        </Typography>
                        {t.description && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25, overflowWrap: "anywhere" }}>
                            {t.description}
                          </Typography>
                        )}
                      </Box>
                      <IconButton size="small" aria-label="Transaction actions" onClick={(e) => setMenu({ element: e.currentTarget, transaction: t })} sx={{ mt: -0.75, mr: -0.75, flexShrink: 0 }}>
                        <MoreHorizRounded />
                      </IconButton>
                    </Stack>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                      <Chip size="small" label={label} color={t.transaction_type === "income" ? "success" : t.transaction_type === "expense" ? "error" : "default"} variant="outlined" />
                      <Typography variant="subtitle1" fontWeight={700} color={isIncoming ? "success.main" : isTransfer ? "text.primary" : "error.main"} sx={{ textAlign: "right", overflowWrap: "anywhere" }}>
                        {isIncoming ? "+" : "−"}{money(Number(t.amount), account?.currency ?? "PHP")}
                      </Typography>
                    </Stack>
                    <Stack direction="row" justifyContent="space-between" spacing={1} sx={{ pt: 1, borderTop: 1, borderColor: "divider" }}>
                      <Typography variant="caption" color="text.secondary">{dateLabel(t.transaction_date)}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ textAlign: "right", overflowWrap: "anywhere" }}>
                        {account?.name ?? "Unknown account"}
                      </Typography>
                    </Stack>
                  </Stack>
                </Paper>
              );
            })}
          </Box>
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5, display: { xs: "none", sm: "block" }, maxHeight: { sm: 460, md: 560 }, overflow: "auto" }}>
            <Table size="medium" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell>Details</TableCell>
                  <TableCell>Account</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell align="right"> </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {paginatedFiltered.map((t) => {
                  const account = accountById.get(t.account_id);
                  const isTransfer = t.transaction_type === "transfer";
                  const label = isTransfer ? (t.transfer_direction === "out" ? "Transfer out" : "Transfer in") : t.transaction_type;
                  return (
                    <TableRow key={t.id} hover>
                      <TableCell sx={{ whiteSpace: "nowrap" }}><Typography variant="body2">{dateLabel(t.transaction_date)}</Typography></TableCell>
                      <TableCell sx={{ minWidth: 150 }}>
                        <Typography fontWeight={600} variant="body2">{t.category ?? (isTransfer ? "Account transfer" : "Uncategorised")}</Typography>
                        {t.description && <Typography variant="caption" color="text.secondary">{t.description}</Typography>}
                      </TableCell>
                      <TableCell><Typography variant="body2">{account?.name ?? "Unknown account"}</Typography></TableCell>
                      <TableCell>
                        <Chip size="small" label={label} color={t.transaction_type === "income" ? "success" : t.transaction_type === "expense" ? "error" : "default"} variant="outlined" />
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="body2" fontWeight={600} color={t.transaction_type === "income" || (isTransfer && t.transfer_direction === "in") ? "success.main" : isTransfer ? "text.primary" : "error.main"}>
                          {t.transaction_type === "income" || (isTransfer && t.transfer_direction === "in") ? "+" : "−"}{money(Number(t.amount), account?.currency ?? "PHP")}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <IconButton size="small" aria-label="Transaction actions" onClick={(e) => setMenu({ element: e.currentTarget, transaction: t })}>
                          <MoreHorizRounded />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={filtered.length}
            page={Math.min(page, pageCount - 1)}
            onPageChange={(_, nextPage) => setPage(nextPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(event) => {
              setRowsPerPage(Number(event.target.value));
              setPage(0);
            }}
            rowsPerPageOptions={[50, 100, 250]}
            labelRowsPerPage="Rows per page:"
            sx={{
              borderTop: 1,
              borderColor: "divider",
              ".MuiTablePagination-toolbar": {
                minHeight: 56,
                px: { xs: 0, sm: 2 },
                flexWrap: "wrap",
              },
            }}
          />
        </>
      )}
      <Dialog open={importOpen} onClose={() => !importing && setImportOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle fontWeight={700}>Import BudgetNest CSV</DialogTitle>
        <DialogContent>
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">{importName}</Typography>
            <Alert severity="info">
              Only BudgetNest transaction CSV exports are supported. Accounts must already exist on this device. Existing records and linked system transactions are not imported again.
            </Alert>
            <Stack direction="row" spacing={1}>
              <Chip label={`${importRows.length} ready to import`} color="success" variant="outlined" />
              {importErrors.length > 0 && <Chip label={`${importErrors.length} issues`} color="warning" variant="outlined" />}
            </Stack>
            {importErrors.length > 0 && (
              <Alert severity="warning">
                {importErrors.slice(0, 5).map((message, index) => <Typography key={index} variant="body2">{message}</Typography>)}
                {importErrors.length > 5 && <Typography variant="caption">And {importErrors.length - 5} more issue(s).</Typography>}
              </Alert>
            )}
            {importRows.length === 0 && <Alert severity="info">There are no new valid transactions to import.</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="inherit" onClick={() => setImportOpen(false)} disabled={importing}>Cancel</Button>
          <Button variant="contained" onClick={() => void confirmImport()} disabled={importing || importRows.length === 0}>
            {importing ? <CircularProgress size={18} color="inherit" /> : `Import ${importRows.length} entries`}
          </Button>
        </DialogActions>
      </Dialog>
      <Menu
        anchorEl={menu?.element ?? null}
        open={Boolean(menu)}
        onClose={() => setMenu(null)}
      >
        <MenuItem
          onClick={() => menu && openEdit(menu.transaction)}
          disabled={menu?.transaction.transaction_type === "transfer"}
        >
          <EditOutlined fontSize="small" sx={{ mr: 1 }} /> Edit transaction
        </MenuItem>
        <MenuItem
          sx={{ color: "error.main" }}
          onClick={() => {
            setDeleteTarget(menu?.transaction ?? null);
            setMenu(null);
          }}
        >
          <DeleteOutlineRounded fontSize="small" sx={{ mr: 1 }} /> Delete
          {menu?.transaction.transfer_group_id ? " transfer" : " transaction"}
        </MenuItem>
      </Menu>
      {dialogOpen && <TransactionDialog
        open={dialogOpen}
        accounts={activeAccounts}
        initial={form}
        saving={saving}
        onClose={() => setDialogOpen(false)}
        onSave={saveTransaction}
      />}
      <Dialog
        scroll="paper"
        open={Boolean(deleteTarget)}
        onClose={() => !saving && setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle fontWeight={700}>
          {deleteTarget?.transfer_group_id
            ? "Delete this transfer?"
            : "Delete this transaction?"}
        </DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" variant="body2">
            {deleteTarget?.transfer_group_id
              ? "This removes both matching entries from the source and destination accounts."
              : "This transaction will be permanently removed and the account balance will be recalculated."}
          </Typography>
          {deleteTarget && (
            <Box sx={{ mt: 2, p: 1.5, borderRadius: 1.25, bgcolor: "action.hover" }}>
              <Typography variant="body2" fontWeight={700}>
                {deleteTarget.category ?? (deleteTarget.transaction_type === "transfer" ? "Account transfer" : "Uncategorised")}
              </Typography>
              {deleteTarget.description?.trim() && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
                  {deleteTarget.description.trim()}
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35 }}>
                {dateLabel(deleteTarget.transaction_date)} · {accountById.get(deleteTarget.account_id)?.name ?? "Unknown account"}
              </Typography>
              <Typography
                variant="body1"
                fontWeight={700}
                sx={{ mt: 0.8 }}
                color={deleteTarget.transaction_type === "income" || (deleteTarget.transaction_type === "transfer" && deleteTarget.transfer_direction === "in") ? "success.main" : deleteTarget.transaction_type === "expense" ? "error.main" : "text.primary"}
              >
                {deleteTarget.transaction_type === "income" || (deleteTarget.transaction_type === "transfer" && deleteTarget.transfer_direction === "in") ? "+" : deleteTarget.transaction_type === "expense" || (deleteTarget.transaction_type === "transfer" && deleteTarget.transfer_direction === "out") ? "−" : ""}
                {money(Number(deleteTarget.amount), accountById.get(deleteTarget.account_id)?.currency ?? "PHP")}
              </Typography>
            </Box>
          )}
          <Alert severity="warning" sx={{ mt: 2 }}>
            Deleting financial records cannot be undone from the Transactions screen.
            If you may need this record later, export a backup first.
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            color="inherit"
            onClick={() => setDeleteTarget(null)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => void deleteTransaction()}
            disabled={saving}
          >
            {saving ? <CircularProgress size={18} color="inherit" /> : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
