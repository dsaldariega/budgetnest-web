export const TRANSACTION_CSV_HEADERS = [
  "id",
  "account_id",
  "transaction_type",
  "amount",
  "category",
  "description",
  "transaction_date",
  "transfer_group_id",
  "transfer_direction",
] as const;

export type TransactionCsvRow = {
  id: string;
  account_id: string;
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  category: string | null;
  description: string | null;
  transaction_date: string;
  transfer_group_id: string | null;
  transfer_direction: "in" | "out" | null;
};

export type TransactionCsvParseResult = {
  rows: TransactionCsvRow[];
  errors: string[];
};

function encodeCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function serializeTransactionsCsv(rows: TransactionCsvRow[]): string {
  const header = TRANSACTION_CSV_HEADERS.join(",");
  const body = rows.map(row => [
    row.id, row.account_id, row.transaction_type, row.amount,
    row.category, row.description, row.transaction_date,
    row.transfer_group_id, row.transfer_direction,
  ].map(encodeCell).join(","));
  return [header, ...body].join("\r\n") + "\r\n";
}

function parseCsvRecords(source: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = source.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(cell);
      if (row.some(value => value.length > 0)) records.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  row.push(cell);
  if (row.some(value => value.length > 0)) records.push(row);
  return records;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseTransactionsCsv(source: string): TransactionCsvParseResult {
  const records = parseCsvRecords(source);
  if (!records.length) return { rows: [], errors: ["The CSV file is empty."] };
  if (records[0].length !== TRANSACTION_CSV_HEADERS.length ||
      records[0].some((header, index) => header.trim() !== TRANSACTION_CSV_HEADERS[index])) {
    return { rows: [], errors: ["This is not a BudgetNest transactions CSV file. Export transactions from BudgetNest and try again."] };
  }

  const rows: TransactionCsvRow[] = [];
  const errors: string[] = [];
  records.slice(1).forEach((record, index) => {
    const line = index + 2;
    if (record.length !== TRANSACTION_CSV_HEADERS.length) {
      errors.push(`Row ${line}: expected ${TRANSACTION_CSV_HEADERS.length} columns.`);
      return;
    }
    const [id, account_id, type, rawAmount, category, description, transaction_date, transfer_group_id, direction] = record;
    const amount = Number(rawAmount);
    if (!id.trim() || !account_id.trim() || !["income", "expense", "transfer"].includes(type) ||
        !Number.isFinite(amount) || amount <= 0 || !validDate(transaction_date)) {
      errors.push(`Row ${line}: missing or invalid transaction details.`);
      return;
    }
    if (type === "transfer") {
      if (!transfer_group_id.trim() || !["in", "out"].includes(direction) || category.trim()) {
        errors.push(`Row ${line}: transfer details are incomplete.`);
        return;
      }
    } else if (transfer_group_id.trim() || direction.trim() || !category.trim()) {
      errors.push(`Row ${line}: income and expense rows need a category and cannot contain transfer details.`);
      return;
    }
    rows.push({
      id: id.trim(),
      account_id: account_id.trim(),
      transaction_type: type as TransactionCsvRow["transaction_type"],
      amount,
      category: category || null,
      description: description || null,
      transaction_date,
      transfer_group_id: transfer_group_id || null,
      transfer_direction: direction ? direction as "in" | "out" : null,
    });
  });
  return { rows, errors };
}
