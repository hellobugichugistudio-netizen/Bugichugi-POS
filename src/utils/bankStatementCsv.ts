import { bdtToMinor } from './money';

export type ParsedBankStatementRow = {
  transactionDate: string;
  description: string;
  amountMinor: number;
  direction: 'IN' | 'OUT';
  reference?: string;
};

function parseDelimitedRows(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiterCounts = [',', ';', '\t'].map((delimiter) => {
    let quoted = false, count = 0;
    for (let index = 0; index < firstLine.length; index += 1) {
      if (firstLine[index] === '"' && quoted && firstLine[index + 1] === '"') index += 1;
      else if (firstLine[index] === '"') quoted = !quoted;
      else if (firstLine[index] === delimiter && !quoted) count += 1;
    }
    return count;
  });
  const delimiter = [',', ';', '\t'][delimiterCounts.indexOf(Math.max(...delimiterCounts))];
  if (Math.max(...delimiterCounts) === 0) throw new Error('Could not detect CSV columns. Use comma, semicolon or tab separators.');

  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"' && quoted && text[index + 1] === '"') { cell += '"'; index += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell.trim()); cell = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += char;
  }
  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error('CSV must contain headers and at least one transaction.');
  if (rows.length - 1 > 500) throw new Error('Maximum 500 transactions per CSV import.');
  const width = rows[0].length;
  if (rows.slice(1).some((values) => values.length !== width)) throw new Error('CSV rows have inconsistent column counts. Check the source file.');
  return rows;
}

function parseDate(raw: string, rowNumber: number): string {
  const value = raw.trim();
  const isoMatch = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  let year: number, month: number, day: number;
  if (isoMatch) {
    year = Number(isoMatch[1]); month = Number(isoMatch[2]); day = Number(isoMatch[3]);
  } else {
    const localMatch = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!localMatch) throw new Error('Row ' + rowNumber + ' has an unsupported date. Use YYYY-MM-DD or DD/MM/YYYY.');
    day = Number(localMatch[1]); month = Number(localMatch[2]); year = Number(localMatch[3]);
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error('Row ' + rowNumber + ' has an invalid calendar date.');
  }
  return date.toISOString().slice(0, 10);
}

function parseAmount(raw: string, rowNumber: number): number {
  const normalized = raw.replace(/[৳$€£,\s]/g, '');
  if (!normalized) return 0;
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) throw new Error('Row ' + rowNumber + ' has an invalid amount.');
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) throw new Error('Row ' + rowNumber + ' has an invalid amount.');
  return amount;
}

export function parseBankStatementCsv(source: string): ParsedBankStatementRow[] {
  const rows = parseDelimitedRows(source);
  const headers = rows[0].map((value) => value.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const find = (...keys: string[]) => headers.findIndex((value) => keys.includes(value));
  const dateCol = find('date', 'transactiondate', 'valuedate', 'bookingdate', 'timestamp');
  const descCol = find('description', 'details', 'narration', 'particulars', 'transactiondetails', 'remarks');
  const debitCol = find('debit', 'withdrawal', 'withdrawals', 'paidout', 'dr');
  const creditCol = find('credit', 'deposit', 'deposits', 'paidin', 'cr');
  const amountCol = find('amount', 'transactionamount', 'value');
  const typeCol = find('direction', 'type', 'transactiontype', 'drcr');
  const refCol = find('reference', 'ref', 'referenceno', 'transactionid', 'chequeno', 'checkno');
  if (dateCol < 0 || (amountCol < 0 && debitCol < 0 && creditCol < 0)) {
    throw new Error('CSV needs a date and either Amount or Debit/Credit columns.');
  }
  if ((debitCol >= 0) !== (creditCol >= 0)) throw new Error('CSV must include both Debit and Credit columns when either is present.');

  return rows.slice(1).map((values, index) => {
    const rowNumber = index + 2;
    const get = (column: number) => column < 0 ? '' : String(values[column] || '').trim();
    const debit = debitCol < 0 ? 0 : parseAmount(get(debitCol), rowNumber);
    const credit = creditCol < 0 ? 0 : parseAmount(get(creditCol), rowNumber);
    const rawAmount = amountCol < 0 ? 0 : parseAmount(get(amountCol), rowNumber);
    if (debit < 0 || credit < 0) throw new Error('Row ' + rowNumber + ' must use positive Debit/Credit values.');
    if (debit > 0 && credit > 0) throw new Error('Row ' + rowNumber + ' contains both Debit and Credit.');
    let amount: number, direction: 'IN' | 'OUT';
    if (debitCol >= 0) {
      amount = debit > 0 ? debit : credit;
      direction = debit > 0 ? 'OUT' : 'IN';
      if (amountCol >= 0 && rawAmount !== 0 && Math.abs(rawAmount) !== amount) {
        throw new Error('Row ' + rowNumber + ' has conflicting Amount and Debit/Credit values.');
      }
    } else {
      direction = /debit|withdraw|payment|paid|\bdr\b|\bout\b/i.test(get(typeCol)) || rawAmount < 0 ? 'OUT' : 'IN';
      amount = Math.abs(rawAmount);
    }
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Row ' + rowNumber + ' has an invalid amount.');
    return {
      transactionDate: parseDate(get(dateCol), rowNumber),
      description: get(descCol) || 'Bank statement transaction',
      amountMinor: bdtToMinor(amount),
      direction,
      reference: get(refCol) || undefined,
    };
  });
}
