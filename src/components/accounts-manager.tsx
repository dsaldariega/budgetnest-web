"use client";

import { useCallback, useEffect, useState, useRef } from "react";
import {
  AccountBalanceOutlined,
  AddRounded,
  ArchiveOutlined,
  AccountBalanceWalletOutlined,
  CreditCardOutlined,
  DeleteOutlineRounded,
  EditOutlined,
  MoreHorizRounded,
  PaymentsOutlined,
  RefreshRounded,
  SavingsOutlined,
  WalletOutlined,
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
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  Menu,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { listLocalAccounts, listLocalTransactions, saveLocalAccount, updateLocalAccount, getLocalDatabase } from "@/database";
import { deleteLocalAccount, getLocalAccountDeleteImpact, type LocalAccountDeleteImpact } from "@/database/account-repository";
import { SuccessToast } from "@/components/success-toast";

type AccountType =
  | "cash"
  | "bank"
  | "e_wallet"
  | "credit"
  | "investment"
  | "other";

type Account = {
  id: string;
  name: string;
  account_type: AccountType;
  currency: string;
  opening_balance: number;
  is_archived: boolean;
  created_at: string;
};

type AccountForm = {
  name: string;
  account_type: AccountType;
  opening_balance: string;
};

type BalanceTransaction = {
  account_id: string;
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  transfer_direction: "in" | "out" | null;
};

const accountTypes: { value: AccountType; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank account" },
  { value: "e_wallet", label: "E-wallet" },
  { value: "credit", label: "Credit account" },
  { value: "investment", label: "Investment" },
  { value: "other", label: "Other" },
];

const emptyForm: AccountForm = {
  name: "",
  account_type: "bank",
  opening_balance: "0",
};

const typeIcon: Record<AccountType, typeof AccountBalanceWalletOutlined> = {
  cash: WalletOutlined,
  bank: AccountBalanceOutlined,
  e_wallet: PaymentsOutlined,
  credit: CreditCardOutlined,
  investment: SavingsOutlined,
  other: AccountBalanceWalletOutlined,
};

function formatMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;
  }
}

function AccountDialog({
  open,
  initialValue,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  initialValue: AccountForm;
  saving: boolean;
  onClose: () => void;
  onSave: (value: AccountForm) => void;
}) {
  const [form, setForm] = useState(initialValue);
  const [formError, setFormError] = useState("");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = form.name.trim();
    const balance = Number(form.opening_balance);

    if (!name) return setFormError("Enter an account name.");
    if (!Number.isFinite(balance))
      return setFormError("Enter a valid starting balance.");

    onSave({ ...form, name, opening_balance: String(balance) });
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
        <DialogTitle sx={{ pb: 1, fontWeight: 700 }}>
          {initialValue.name ? "Edit account" : "Add an account"}
        </DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" variant="body2" sx={{ mb: 2.5 }}>
            Add a place where you keep or manage your money.
          </Typography>
          <Stack spacing={2}>
            <TextField
              label="Account name"
              placeholder="e.g. Main Savings, GCash, Wallet"
              value={form.name}
              onChange={(event) =>
                setForm((current) => ({ ...current, name: event.target.value }))
              }
              required
              autoFocus
              fullWidth
              inputProps={{ maxLength: 80 }}
            />
            <FormControl fullWidth>
              <InputLabel id="account-type-label">Account type</InputLabel>
              <Select
                labelId="account-type-label"
                label="Account type"
                value={form.account_type}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    account_type: event.target.value as AccountType,
                  }))
                }
              >
                {accountTypes.map((type) => (
                  <MenuItem key={type.value} value={type.value}>
                    {type.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Starting balance"
                type="number"
                value={form.opening_balance}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    opening_balance: event.target.value,
                  }))
                }
                fullWidth
                inputProps={{ step: "any" }}
              />
            </Stack>
            {formError && <Alert severity="error">{formError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose} disabled={saving} color="inherit">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? (
              <CircularProgress size={19} color="inherit" />
            ) : (
              "Save account"
            )}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export function AccountsManager() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [formSeed, setFormSeed] = useState<AccountForm>(emptyForm);
  const [activeMenu, setActiveMenu] = useState<{
    element: HTMLElement;
    account: Account;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Account | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<LocalAccountDeleteImpact | null>(null);
  const [deleteImpactLoading, setDeleteImpactLoading] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadController = useRef<AbortController | null>(null);

  const loadAccounts = useCallback(async () => {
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
      setTransactions(localTransactions.map((t) => ({ account_id: t.account_id, transaction_type: t.transaction_type, amount: t.amount, transfer_direction: t.transfer_direction })) as BalanceTransaction[]);
    } catch (loadError) {
      if (!signal.aborted) setError(
        loadError instanceof Error
          ? loadError.message
          : "Unable to load accounts.",
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadAccounts(); });
    return () => { active = false; loadController.current?.abort(); };
  }, [loadAccounts]);

  useEffect(() => {
    let active = true;
    if (!deleteTarget) {
      setDeleteImpact(null);
      setDeleteImpactLoading(false);
      return;
    }
    setDeleteImpact(null);
    setDeleteImpactLoading(true);
    void getLocalAccountDeleteImpact(deleteTarget.id)
      .then((impact) => { if (active) setDeleteImpact(impact); })
      .catch(() => { if (active) setDeleteImpact(null); })
      .finally(() => { if (active) setDeleteImpactLoading(false); });
    return () => { active = false; };
  }, [deleteTarget]);

  function openCreate() {
    setEditingAccount(null);
    setFormSeed(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(account: Account) {
    setEditingAccount(account);
    setFormSeed({
      name: account.name,
      account_type: account.account_type,
      opening_balance: String(account.opening_balance),
    });
    setActiveMenu(null);
    setDialogOpen(true);
  }

  async function saveAccount(value: AccountForm) {
    setSaving(true);
    setError("");
    setNotice("");

    const payload = {
      name: value.name,
      account_type: value.account_type,
      opening_balance: Number(value.opening_balance),
    };

    try {
      if (editingAccount) {
        await updateLocalAccount(editingAccount.id, payload);
      } else {
        const settings = await getLocalDatabase().settings.get("defaultCurrency");
        await saveLocalAccount({ ...payload, currency: String(settings?.value ?? "PHP"), is_archived: false });
      }

      setDialogOpen(false);
      setNotice(editingAccount ? "Account updated." : "Account added.");
      await loadAccounts();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save account.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(account: Account) {
    setActiveMenu(null);
    try {
      await updateLocalAccount(account.id, { is_archived: !account.is_archived });
      setNotice(
        account.is_archived ? "Account restored." : "Account archived.",
      );
      await loadAccounts();
    } catch (archiveError) {
      setError(
        archiveError instanceof Error
          ? archiveError.message
          : "Unable to update account status.",
      );
    }
  }

  async function deleteAccount() {
    if (!deleteTarget) return;
    setSaving(true);
    setError("");
    try {
      await deleteLocalAccount(deleteTarget.id);
      setDeleteTarget(null);
      setNotice("Account deleted.");
      await loadAccounts();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Unable to delete account.",
      );
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  }

  const visibleAccounts = accounts.filter(
    (account) => showArchived || !account.is_archived,
  );
  const activeAccounts = accounts.filter((account) => !account.is_archived);
  const currentBalance = (account: Account) =>
    Number(account.opening_balance) +
    transactions
      .filter((transaction) => transaction.account_id === account.id)
      .reduce((sum, transaction) => {
        if (
          transaction.transaction_type === "income" ||
          (transaction.transaction_type === "transfer" &&
            transaction.transfer_direction === "in")
        )
          return sum + Number(transaction.amount);
        return sum - Number(transaction.amount);
      }, 0);
  const totalCurrentBalance = activeAccounts.reduce(
    (sum, account) => sum + currentBalance(account),
    0,
  );
  const currencies = new Set(activeAccounts.map((account) => account.currency));
  const summaryBalance =
    currencies.size <= 1
      ? formatMoney(totalCurrentBalance, activeAccounts[0]?.currency ?? "PHP")
      : "Multiple currencies";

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
            Accounts
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 0.7 }}>
            Keep your cash, bank accounts, and e-wallets organized in one place.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddRounded />}
          onClick={openCreate}
          sx={{ alignSelf: { xs: "stretch", sm: "auto" } }}
        >
          Add account
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" onClose={() => setError("")}>
          {error}
        </Alert>
      )}
      <SuccessToast message={notice} onClose={() => setNotice("")} />

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" },
          gap: 2,
        }}
      >
        <Paper sx={{ p: 2.5, borderRadius: 1.5 }}>
          <Stack direction="row" alignItems="center" spacing={1.2}>
            <Avatar
              variant="rounded"
              sx={{
                bgcolor: "action.hover",
                color: "primary.main",
                width: 42,
                height: 42,
              }}
            >
              <AccountBalanceWalletOutlined />
            </Avatar>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Active accounts
              </Typography>
              <Typography variant="h5" fontWeight={700}>
                {activeAccounts.length}
              </Typography>
            </Box>
          </Stack>
        </Paper>
        <Paper sx={{ p: 2.5, borderRadius: 1.5 }}>
          <Stack direction="row" alignItems="center" spacing={1.2}>
            <Avatar
              variant="rounded"
              sx={{
                bgcolor: "action.hover",
                color: "success.main",
                width: 42,
                height: 42,
              }}
            >
              <AccountBalanceWalletOutlined />
            </Avatar>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Combined current balance
              </Typography>
              <Typography
                variant="h5"
                fontWeight={700}
                sx={{ fontSize: { xs: 21, sm: 24 } }}
              >
                {summaryBalance}
              </Typography>
            </Box>
          </Stack>
        </Paper>
      </Box>

      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Box>
          <Typography variant="h6" fontWeight={700}>
            Your accounts
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {visibleAccounts.length}{" "}
            {visibleAccounts.length === 1 ? "account" : "accounts"} shown
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            size="small"
            color="inherit"
            onClick={() => setShowArchived((value) => !value)}
          >
            {showArchived ? "Hide archived" : "Show archived"}
          </Button>
          <Tooltip title="Refresh accounts">
            <span>
              <IconButton
                onClick={() => void loadAccounts()}
                disabled={loading}
                aria-label="Refresh accounts"
              >
                <RefreshRounded />
              </IconButton>
            </span>
          </Tooltip>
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
      ) : visibleAccounts.length === 0 ? (
        <Paper
          sx={{
            p: { xs: 3, md: 5 },
            minHeight: 260,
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
              <AccountBalanceWalletOutlined fontSize="large" />
            </Avatar>
            <Typography variant="h6">
              {showArchived
                ? "No archived accounts"
                : "Start with your first account"}
            </Typography>
            <Typography color="text.secondary" variant="body2">
              {showArchived
                ? "Accounts you archive will appear here."
                : "Add the places where you keep your money. You can connect transactions, budgets, and goals to an account later."}
            </Typography>
            {!showArchived && (
              <Button
                variant="contained"
                startIcon={<AddRounded />}
                onClick={openCreate}
                sx={{ mt: 1 }}
              >
                Add your first account
              </Button>
            )}
          </Stack>
        </Paper>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr",
              md: "repeat(2, minmax(0, 1fr))",
              xl: "repeat(3, minmax(0, 1fr))",
            },
            gap: 2,
          }}
        >
          {visibleAccounts.map((account) => {
            const Icon =
              typeIcon[account.account_type] ?? AccountBalanceWalletOutlined;
            return (
              <Paper
                key={account.id}
                sx={{
                  p: 2.3,
                  borderRadius: 1.5,
                  opacity: account.is_archived ? 0.68 : 1,
                  transition: "border-color 160ms ease, transform 160ms ease",
                  "&:hover": {
                    borderColor: "primary.main",
                    transform: "translateY(-2px)",
                  },
                }}
                variant="outlined"
              >
                <Stack direction="row" alignItems="flex-start" spacing={1.5}>
                  <Avatar
                    variant="rounded"
                    sx={{
                      width: 46,
                      height: 46,
                      bgcolor: "action.hover",
                      color: "primary.main",
                    }}
                  >
                    <Icon />
                  </Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography fontWeight={600} noWrap>
                      {account.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {accountTypes.find(
                        (type) => type.value === account.account_type,
                      )?.label ?? "Account"}
                    </Typography>
                  </Box>
                  <IconButton
                    size="small"
                    aria-label={`Actions for ${account.name}`}
                    onClick={(event) =>
                      setActiveMenu({ element: event.currentTarget, account })
                    }
                  >
                    <MoreHorizRounded />
                  </IconButton>
                </Stack>
                <Divider sx={{ my: 2 }} />
                <Typography variant="caption" color="text.secondary">
                  Current balance
                </Typography>
                <Typography
                  variant="h5"
                  fontWeight={700}
                  letterSpacing={-0.5}
                  sx={{ mt: 0.35 }}
                >
                  {formatMoney(currentBalance(account), account.currency)}
                </Typography>
                <Stack
                  direction="row"
                  alignItems="center"
                  justifyContent="space-between"
                  sx={{ mt: 2 }}
                >
                  <Chip
                    size="small"
                    label={account.currency}
                    variant="outlined"
                  />
                  {account.is_archived && (
                    <Chip size="small" label="Archived" color="default" />
                  )}
                </Stack>
              </Paper>
            );
          })}
        </Box>
      )}

      <Menu
        anchorEl={activeMenu?.element ?? null}
        open={Boolean(activeMenu)}
        onClose={() => setActiveMenu(null)}
      >
        <MenuItem onClick={() => activeMenu && openEdit(activeMenu.account)}>
          <EditOutlined fontSize="small" sx={{ mr: 1.2 }} /> Edit account
        </MenuItem>
        <MenuItem
          onClick={() => activeMenu && void toggleArchive(activeMenu.account)}
        >
          <ArchiveOutlined fontSize="small" sx={{ mr: 1.2 }} />{" "}
          {activeMenu?.account.is_archived
            ? "Restore account"
            : "Archive account"}
        </MenuItem>
        <Divider />
        <MenuItem
          sx={{ color: "error.main" }}
          onClick={() => {
            setDeleteTarget(activeMenu?.account ?? null);
            setActiveMenu(null);
          }}
        >
          <DeleteOutlineRounded fontSize="small" sx={{ mr: 1.2 }} /> Delete
          account
        </MenuItem>
      </Menu>

      {dialogOpen && <AccountDialog
        open={dialogOpen}
        initialValue={formSeed}
        saving={saving}
        onClose={() => setDialogOpen(false)}
        onSave={saveAccount}
      />}

      <Dialog
        scroll="paper"
        open={Boolean(deleteTarget)}
        onClose={() => !saving && setDeleteTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle fontWeight={700}>Delete this account?</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" variant="body2">
            You are about to remove <strong>{deleteTarget?.name}</strong> from this browser&apos;s active data.
            Its related financial records will also be removed from the active workspace.
          </Typography>
          {deleteImpactLoading ? (
            <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 2 }}>
              <CircularProgress size={17} />
              <Typography variant="body2" color="text.secondary">
                Checking related records…
              </Typography>
            </Stack>
          ) : deleteImpact ? (
            <Box sx={{ mt: 2, p: 1.5, borderRadius: 1.25, bgcolor: "action.hover" }}>
              <Typography variant="body2" fontWeight={700} sx={{ mb: 0.7 }}>
                Records affected
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {[
                  [deleteImpact.transactions, "transaction"],
                  [deleteImpact.budgets, "budget"],
                  [deleteImpact.goals, "goal"],
                  [deleteImpact.loans, "loan"],
                  [deleteImpact.subscriptions, "subscription"],
                  [deleteImpact.recurringRules, "recurring rule"],
                ]
                  .filter(([count]) => Number(count) > 0)
                  .map(([count, label]) => String(count) + " " + (Number(count) === 1 ? label : String(label) + "s"))
                  .join(" · ") || "No related records will be removed."}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                Deleted records remain as tombstones for backup and sync integrity.
              </Typography>
            </Box>
          ) : (
            <Alert severity="warning" sx={{ mt: 2 }}>
              The related-record impact could not be checked. Cancel and try again before deleting this account.
            </Alert>
          )}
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
            onClick={() => void deleteAccount()}
            disabled={saving || deleteImpactLoading || !deleteImpact}
          >
            {saving ? (
              <CircularProgress size={18} color="inherit" />
            ) : (
              "Delete account"
            )}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
