"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownwardRounded,
  ArrowUpwardRounded,
  RefreshRounded,
  ShowChartRounded,
} from "@mui/icons-material";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { listLocalAccounts, listLocalTransactions } from "@/database";
import {
  buildFinancialReport,
  type FinancialReport,
  type ReportPeriod,
} from "@/domain/reports";

const periodOptions: { value: ReportPeriod; label: string }[] = [
  { value: "month", label: "This month" },
  { value: "quarter", label: "3 months" },
  { value: "year", label: "This year" },
];

function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-PH", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return currency + " " + value.toLocaleString("en-PH", { maximumFractionDigits: 2 });
  }
}

function monthLabel(value: string) {
  return new Date(value + "-01T12:00:00").toLocaleDateString("en-PH", {
    month: "short",
    year: "2-digit",
  });
}

function dateLabel(value: string) {
  return new Date(value + "T12:00:00").toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ReportsManager() {
  const [period, setPeriod] = useState<ReportPeriod>("month");
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadSequence.current;
    try {
      const [accounts, transactions] = await Promise.all([
        listLocalAccounts(),
        listLocalTransactions(),
      ]);
      if (requestId !== loadSequence.current) return;
      setError("");
      setReport(buildFinancialReport(accounts, transactions, period, new Date()));
    } catch (cause) {
      if (requestId === loadSequence.current) setError(cause instanceof Error ? cause.message : "Unable to load financial reports.");
    } finally {
      if (requestId === loadSequence.current) setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    const handleDataChanged = () => void load();
    window.addEventListener("budgetnest:data-changed", handleDataChanged);
    return () => {
      active = false;
      loadSequence.current += 1;
      window.removeEventListener("budgetnest:data-changed", handleDataChanged);
    };
  }, [load]);

  const currencies = useMemo(
    () => Array.from(new Set([
      ...(report?.summary.map((item) => item.currency) ?? []),
      ...(report?.categories.map((item) => item.currency) ?? []),
      ...(report?.monthlyTrend.map((item) => item.currency) ?? []),
    ])).sort(),
    [report],
  );

  return (
    <Stack spacing={3} className="reports-page">
      <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between" spacing={2} className="budgetnest-page-header">
        <Box>
          <Typography color="primary.main" fontSize={10.5} fontWeight={800} letterSpacing={1.4}>
            FINANCIAL INSIGHTS
          </Typography>
          <Typography variant="h4" fontWeight={750} letterSpacing={-0.8}>Reports</Typography>
          <Typography color="text.secondary" variant="body2" sx={{ mt: 0.5 }}>
            Review your income, spending, and cash flow from your locally stored transactions.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <ToggleButtonGroup
            exclusive
            size="small"
            value={period}
            onChange={(_event, value: ReportPeriod | null) => value && setPeriod(value)}
            aria-label="Reporting period"
          >
            {periodOptions.map((option) => (
              <ToggleButton key={option.value} value={option.value} sx={{ px: { xs: 1, sm: 1.5 }, textTransform: "none" }}>
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <IconButton onClick={() => void load()} disabled={loading} aria-label="Refresh reports">
            <RefreshRounded />
          </IconButton>
        </Stack>
      </Stack>

      {error && <Alert severity="error" onClose={() => setError("")}>{error}</Alert>}
      <Box sx={{ width: "100%", minWidth: 0, display: "flex", flexDirection: "column", gap: 2.5 }}>
      {loading && !report ? (
        <Paper variant="outlined" sx={{ minHeight: 260, display: "grid", placeItems: "center", borderRadius: 1.5 }}>
          <CircularProgress size={28} />
        </Paper>
      ) : report && (
        <>
          <Typography variant="caption" color="text.secondary">
            Reporting period: {dateLabel(report.range.start)} – {dateLabel(report.range.end)}
          </Typography>
          {report.summary.length === 0 ? (
            <Paper variant="outlined" sx={{ p: { xs: 3, md: 5 }, borderRadius: 1.5, textAlign: "center" }}>
              <Avatar sx={{ mx: "auto", mb: 1.5, bgcolor: "action.hover", color: "text.secondary", width: 54, height: 54 }}>
                <ShowChartRounded />
              </Avatar>
              <Typography variant="h6" fontWeight={700}>No financial activity yet</Typography>
              <Typography color="text.secondary" variant="body2" sx={{ mt: 0.5, mb: 2 }}>
                Record an income or expense to start seeing reports for this period.
              </Typography>
              <Button variant="contained" href="/transactions">Add transaction</Button>
            </Paper>
          ) : (
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", xl: "repeat(3,minmax(0,1fr))" }, gap: 2 }}>
              {report.summary.map((item) => (
                <Card key={item.currency} variant="outlined" sx={{ borderRadius: 1.5 }}>
                  <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
                    <Typography fontWeight={750} mb={1.5}>{item.currency} overview</Typography>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1}>
                      <Stack direction="row" spacing={0.8} alignItems="center">
                        <ArrowDownwardRounded color="success" fontSize="small" />
                        <Typography variant="body2" color="text.secondary">Income</Typography>
                      </Stack>
                      <Typography fontWeight={700} color="success.main">{money(item.income, item.currency)}</Typography>
                    </Stack>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
                      <Stack direction="row" spacing={0.8} alignItems="center">
                        <ArrowUpwardRounded color="error" fontSize="small" />
                        <Typography variant="body2" color="text.secondary">Expenses</Typography>
                      </Stack>
                      <Typography fontWeight={700} color="error.main">{money(item.expenses, item.currency)}</Typography>
                    </Stack>
                    <Box sx={{ borderTop: 1, borderColor: "divider", pt: 1.5, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                      <Typography fontWeight={750}>Net cash flow</Typography>
                      <Typography fontWeight={850} color={item.net >= 0 ? "success.main" : "error.main"}>{money(item.net, item.currency)}</Typography>
                    </Box>
                    <Typography variant="caption" color="text.secondary" display="block" mt={1}>
                      {item.incomeCount} income · {item.expenseCount} expense entries
                    </Typography>
                  </CardContent>
                </Card>
              ))}
            </Box>
          )}

          <Box className="reports-panels-grid" sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "repeat(2,minmax(0,1fr))" }, gap: 2, alignItems: "stretch" }}>
          <Paper variant="outlined" className="reports-panel" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 1.5, minWidth: 0, display: "flex", flexDirection: "column", height: { xs: "auto", lg: "100%" } }}>
            <Box className="reports-panel-heading" sx={{ minHeight: { xs: 54, sm: 58 } }}>
              <Typography variant="h6" fontWeight={750}>Expense breakdown</Typography>
              <Typography variant="caption" color="text.secondary">Actual outflows grouped by category and currency.</Typography>
            </Box>
            {report.categories.length === 0 ? (
              <Box className="reports-scroll-area reports-empty-state" sx={{ mt: 2, height: { xs: 340, sm: 400 }, display: "flex", alignItems: "center", justifyContent: "center" }}><Typography variant="body2" color="text.secondary">No expenses recorded for this period.</Typography></Box>
            ) : (
              <Box
                className="reports-scroll-area"
                sx={{ mt: 2, height: { xs: 340, sm: 400 }, minHeight: 0, overflowY: "auto", pr: 1, overscrollBehavior: "contain" }}
              >
              <Stack spacing={2.5}>
                {currencies.filter((currency) => report.categories.some((item) => item.currency === currency)).map((currency) => {
                  const rows = report.categories.filter((item) => item.currency === currency);
                  const total = rows.reduce((sum, item) => sum + item.amount, 0);
                  return (
                    <Box key={currency}>
                      <Typography fontWeight={750} variant="body2" mb={1}>{currency}</Typography>
                      <Stack spacing={1.5}>
                        {rows.map((item) => (
                          <Box key={item.category}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1} mb={0.5}>
                              <Typography variant="body2" fontWeight={600} sx={{ minWidth: 0, overflowWrap: "anywhere" }}>{item.category}</Typography>
                              <Typography variant="body2" fontWeight={700} sx={{ flexShrink: 0, whiteSpace: "nowrap" }}>{money(item.amount, currency)}</Typography>
                            </Stack>
                            <LinearProgress variant="determinate" value={total > 0 ? item.amount / total * 100 : 0} sx={{ height: 7, borderRadius: 5 }} />
                            <Typography variant="caption" color="text.secondary">{item.transactionCount} transaction(s)</Typography>
                          </Box>
                        ))}
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
              </Box>
            )}
          </Paper>

          <Paper variant="outlined" className="reports-panel" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 1.5, minWidth: 0, display: "flex", flexDirection: "column", height: { xs: "auto", lg: "100%" } }}>
            <Box className="reports-panel-heading" sx={{ minHeight: { xs: 54, sm: 58 } }}>
              <Typography variant="h6" fontWeight={750}>Monthly trend</Typography>
              <Typography variant="caption" color="text.secondary">
                Year-to-date income and expenses, shown separately by currency.
              </Typography>
            </Box>
            {report.monthlyTrend.length === 0 ? (
              <Box className="reports-scroll-area reports-empty-state" sx={{ mt: 2, height: { xs: 340, sm: 400 }, display: "flex", alignItems: "center", justifyContent: "center" }}><Typography variant="body2" color="text.secondary">No monthly activity available.</Typography></Box>
            ) : (
              <Box
                className="reports-scroll-area"
                sx={{ mt: 2, height: { xs: 340, sm: 400 }, minHeight: 0, overflowY: "auto", pr: 1, overscrollBehavior: "contain" }}
              >
              <Stack spacing={2.5}>
                {currencies.filter((currency) => report.monthlyTrend.some((item) => item.currency === currency)).map((currency) => {
                  const rows = report.monthlyTrend.filter((item) => item.currency === currency);
                  const max = Math.max(1, ...rows.flatMap((item) => [item.income, item.expenses]));
                  return (
                    <Box key={currency}>
                      <Typography fontWeight={750} variant="body2" mb={1}>{currency}</Typography>
                      <Stack spacing={1.5}>
                        {rows.map((item) => (
                          <Box key={item.month}>
                            <Typography variant="caption" color="text.secondary">{monthLabel(item.month)}</Typography>
                            <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) max-content", alignItems: "center", columnGap: 1, width: "100%", mt: 0.5 }}>
                              <Box sx={{ minWidth: 0, width: "100%" }}>
                                <LinearProgress color="success" variant="determinate" value={item.income / max * 100} sx={{ height: 8, borderRadius: 5 }} />
                              </Box>
                              <Typography variant="caption" color="success.main" sx={{ whiteSpace: "nowrap", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(item.income, currency)}</Typography>
                            </Box>
                            <Box sx={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) max-content", alignItems: "center", columnGap: 1, width: "100%", mt: 0.5 }}>
                              <Box sx={{ minWidth: 0, width: "100%" }}>
                                <LinearProgress color="error" variant="determinate" value={item.expenses / max * 100} sx={{ height: 8, borderRadius: 5 }} />
                              </Box>
                              <Typography variant="caption" color="error.main" sx={{ whiteSpace: "nowrap", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(item.expenses, currency)}</Typography>
                            </Box>
                          </Box>
                        ))}
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
              </Box>
            )}
          </Paper>
          </Box>
        </>
      )}
      </Box>
    </Stack>
  );
}
