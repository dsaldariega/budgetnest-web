"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AddRounded, AutorenewRounded, CalendarMonthRounded, DeleteOutlineRounded,
  EditOutlined, PauseCircleOutlineRounded, PlayCircleOutlineRounded,
} from "@mui/icons-material";
import {
  Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Dialog,
  DialogActions, DialogContent, DialogTitle, Divider, FormControl, Grid,
  IconButton, InputLabel, MenuItem, Select, Stack, TextField, Tooltip, Typography,
} from "@mui/material";
import {
  generateLocalRecurringEntries, listLocalAccounts, listLocalRecurringRules,
  listLocalTransactions, removeLocalRecurringRule, saveLocalRecurringRule,
  setLocalRecurringRuleActive,
} from "@/database";
import type { AccountRecord, RecurringRuleRecord } from "@/database";
import type { RecurringFrequency } from "@/domain/recurring";
import { buildRecurringGenerationPreview, hasMatchingManualRecurringTransaction } from "@/domain/recurring";

const categories: Record<"income" | "expense", string[]> = {
  income: ["Salary", "Business", "Freelance", "Investment", "Gift", "Other income"],
  expense: ["Food & dining", "Groceries", "Transportation", "Housing", "Bills & utilities", "Shopping", "Health", "Education", "Entertainment", "Travel", "Personal care", "Family", "Other expense"],
};
const today = () => {
  const date = new Date();
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-");
};
type FormValue = {
  name: string; type: "income" | "expense"; amount: string; account_id: string;
  category_id: string; frequency: RecurringFrequency; interval_count: string;
  start_date: string; end_date: string;
};
const blankForm = (): FormValue => ({
  name: "", type: "expense", amount: "", account_id: "", category_id: "Food & dining",
  frequency: "monthly", interval_count: "1", start_date: today(), end_date: "",
});
function money(amount: number, currency: string) {
  try { return new Intl.NumberFormat("en-PH", { style: "currency", currency }).format(amount); }
  catch { return currency + " " + amount.toLocaleString("en-PH"); }
}
function repeatLabel(rule: RecurringRuleRecord) {
  const unit = rule.frequency === "weekly" ? "week" : rule.frequency === "yearly" ? "year" : rule.frequency === "daily" ? "day" : "month";
  return "Every " + (rule.interval_count === 1 ? "" : rule.interval_count + " ") + unit + (rule.interval_count === 1 ? "" : "s");
}

export function RecurringManager() {
  const [rules, setRules] = useState<RecurringRuleRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [transactions, setTransactions] = useState<Awaited<ReturnType<typeof listLocalTransactions>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<RecurringRuleRecord | null>(null);
  const [form, setForm] = useState<FormValue>(blankForm());
  const [generateOpen, setGenerateOpen] = useState(false);
  const [throughDate, setThroughDate] = useState(today());
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    const [nextRules, nextAccounts, nextTransactions] = await Promise.all([
      listLocalRecurringRules(), listLocalAccounts(), listLocalTransactions(),
    ]);
    setRules(nextRules.filter(rule => !rule.deletedAt));
    setAccounts(nextAccounts.filter(account => !account.is_archived));
    setTransactions(nextTransactions);
  }, []);
  useEffect(() => {
    let active = true;
    const run = async () => {
      try { await load(); }
      catch (e) { if (active) setError(e instanceof Error ? e.message : "Unable to load recurring schedules."); }
      finally { if (active) setLoading(false); }
    };
    void run();
    const refresh = () => { void load().catch(e => setError(e instanceof Error ? e.message : "Unable to refresh schedules.")); };
    window.addEventListener("budgetnest:data-changed", refresh);
    return () => { active = false; window.removeEventListener("budgetnest:data-changed", refresh); };
  }, [load]);

  const accountById = useMemo(() => new Map(accounts.map(account => [account.id, account] as const)), [accounts]);
  const activeRules = rules.filter(rule => rule.is_active);
  const generationPreview = useMemo(() => {
    try {
      const entries = buildRecurringGenerationPreview(rules, throughDate).map(({ rule, dates }) => ({
        rule,
        dates,
        manualMatchDates: dates.filter(date => {
          const sourceRule = rules.find(candidate => candidate.id === rule.id);
          return sourceRule ? hasMatchingManualRecurringTransaction(sourceRule, date, transactions) : false;
        }),
      }));
      return { entries, error: "" };
    } catch (e) {
      return {
        entries: [] as { rule: RecurringRuleRecord; dates: string[]; manualMatchDates: string[] }[],
        error: e instanceof Error ? e.message : "Unable to preview recurring entries.",
      };
    }
  }, [rules, throughDate, transactions]);
  function openCreate() {
    const first = accounts[0];
    setEditing(null);
    setForm({ ...blankForm(), account_id: first?.id ?? "" });
    setError(""); setNotice(""); setDialogOpen(true);
  }
  function openEdit(rule: RecurringRuleRecord) {
    setEditing(rule);
    setForm({
      name: rule.name, type: rule.type, amount: String(rule.amount),
      account_id: rule.account_id, category_id: rule.category_id,
      frequency: rule.frequency as RecurringFrequency, interval_count: String(rule.interval_count),
      start_date: rule.start_date, end_date: rule.end_date ?? "",
    });
    setError(""); setNotice(""); setDialogOpen(true);
  }
  async function save() {
    setError(""); setNotice("");
    const amount = Number(form.amount), interval = Number(form.interval_count);
    if (!form.name.trim()) return setError("Enter a name for this recurring item.");
    if (!Number.isFinite(amount) || amount <= 0) return setError("Enter an amount greater than zero.");
    if (!Number.isInteger(interval) || interval < 1 || interval > 120) return setError("Repeat interval must be between 1 and 120.");
    if (!form.account_id || !form.category_id) return setError("Choose an account and category.");
    if (!form.start_date) return setError("Choose a start date.");
    if (form.end_date && form.end_date < form.start_date) return setError("End date cannot be before the start date.");
    setSaving(true);
    try {
      await saveLocalRecurringRule({
        id: editing?.id, name: form.name, type: form.type, amount,
        account_id: form.account_id, category_id: form.category_id,
        frequency: form.frequency, interval_count: interval, start_date: form.start_date,
        end_date: form.end_date || null,
      });
      setDialogOpen(false); await load();
      setNotice(editing ? "Recurring schedule updated." : "Recurring schedule created.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save recurring schedule."); }
    finally { setSaving(false); }
  }
  async function toggle(rule: RecurringRuleRecord) {
    try { await setLocalRecurringRuleActive(rule.id, !rule.is_active); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update schedule."); }
  }
  async function remove(rule: RecurringRuleRecord) {
    const hasGenerated = transactions.some(transaction => transaction.recurring_rule_id === rule.id);
    if (!window.confirm(hasGenerated ? "Delete this schedule? Generated transactions will remain in your history." : "Delete this recurring schedule?")) return;
    try { await removeLocalRecurringRule(rule.id); await load(); setNotice("Recurring schedule deleted."); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to delete schedule."); }
  }
  async function generate() {
    setError(""); setNotice(""); setGenerating(true);
    try {
      const result = await generateLocalRecurringEntries(throughDate);
      await load(); setGenerateOpen(false);
      setNotice(result.generatedCount + " recurring transaction(s) generated; " + result.skippedCount + " existing or matching transaction(s) skipped.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to generate recurring entries."); }
    finally { setGenerating(false); }
  }

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={2} className="budgetnest-page-header">
        <Box>
          <Typography variant="h4" fontWeight={750}>Recurring</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>Plan regular income and expenses, then generate the entries when you’re ready.</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<CalendarMonthRounded />} onClick={() => { setThroughDate(today()); setGenerateOpen(true); }}>Generate due entries</Button>
          <Button variant="contained" startIcon={<AddRounded />} onClick={openCreate} disabled={!accounts.length}>Add schedule</Button>
        </Stack>
      </Stack>
      <Alert severity="info">Nothing is added to your accounts automatically. Review your schedules and generate due entries explicitly. Generated entries are included in balances and reports, but are managed here rather than in the manual Transactions list.</Alert>
      {notice && <Alert severity="success" onClose={() => setNotice("")}>{notice}</Alert>}
      {error && !dialogOpen && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
      {loading ? <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box> :
        !rules.length ? (
          <Card variant="outlined"><CardContent sx={{ textAlign: "center", py: 6 }}>
            <AutorenewRounded color="primary" sx={{ fontSize: 42 }} />
            <Typography variant="h6" fontWeight={700} sx={{ mt: 1 }}>No recurring schedules yet</Typography>
            <Typography color="text.secondary" sx={{ mt: 0.5, mb: 2 }}>Add salary, rent, utilities, allowances, or other repeating income and expenses.</Typography>
            <Button variant="contained" onClick={openCreate} disabled={!accounts.length}>Create your first schedule</Button>
          </CardContent></Card>
        ) : (
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <Chip label={rules.length + " schedules"} variant="outlined" />
              <Chip label={activeRules.length + " active"} color="success" variant="outlined" />
              <Chip label={rules.length - activeRules.length + " paused"} variant="outlined" />
            </Stack>
            <Grid container spacing={2}>
              {rules.map(rule => {
                const account = accountById.get(rule.account_id);
                const generatedCount = transactions.filter(t => t.recurring_rule_id === rule.id && !t.deletedAt).length;
                return <Grid key={rule.id} size={{ xs: 12, md: 6, xl: 4 }}>
                  <Card variant="outlined" sx={{ height: "100%", opacity: rule.is_active ? 1 : 0.72 }}>
                    <CardContent>
                      <Stack direction="row" alignItems="flex-start" spacing={1}>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography fontWeight={750} noWrap>{rule.name}</Typography>
                          <Typography variant="body2" color="text.secondary">{rule.type === "income" ? "Income" : "Expense"} · {repeatLabel(rule)}</Typography>
                        </Box>
                        <Chip size="small" label={rule.is_active ? "Active" : "Paused"} color={rule.is_active ? "success" : "default"} />
                      </Stack>
                      <Typography variant="h5" fontWeight={800} sx={{ mt: 2, mb: 1 }} color={rule.type === "income" ? "success.main" : "text.primary"}>
                        {money(rule.amount, account?.currency ?? "PHP")}
                      </Typography>
                      <Stack spacing={0.5}>
                        <Typography variant="body2" color="text.secondary">{account?.name ?? "Account unavailable"} · {rule.category_id}</Typography>
                        <Typography variant="body2" color="text.secondary">Next: {rule.next_occurrence_date}</Typography>
                        {rule.end_date && <Typography variant="body2" color="text.secondary">Ends: {rule.end_date}</Typography>}
                        <Typography variant="caption" color="text.secondary">{generatedCount} generated transaction(s)</Typography>
                      </Stack>
                      <Divider sx={{ my: 1.5 }} />
                      <Stack direction="row" justifyContent="flex-end" spacing={0.5}>
                        <Tooltip title="Edit schedule"><IconButton size="small" onClick={() => openEdit(rule)}><EditOutlined fontSize="small" /></IconButton></Tooltip>
                        <Tooltip title={rule.is_active ? "Pause schedule" : "Resume schedule"}><IconButton size="small" onClick={() => void toggle(rule)}>{rule.is_active ? <PauseCircleOutlineRounded fontSize="small" /> : <PlayCircleOutlineRounded fontSize="small" />}</IconButton></Tooltip>
                        <Tooltip title="Delete schedule"><IconButton size="small" color="error" onClick={() => void remove(rule)}><DeleteOutlineRounded fontSize="small" /></IconButton></Tooltip>
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>;
              })}
            </Grid>
          </Stack>
        )
      }
      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>{editing ? "Edit recurring schedule" : "New recurring schedule"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Name" value={form.name} onChange={e => setForm(v => ({ ...v, name: e.target.value }))} placeholder="e.g. Monthly salary" fullWidth required />
            <FormControl fullWidth><InputLabel>Type</InputLabel><Select label="Type" value={form.type} onChange={e => setForm(v => ({ ...v, type: e.target.value as "income" | "expense", category_id: e.target.value === "income" ? "Salary" : "Food & dining" }))}><MenuItem value="income">Income</MenuItem><MenuItem value="expense">Expense</MenuItem></Select></FormControl>
            <TextField label="Amount" type="number" value={form.amount} onChange={e => setForm(v => ({ ...v, amount: e.target.value }))} inputProps={{ min: "0.01", step: "any" }} fullWidth required />
            <TextField select label="Linked account" value={form.account_id} onChange={e => setForm(v => ({ ...v, account_id: e.target.value }))} fullWidth>{accounts.map(a => <MenuItem key={a.id} value={a.id}>{a.name} · {a.currency}</MenuItem>)}</TextField>
            <TextField select label="Category" value={form.category_id} onChange={e => setForm(v => ({ ...v, category_id: e.target.value }))} fullWidth>{categories[form.type].map(c => <MenuItem key={c} value={c}>{c}</MenuItem>)}</TextField>
            <Stack direction="row" spacing={1}>
              <TextField label="Repeat every" type="number" value={form.interval_count} onChange={e => setForm(v => ({ ...v, interval_count: e.target.value }))} inputProps={{ min: 1, max: 120, step: 1 }} sx={{ width: 130 }} />
              <TextField select label="Frequency" value={form.frequency} onChange={e => setForm(v => ({ ...v, frequency: e.target.value as RecurringFrequency }))} fullWidth>
                <MenuItem value="weekly">Week(s)</MenuItem><MenuItem value="monthly">Month(s)</MenuItem><MenuItem value="yearly">Year(s)</MenuItem>
              </TextField>
            </Stack>
            <TextField label="Start date" type="date" value={form.start_date} onChange={e => setForm(v => ({ ...v, start_date: e.target.value }))} InputLabelProps={{ shrink: true }} fullWidth required />
            <TextField label="End date (optional)" type="date" value={form.end_date} onChange={e => setForm(v => ({ ...v, end_date: e.target.value }))} InputLabelProps={{ shrink: true }} fullWidth />
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}><Button color="inherit" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button><Button variant="contained" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create schedule"}</Button></DialogActions>
      </Dialog>
      <Dialog open={generateOpen} onClose={() => !generating && setGenerateOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Generate due entries?</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography color="text.secondary" variant="body2">This creates scheduled income and expenses due through the selected date. A manual transaction is treated as already entered only when its account, type, amount, category, and date match exactly.</Typography>
            <TextField label="Generate through" type="date" value={throughDate} onChange={e => setThroughDate(e.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
            {generationPreview.error ? (
              <Alert severity="error">{generationPreview.error}</Alert>
            ) : (
              <Box>
                <Alert severity="info" sx={{ mb: 1.5 }}>
                  Preview: {generationPreview.entries.reduce((total, entry) => total + entry.dates.length - entry.manualMatchDates.length, 0)} transaction(s) to generate across {generationPreview.entries.length} schedule(s).
                  {generationPreview.entries.reduce((total, entry) => total + entry.manualMatchDates.length, 0)} matching manual transaction(s) will be skipped.
                </Alert>
                {generationPreview.entries.length ? (
                  <Stack spacing={1} divider={<Divider flexItem />}>
                    {generationPreview.entries.map(({ rule, dates, manualMatchDates }) => (
                      <Box key={rule.id}>
                        <Stack direction="row" justifyContent="space-between" spacing={1}>
                          <Typography variant="body2" fontWeight={650}>{rule.name}</Typography>
                          <Typography variant="body2" color="text.secondary">{dates.length - manualMatchDates.length} to generate · {manualMatchDates.length} already entered</Typography>
                        </Stack>
                        <Typography variant="caption" color="text.secondary">
                          {dates.map(date => new Date(date + "T00:00:00").toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })).join(" · ")}
                        </Typography>
                      </Box>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">No active recurring entries are due through this date.</Typography>
                )}
              </Box>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}><Button color="inherit" onClick={() => setGenerateOpen(false)} disabled={generating}>Cancel</Button><Button variant="contained" onClick={() => void generate()} disabled={generating || !throughDate}>{generating ? <CircularProgress size={18} color="inherit" /> : "Generate entries"}</Button></DialogActions>
      </Dialog>
    </Stack>
  );
}
