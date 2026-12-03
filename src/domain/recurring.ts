export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Enter a valid date.");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== value) throw new Error("Enter a valid date.");
  return date;
}
export function compareDateOnly(a: string, b: string): number {
  parseDate(a); parseDate(b);
  return a.localeCompare(b);
}
function formatDate(date: Date) { return date.toISOString().slice(0, 10); }
export function advanceRecurringDateFromAnchor(anchor: string, occurrenceIndex: number, frequency: RecurringFrequency): string {
  const date = parseDate(anchor);
  if (!Number.isInteger(occurrenceIndex) || occurrenceIndex < 0) throw new Error("Invalid recurring interval.");
  if (frequency === "daily") date.setUTCDate(date.getUTCDate() + occurrenceIndex);
  else if (frequency === "weekly") date.setUTCDate(date.getUTCDate() + occurrenceIndex * 7);
  else {
    const monthOffset = occurrenceIndex * (frequency === "yearly" ? 12 : 1);
    const targetMonth = date.getUTCMonth() + monthOffset;
    const year = date.getUTCFullYear() + Math.floor(targetMonth / 12);
    const month = ((targetMonth % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    date.setUTCFullYear(year, month, Math.min(date.getUTCDate(), lastDay));
  }
  return formatDate(date);
}
export function getDueRecurringDates(input: {
  startDate: string; nextOccurrenceDate: string; throughDate: string;
  frequency: RecurringFrequency; intervalCount: number; endDate?: string | null;
  maxOccurrences?: number;
}): string[] {
  const { startDate, nextOccurrenceDate, throughDate, frequency, intervalCount, endDate } = input;
  parseDate(startDate); parseDate(nextOccurrenceDate); parseDate(throughDate);
  if (endDate) parseDate(endDate);
  if (!Number.isInteger(intervalCount) || intervalCount < 1 || intervalCount > 120) throw new Error("Repeat interval must be between 1 and 120.");
  if (compareDateOnly(nextOccurrenceDate, startDate) < 0) throw new Error("Next occurrence cannot be before the start date.");
  const dates: string[] = [];
  let index = 0;
  while (compareDateOnly(advanceRecurringDateFromAnchor(startDate, index, frequency), nextOccurrenceDate) < 0) index += intervalCount;
  let cursor = advanceRecurringDateFromAnchor(startDate, index, frequency);
  const max = input.maxOccurrences ?? 500;
  while (compareDateOnly(cursor, throughDate) <= 0 && (!endDate || compareDateOnly(cursor, endDate) <= 0)) {
    if (dates.length >= max) throw new Error("Too many recurring entries are due. Generate a smaller date range first.");
    dates.push(cursor);
    index += intervalCount;
    cursor = advanceRecurringDateFromAnchor(startDate, index, frequency);
  }
  return dates;
}


export interface RecurringPreviewRule {
  id: string;
  name: string;
  is_active: boolean;
  start_date: string;
  next_occurrence_date: string;
  frequency: RecurringFrequency;
  interval_count: number;
  end_date: string | null;
}

export interface RecurringPreviewEntry {
  rule: RecurringPreviewRule;
  dates: string[];
}

/** Build the same due-date preview used by the recurring generation workflow. */
export function buildRecurringGenerationPreview(
  rules: readonly RecurringPreviewRule[],
  throughDate: string,
): RecurringPreviewEntry[] {
  if (!throughDate) return [];
  return rules
    .filter(rule => rule.is_active)
    .map(rule => ({
      rule,
      dates: getDueRecurringDates({
        startDate: rule.start_date,
        nextOccurrenceDate: rule.next_occurrence_date,
        throughDate,
        frequency: rule.frequency,
        intervalCount: rule.interval_count,
        endDate: rule.end_date,
      }),
    }))
    .filter(entry => entry.dates.length > 0);
}


export interface RecurringMatchRule {
  type: "income" | "expense";
  amount: number;
  account_id: string;
  category_id: string;
}

export interface RecurringMatchTransaction {
  id: string;
  account_id: string;
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  category: string | null;
  transaction_date: string;
  transfer_group_id?: string | null;
  transfer_direction?: string | null;
  recurring_rule_id?: string | null;
  deletedAt?: string;
}

/** Match only a live, manually entered income/expense with the exact scheduled details. */
export function hasMatchingManualRecurringTransaction(
  rule: RecurringMatchRule,
  occurrenceDate: string,
  transactions: readonly RecurringMatchTransaction[],
): boolean {
  const linkedIdPrefixes = ["loan-", "loan-payment-", "subscription-payment-", "goal-contribution-", "recurring-"];
  return transactions.some(transaction =>
    !transaction.deletedAt &&
    !transaction.recurring_rule_id &&
    !linkedIdPrefixes.some(prefix => transaction.id.startsWith(prefix)) &&
    !transaction.transfer_group_id &&
    !transaction.transfer_direction &&
    transaction.transaction_type === rule.type &&
    transaction.account_id === rule.account_id &&
    transaction.amount === rule.amount &&
    transaction.category === rule.category_id &&
    transaction.transaction_date === occurrenceDate
  );
}
