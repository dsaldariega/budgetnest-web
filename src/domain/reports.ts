export type ReportPeriod = "month" | "quarter" | "year";

export interface ReportAccount {
  id: string;
  currency: string;
}

export interface ReportTransaction {
  id: string;
  account_id: string;
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  category: string | null;
  transaction_date: string;
  deletedAt?: string;
}

export interface ReportCurrencySummary {
  currency: string;
  income: number;
  expenses: number;
  net: number;
  incomeCount: number;
  expenseCount: number;
}

export interface ReportCategoryTotal {
  currency: string;
  category: string;
  amount: number;
  transactionCount: number;
}

export interface ReportMonthTotal {
  month: string;
  currency: string;
  income: number;
  expenses: number;
}

export interface FinancialReport {
  range: { start: string; end: string };
  trendRange: { start: string; end: string };
  summary: ReportCurrencySummary[];
  categories: ReportCategoryTotal[];
  monthlyTrend: ReportMonthTotal[];
}

function dateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function getReportRange(period: ReportPeriod, now: Date) {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const start =
    period === "year"
      ? new Date(end.getFullYear(), 0, 1)
      : period === "quarter"
        ? new Date(end.getFullYear(), end.getMonth() - 2, 1)
        : new Date(end.getFullYear(), end.getMonth(), 1);

  return { start: dateKey(start), end: dateKey(end) };
}

export function buildFinancialReport(
  accounts: ReportAccount[],
  transactions: ReportTransaction[],
  period: ReportPeriod,
  now: Date,
): FinancialReport {
  const range = getReportRange(period, now);
  const trendRange = {
    start: dateKey(new Date(now.getFullYear(), 0, 1)),
    end: range.end,
  };
  const currencyByAccount = new Map(accounts.map((account) => [account.id, account.currency]));
  const eligible = transactions.filter((transaction) => {
    const currency = currencyByAccount.get(transaction.account_id);
    return (
      !transaction.deletedAt &&
      Boolean(currency) &&
      transaction.transaction_type !== "transfer" &&
      Number.isFinite(Number(transaction.amount)) &&
      Number(transaction.amount) >= 0
    );
  });

  const summaryMap = new Map<string, ReportCurrencySummary>();
  const categoryMap = new Map<string, ReportCategoryTotal>();
  const trendMap = new Map<string, ReportMonthTotal>();

  for (const transaction of eligible) {
    const currency = currencyByAccount.get(transaction.account_id)!;
    const amount = Number(transaction.amount);
    const isIncome = transaction.transaction_type === "income";
    const isExpense = transaction.transaction_type === "expense";

    if (transaction.transaction_date >= range.start && transaction.transaction_date <= range.end) {
      const summary = summaryMap.get(currency) ?? {
        currency,
        income: 0,
        expenses: 0,
        net: 0,
        incomeCount: 0,
        expenseCount: 0,
      };
      if (isIncome) {
        summary.income += amount;
        summary.incomeCount += 1;
      } else if (isExpense) {
        summary.expenses += amount;
        summary.expenseCount += 1;
      }
      summary.net = summary.income - summary.expenses;
      summaryMap.set(currency, summary);

      if (isExpense) {
        const category = transaction.category?.trim() || "Uncategorized";
        const key = currency + "::" + category.toLocaleLowerCase();
        const total = categoryMap.get(key) ?? {
          currency,
          category,
          amount: 0,
          transactionCount: 0,
        };
        total.amount += amount;
        total.transactionCount += 1;
        categoryMap.set(key, total);
      }
    }

    if (
      transaction.transaction_date >= trendRange.start &&
      transaction.transaction_date <= trendRange.end
    ) {
      const month = transaction.transaction_date.slice(0, 7);
      const key = currency + "::" + month;
      const total = trendMap.get(key) ?? { month, currency, income: 0, expenses: 0 };
      if (isIncome) total.income += amount;
      else if (isExpense) total.expenses += amount;
      trendMap.set(key, total);
    }
  }

  return {
    range,
    trendRange,
    summary: Array.from(summaryMap.values()).sort((a, b) => a.currency.localeCompare(b.currency)),
    categories: Array.from(categoryMap.values()).sort(
      (a, b) => a.currency.localeCompare(b.currency) || b.amount - a.amount,
    ),
    monthlyTrend: Array.from(trendMap.values()).sort(
      (a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency),
    ),
  };
}
