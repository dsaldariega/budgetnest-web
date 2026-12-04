"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  AddRounded, AutorenewRounded, CalendarMonthRounded, DeleteOutlineRounded,
  EditOutlined, HistoryRounded, MoreHorizRounded, RefreshRounded, SearchRounded,
  SubscriptionsRounded,
} from "@mui/icons-material";
import {
  Alert, Avatar, Box, Button, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, Divider, IconButton, Menu, MenuItem, Paper,
  Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TablePagination,
  TextField, Tooltip, Typography,
} from "@mui/material";
import { listLocalAccounts, listLocalSubscriptions, listLocalSubscriptionPayments, saveLocalSubscription, updateLocalSubscription, removeLocalSubscription, saveLocalSubscriptionPayment, removeLocalSubscriptionPayment } from "@/database";
import { SuccessToast } from "@/components/success-toast";

type Frequency = "weekly" | "monthly" | "quarterly" | "yearly";
type Account = { id: string; name: string; currency: string; is_archived: boolean };
type Subscription = {
  id: string; user_id: string; account_id: string; name: string; amount: number;
  billing_frequency: Frequency; next_billing_date: string; category: string | null;
  notes: string | null; is_active: boolean; created_at: string;
};
type Payment = {
  id: string; subscription_id: string; amount: number; billing_date: string;
  paid_date: string; notes: string | null;
};
type SubscriptionForm = {
  account_id: string; name: string; amount: string; billing_frequency: Frequency;
  next_billing_date: string; category: string; notes: string; is_active: boolean;
};
function todayLocal() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
const emptyForm = (): SubscriptionForm => ({
  account_id: "", name: "", amount: "", billing_frequency: "monthly",
  next_billing_date: todayLocal(),
  category: "Entertainment", notes: "", is_active: true,
});
const categories = ["Entertainment", "Music", "Video streaming", "Cloud storage", "Software", "Gaming", "Utilities", "Membership", "Other"];
function money(amount: number, currency: string) {
  try { return new Intl.NumberFormat("en-PH", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount); }
  catch { return currency + " " + amount.toLocaleString("en-PH", { maximumFractionDigits: 2 }); }
}
function dateLabel(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}
function daysUntil(value: string) {
  const [y, m, d] = value.split("-").map(Number);
  const due = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86400000);
}

function SubscriptionDialog({
  open, accounts, initial, saving, onClose, onSave,
}: {
  open: boolean; accounts: Account[]; initial: SubscriptionForm; saving: boolean;
  onClose: () => void; onSave: (value: SubscriptionForm) => void;
}) {
  const [form, setForm] = useState(initial);
  const [formError, setFormError] = useState("");
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!form.account_id) return setFormError("Choose an account for this subscription.");
    if (!form.name.trim()) return setFormError("Enter the service or subscription name.");
    if (!Number.isFinite(amount) || amount <= 0) return setFormError("Enter an amount greater than zero.");
    if (!form.next_billing_date) return setFormError("Choose the next billing date.");
    onSave({ ...form, name: form.name.trim(), amount: String(amount), category: form.category.trim() });
  }
  return (
    <Dialog scroll="paper" open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit} sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
        <DialogTitle sx={{ fontWeight: 700 }}>{initial.name ? "Edit subscription" : "Add a subscription"}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Keep recurring services, billing dates, and the account you use to pay them in one place.</Typography>
          <Stack spacing={2}>
            <TextField label="Service name" placeholder="e.g. Netflix, Spotify, iCloud+" value={form.name} onChange={e => setForm(v => ({ ...v, name: e.target.value }))} fullWidth required inputProps={{ maxLength: 100 }} />
            <TextField select label="Linked account" value={form.account_id} onChange={e => setForm(v => ({ ...v, account_id: e.target.value }))} fullWidth>
              {accounts.map(a => <MenuItem key={a.id} value={a.id}>{a.name} · {a.currency}{a.is_archived ? " (Archived)" : ""}</MenuItem>)}
            </TextField>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField label="Billing amount" type="number" value={form.amount} onChange={e => setForm(v => ({ ...v, amount: e.target.value }))} fullWidth required inputProps={{ min: "0.01", step: "any" }} />
              <TextField select label="Billing frequency" value={form.billing_frequency} onChange={e => setForm(v => ({ ...v, billing_frequency: e.target.value as Frequency }))} fullWidth>
                <MenuItem value="weekly">Weekly</MenuItem><MenuItem value="monthly">Monthly</MenuItem><MenuItem value="quarterly">Quarterly</MenuItem><MenuItem value="yearly">Yearly</MenuItem>
              </TextField>
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField label="Next billing date" type="date" value={form.next_billing_date} onChange={e => setForm(v => ({ ...v, next_billing_date: e.target.value }))} fullWidth required InputLabelProps={{ shrink: true }} />
              <TextField select label="Category" value={form.category} onChange={e => setForm(v => ({ ...v, category: e.target.value }))} fullWidth>
                {categories.map(category => <MenuItem key={category} value={category}>{category}</MenuItem>)}
              </TextField>
            </Stack>
            <TextField label="Notes (optional)" value={form.notes} onChange={e => setForm(v => ({ ...v, notes: e.target.value }))} fullWidth multiline minRows={2} inputProps={{ maxLength: 500 }} />
            <TextField select label="Status" value={form.is_active ? "active" : "inactive"} onChange={e => setForm(v => ({ ...v, is_active: e.target.value === "active" }))} fullWidth>
              <MenuItem value="active">Active</MenuItem><MenuItem value="inactive">Inactive</MenuItem>
            </TextField>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Alert severity="info">Recording a payment creates an expense transaction against the linked account and advances the next billing date.</Alert>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button color="inherit" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving}>{saving ? <CircularProgress size={18} color="inherit" /> : "Save subscription"}</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export function SubscriptionsManager() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Subscription | null>(null);
  const [form, setForm] = useState<SubscriptionForm>(emptyForm());
  const [menu, setMenu] = useState<{ element: HTMLElement; subscription: Subscription } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Subscription | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<Subscription | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Subscription | null>(null);
  const [paymentDate, setPaymentDate] = useState(todayLocal());
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [search, setSearch] = useState("");
  const [accountFilter, setAccountFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(100);
  const [historyPage, setHistoryPage] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadController = useRef<AbortController | null>(null);

  const loadData = useCallback(async () => {
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const { signal } = controller;
    try {
      if (signal.aborted) return;
      const [localAccounts, localSubscriptions, localPayments] = await Promise.all([listLocalAccounts(), listLocalSubscriptions(), listLocalSubscriptionPayments()]);
      if (signal.aborted) return;
      setError("");
      setAccounts(localAccounts.map(a => ({id:a.id,name:a.name,currency:a.currency,is_archived:a.is_archived})));
      setSubscriptions(localSubscriptions.map(s => ({...s,created_at:s.createdAt})) as Subscription[]);
      setPayments(localPayments.map(p => ({...p,created_at:p.createdAt})) as Payment[]);
    } catch (cause) {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : "Unable to load subscriptions.");
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void loadData(); });
    return () => { active = false; loadController.current?.abort(); };
  }, [loadData]);

  const accountById = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm(), account_id: accounts.find(a => !a.is_archived)?.id ?? "" });
    setDialogOpen(true);
  }
  function openEdit(subscription: Subscription) {
    setEditing(subscription);
    setForm({
      account_id: subscription.account_id, name: subscription.name,
      amount: String(subscription.amount), billing_frequency: subscription.billing_frequency,
      next_billing_date: subscription.next_billing_date, category: subscription.category ?? "Other",
      notes: subscription.notes ?? "", is_active: subscription.is_active,
    });
    setMenu(null); setDialogOpen(true);
  }
  async function saveSubscription(value: SubscriptionForm) {
    const account = accounts.find(a => a.id === value.account_id);
    if (!account || (account.is_archived && (!editing || editing.account_id !== account.id))) {
      setError("Choose an active account."); return;
    }
    setSaving(true); setError(""); setNotice("");
    const payload = {
      account_id: value.account_id, name: value.name,
      amount: Number(value.amount), billing_frequency: value.billing_frequency,
      next_billing_date: value.next_billing_date, category: value.category || null,
      notes: value.notes.trim() || null, is_active: value.is_active,
    };
    try {
      if (editing) {
        await updateLocalSubscription(editing.id,payload);
      } else {
        await saveLocalSubscription({...payload,user_id:"local"});
      }
      setDialogOpen(false);
      setNotice(editing ? "Subscription updated." : "Subscription added.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save subscription.");
    } finally {
      setSaving(false);
    }
  }
  async function deleteSubscription() {
    if (!deleteTarget) return;
    setSaving(true); setError("");
    try {
      await removeLocalSubscription(deleteTarget.id);
      setDeleteTarget(null);
      setNotice("Subscription and its payment history deleted.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete subscription.");
    } finally {
      setSaving(false);
    }
  }
  async function setActive(subscription: Subscription, is_active: boolean) {
    setMenu(null); setError("");
    try {
      await updateLocalSubscription(subscription.id,{is_active});
      setNotice(is_active ? "Subscription resumed." : "Subscription paused.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update subscription status.");
    }
  }
  function openPayment(subscription: Subscription) {
    setPaymentTarget(subscription); setPaymentDate(todayLocal());
    setPaymentAmount(String(subscription.amount)); setPaymentNotes("");
    setMenu(null);
  }
  async function recordPayment() {
    if (!paymentTarget) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0 || !paymentDate) {
      setError("Enter a valid payment amount and date."); return;
    }
    setSaving(true); setError("");
    try {
      await saveLocalSubscriptionPayment(paymentTarget.id,{user_id:"local",amount,paid_date:paymentDate,notes:paymentNotes.trim()||null});
      setPaymentTarget(null);
      setNotice("Payment recorded as an expense. Next billing date updated.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record subscription payment.");
      await loadData();
    } finally {
      setSaving(false);
    }
  }
  async function deletePayment(payment: Payment) {
    if (!historyTarget) return;
    setSaving(true); setError("");
    try {
      await removeLocalSubscriptionPayment(historyTarget.id,payment.id);
      setNotice("Payment and linked expense removed. The next billing date was restored when it was the immediately preceding billing cycle.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete payment history.");
    } finally {
      setSaving(false);
    }
  }

  const filtered = subscriptions.filter(subscription =>
    (accountFilter === "all" || subscription.account_id === accountFilter) &&
    (statusFilter === "all" || (statusFilter === "active" ? subscription.is_active : !subscription.is_active)) &&
    (!search || [subscription.name, subscription.category, accountById.get(subscription.account_id)?.name].join(" ").toLowerCase().includes(search.toLowerCase()))
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const paginatedFiltered = filtered.slice(page * rowsPerPage, (page + 1) * rowsPerPage);
  const active = subscriptions.filter(s => s.is_active);
  const dueSoon = active.filter(s => { const days = daysUntil(s.next_billing_date); return days >= 0 && days <= 7; });
  const overdue = active.filter(s => daysUntil(s.next_billing_date) < 0);
  const monthlyByCurrency = new Map<string, number>();
  active.forEach(s => {
    const currency = accountById.get(s.account_id)?.currency ?? "PHP";
    const monthly = s.amount * (s.billing_frequency === "weekly" ? 52 / 12 : s.billing_frequency === "monthly" ? 1 : s.billing_frequency === "quarterly" ? 1 / 3 : 1 / 12);
    monthlyByCurrency.set(currency, (monthlyByCurrency.get(currency) ?? 0) + monthly);
  });
  const monthlyEstimate = Array.from(monthlyByCurrency, ([currency, amount]) => money(amount, currency)).join(" · ") || "—";
  const history = historyTarget ? payments.filter(p => p.subscription_id === historyTarget.id) : [];
  const paginatedHistory = history.slice(historyPage * 10, (historyPage + 1) * 10);

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={2} className="budgetnest-page-header">
        <Box><Typography variant="h4" fontWeight={700} letterSpacing={-0.8}>Subscriptions</Typography><Typography color="text.secondary" sx={{ mt: 0.7 }}>Stay ahead of recurring charges and keep track of what you pay.</Typography></Box>
        <Button variant="contained" startIcon={<AddRounded />} onClick={openCreate} disabled={!accounts.some(a => !a.is_archived)}>Add subscription</Button>
      </Stack>
      {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
      <SuccessToast message={notice} onClose={() => setNotice("")} />
      {!accounts.some(a => !a.is_archived) && !loading && <Alert severity="info" action={<Button color="inherit" size="small" onClick={() => router.push("/accounts")}>Go to accounts</Button>}>Add an active account before creating a subscription.</Alert>}
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "repeat(3,minmax(0,1fr))" }, gap: 2 }}>
        <Paper variant="outlined" sx={{ p: 2.3, borderRadius: 1.5 }}><Stack direction="row" alignItems="center" spacing={1.3}><Avatar sx={{ bgcolor: "action.hover", color: "primary.main" }}><SubscriptionsRounded /></Avatar><Box><Typography variant="caption" color="text.secondary">Active subscriptions</Typography><Typography variant="h6" fontWeight={700}>{active.length}</Typography></Box></Stack></Paper>
        <Paper variant="outlined" sx={{ p: 2.3, borderRadius: 1.5 }}><Stack direction="row" alignItems="center" spacing={1.3}><Avatar sx={{ bgcolor: "action.hover", color: "info.main" }}><CalendarMonthRounded /></Avatar><Box><Typography variant="caption" color="text.secondary">Estimated monthly cost</Typography><Typography variant="h6" fontWeight={700} sx={{ fontSize: { xs: 17, sm: 20 } }}>{monthlyEstimate}</Typography></Box></Stack></Paper>
        <Paper variant="outlined" sx={{ p: 2.3, borderRadius: 1.5 }}><Stack direction="row" alignItems="center" spacing={1.3}><Avatar sx={{ bgcolor: "action.hover", color: overdue.length ? "error.main" : "success.main" }}><AutorenewRounded /></Avatar><Box><Typography variant="caption" color="text.secondary">Due in 7 days · Overdue</Typography><Typography variant="h6" fontWeight={700}>{dueSoon.length} · {overdue.length}</Typography></Box></Stack></Paper>
      </Box>
      <Stack direction={{ xs: "column", xl: "row" }} alignItems={{ xs: "stretch", xl: "center" }} justifyContent="space-between" spacing={1.5}>
        <Box><Typography variant="h6" fontWeight={700}>Your subscriptions</Typography><Typography variant="body2" color="text.secondary">{filtered.length} {filtered.length === 1 ? "subscription" : "subscriptions"}</Typography></Box>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
          <TextField size="small" placeholder="Search subscriptions" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} InputProps={{ startAdornment: <SearchRounded fontSize="small" sx={{ mr: 1, color: "text.secondary" }} /> }} />
          <TextField select size="small" label="Account" value={accountFilter} onChange={e => { setAccountFilter(e.target.value); setPage(0); }} sx={{ minWidth: 145 }}><MenuItem value="all">All accounts</MenuItem>{accounts.map(a => <MenuItem key={a.id} value={a.id}>{a.name}</MenuItem>)}</TextField>
          <TextField select size="small" label="Status" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(0); }} sx={{ minWidth: 135 }}><MenuItem value="all">All statuses</MenuItem><MenuItem value="active">Active</MenuItem><MenuItem value="inactive">Inactive</MenuItem></TextField>
          <Tooltip title="Refresh"><span><IconButton onClick={() => void loadData()} disabled={loading}><RefreshRounded /></IconButton></span></Tooltip>
        </Stack>
      </Stack>
      {loading ? <Paper sx={{ minHeight: 220, display: "grid", placeItems: "center", borderRadius: 1.5 }}><CircularProgress size={28} /></Paper> : filtered.length === 0 ? (
        <Paper variant="outlined" sx={{ p: { xs: 3, md: 5 }, minHeight: 250, display: "grid", placeItems: "center", textAlign: "center", borderRadius: 1.5 }}>
          <Stack alignItems="center" spacing={1.2} sx={{ maxWidth: 420 }}><Avatar variant="rounded" sx={{ width: 58, height: 58, bgcolor: "action.hover", color: "text.secondary" }}><SubscriptionsRounded fontSize="large" /></Avatar><Typography variant="h6">{subscriptions.length ? "No matching subscriptions" : "Keep your recurring bills in view"}</Typography><Typography color="text.secondary" variant="body2">{subscriptions.length ? "Try adjusting your search or filters." : "Add services like streaming, music, cloud storage, or memberships to see upcoming billing dates and estimated monthly costs."}</Typography>{subscriptions.length === 0 && accounts.some(a => !a.is_archived) && <Button variant="contained" startIcon={<AddRounded />} onClick={openCreate} sx={{ mt: 1 }}>Add your first subscription</Button>}</Stack>
        </Paper>
      ) : (
        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 1.5, maxHeight: { xs: 420, md: 560 }, overflow: "auto" }}>
          <Table size="medium" stickyHeader>
            <TableHead><TableRow><TableCell>Service</TableCell><TableCell>Account</TableCell><TableCell>Amount</TableCell><TableCell>Next billing</TableCell><TableCell>Status</TableCell><TableCell align="right"> </TableCell></TableRow></TableHead>
            <TableBody>
              {paginatedFiltered.map(subscription => {
                const account = accountById.get(subscription.account_id);
                const days = daysUntil(subscription.next_billing_date);
                return <TableRow key={subscription.id} hover>
                  <TableCell><Stack spacing={0.35}><Typography fontWeight={600}>{subscription.name}</Typography><Typography variant="caption" color="text.secondary">{subscription.category || "Uncategorized"} · {subscription.billing_frequency}</Typography></Stack></TableCell>
                  <TableCell>{account?.name ?? "Unknown account"}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{money(Number(subscription.amount), account?.currency ?? "PHP")}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}><Stack spacing={0.35}><Typography variant="body2">{dateLabel(subscription.next_billing_date)}</Typography>{subscription.is_active && <Typography variant="caption" color={days < 0 ? "error.main" : days <= 7 ? "warning.main" : "text.secondary"}>{days < 0 ? `${Math.abs(days)} days overdue` : days === 0 ? "Due today" : days <= 7 ? `In ${days} days` : ""}</Typography>}</Stack></TableCell>
                  <TableCell><Chip size="small" variant="outlined" color={!subscription.is_active ? "default" : days < 0 ? "error" : "success"} label={!subscription.is_active ? "Inactive" : days < 0 ? "Overdue" : "Active"} /></TableCell>
                  <TableCell align="right"><IconButton size="small" aria-label={`Actions for ${subscription.name}`} onClick={e => setMenu({ element: e.currentTarget, subscription })}><MoreHorizRounded /></IconButton></TableCell>
                </TableRow>;
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {!loading && filtered.length > 0 && <TablePagination
        component={Paper}
        count={filtered.length}
        page={Math.min(page, pageCount - 1)}
        onPageChange={(_, nextPage) => setPage(nextPage)}
        rowsPerPage={rowsPerPage}
        onRowsPerPageChange={(event) => { setRowsPerPage(Number(event.target.value)); setPage(0); }}
        rowsPerPageOptions={[50, 100, 250]}
        labelRowsPerPage="Rows per page:"
        sx={{ border: 1, borderColor: "divider", borderRadius: 1.5, ".MuiTablePagination-toolbar": { minHeight: 56, px: { xs: 1, sm: 2 }, flexWrap: "wrap" } }}
      />}
      <Menu anchorEl={menu?.element} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => menu && openEdit(menu.subscription)}><EditOutlined fontSize="small" sx={{ mr: 1 }} />Edit subscription</MenuItem>
        {menu?.subscription.is_active && <MenuItem onClick={() => menu && openPayment(menu.subscription)}><CalendarMonthRounded fontSize="small" sx={{ mr: 1 }} />Record payment</MenuItem>}
        <MenuItem onClick={() => { if (menu) { setHistoryTarget(menu.subscription); setHistoryPage(0); setMenu(null); } }}><HistoryRounded fontSize="small" sx={{ mr: 1 }} />Payment history</MenuItem>
        <MenuItem onClick={() => menu && void setActive(menu.subscription, !menu.subscription.is_active)}><AutorenewRounded fontSize="small" sx={{ mr: 1 }} />{menu?.subscription.is_active ? "Pause subscription" : "Resume subscription"}</MenuItem>
        <Divider />
        <MenuItem sx={{ color: "error.main" }} onClick={() => { if (menu) { setDeleteTarget(menu.subscription); setMenu(null); } }}><DeleteOutlineRounded fontSize="small" sx={{ mr: 1 }} />Delete</MenuItem>
      </Menu>
      {dialogOpen && <SubscriptionDialog open={dialogOpen} accounts={accounts} initial={form} saving={saving} onClose={() => setDialogOpen(false)} onSave={saveSubscription} />}
      <Dialog scroll="paper" open={Boolean(paymentTarget)} onClose={saving ? undefined : () => setPaymentTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Record subscription payment</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2" color="text.secondary">{paymentTarget?.name} · Billing date {paymentTarget ? dateLabel(paymentTarget.next_billing_date) : ""}</Typography>
          <TextField label="Amount paid" type="number" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} fullWidth inputProps={{ min: "0.01", step: "any" }} />
          <TextField label="Payment date" type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
          <TextField label="Notes (optional)" value={paymentNotes} onChange={e => setPaymentNotes(e.target.value)} fullWidth multiline minRows={2} />
          <Alert severity="info">This records the payment against the current billing cycle and moves the next billing date forward by one cycle.</Alert>
        </Stack></DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}><Button color="inherit" onClick={() => setPaymentTarget(null)} disabled={saving}>Cancel</Button><Button variant="contained" onClick={() => void recordPayment()} disabled={saving}>{saving ? <CircularProgress size={18} color="inherit" /> : "Record payment"}</Button></DialogActions>
      </Dialog>
      <Dialog scroll="paper" open={Boolean(historyTarget)} onClose={() => setHistoryTarget(null)} fullWidth maxWidth="md">
        <DialogTitle sx={{ fontWeight: 700 }}>Payment history · {historyTarget?.name}</DialogTitle>
        <DialogContent>
          {history.length === 0 ? <Alert severity="info">No payments have been recorded for this subscription yet.</Alert> : <TableContainer sx={{ maxHeight: 360, overflow: "auto" }}><Table size="small" stickyHeader><TableHead><TableRow><TableCell>Billing date</TableCell><TableCell>Paid date</TableCell><TableCell>Amount</TableCell><TableCell>Notes</TableCell><TableCell align="right"> </TableCell></TableRow></TableHead><TableBody>{paginatedHistory.map(payment => <TableRow key={payment.id}><TableCell>{dateLabel(payment.billing_date)}</TableCell><TableCell>{dateLabel(payment.paid_date)}</TableCell><TableCell>{money(Number(payment.amount), accountById.get(historyTarget?.account_id ?? "")?.currency ?? "PHP")}</TableCell><TableCell>{payment.notes || "—"}</TableCell><TableCell align="right"><Tooltip title="Delete history entry"><span><IconButton size="small" color="error" onClick={() => void deletePayment(payment)} disabled={saving}><DeleteOutlineRounded fontSize="small" /></IconButton></span></Tooltip></TableCell></TableRow>)}</TableBody></Table></TableContainer>}
          {history.length > 0 && <TablePagination component="div" count={history.length} page={Math.min(historyPage, Math.max(0, Math.ceil(history.length / 10) - 1))} onPageChange={(_, nextPage) => setHistoryPage(nextPage)} rowsPerPage={10} rowsPerPageOptions={[10]} />}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}><Button onClick={() => setHistoryTarget(null)}>Close</Button></DialogActions>
      </Dialog>
      <Dialog scroll="paper" open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ fontWeight: 700 }}>Delete subscription?</DialogTitle>
        <DialogContent><Typography color="text.secondary">Delete {deleteTarget?.name} and its payment history? This cannot be undone.</Typography></DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}><Button color="inherit" onClick={() => setDeleteTarget(null)} disabled={saving}>Cancel</Button><Button color="error" variant="contained" onClick={() => void deleteSubscription()} disabled={saving}>{saving ? <CircularProgress size={18} color="inherit" /> : "Delete"}</Button></DialogActions>
      </Dialog>
    </Stack>
  );
}
