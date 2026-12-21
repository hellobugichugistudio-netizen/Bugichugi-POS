import React, { useEffect, useState } from 'react';
import {
  createUniversalBankStatementTransaction,
  listUniversalBankStatementTransactions,
  matchUniversalBankStatementTransaction,
  resolveUniversalBankStatementTransaction,
  type UniversalBankStatementTransaction,
  type UniversalCashAccount,
  type UniversalCashLedgerEntry,
} from '../../services/universalBusiness';
import { bdtToMinor, formatBDT } from '../../utils/money';

type SavedStatement = UniversalBankStatementTransaction & { version: number };
type ParsedRow = Omit<UniversalBankStatementTransaction, 'id' | 'tenantId' | 'accountId' | 'accountName' | 'importBatchId' | 'importedAt' | 'matchStatus'>;

function parseCsv(text: string): ParsedRow[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell.trim()); cell = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) throw new Error('CSV must contain headers and at least one transaction.');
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
  const getDate = (raw: string) => {
    const value = raw.trim();
    let match = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (match) return new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])).toISOString().slice(0, 10);
    match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (match) return new Date(Date.UTC(+match[3], +match[2] - 1, +match[1])).toISOString().slice(0, 10);
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new Error('Invalid date: ' + value);
    return date.toISOString().slice(0, 10);
  };
  return rows.slice(1).map((values, index) => {
    const get = (column: number) => column < 0 ? '' : String(values[column] || '').trim();
    const debit = debitCol < 0 ? 0 : Number(get(debitCol).replace(/,/g, ''));
    const credit = creditCol < 0 ? 0 : Number(get(creditCol).replace(/,/g, ''));
    const rawAmount = amountCol < 0 ? 0 : Number(get(amountCol).replace(/[৳,\s]/g, ''));
    let amount: number, direction: 'IN' | 'OUT';
    if (debitCol >= 0 || creditCol >= 0) {
      if (debit > 0 && credit > 0) throw new Error('Row ' + (index + 2) + ' contains both Debit and Credit.');
      amount = debit > 0 ? debit : credit;
      direction = debit > 0 ? 'OUT' : 'IN';
    } else {
      direction = /debit|withdraw|payment|paid|dr|out/i.test(get(typeCol)) || rawAmount < 0 ? 'OUT' : 'IN';
      amount = Math.abs(rawAmount);
    }
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Row ' + (index + 2) + ' has an invalid amount.');
    return {
      transactionDate: getDate(get(dateCol)),
      description: get(descCol) || 'Bank statement transaction',
      amountMinor: bdtToMinor(amount),
      direction,
      reference: get(refCol) || undefined,
    };
  });
}

export function BankStatementReconciliation(props: {
  tenantId: string;
  accounts: UniversalCashAccount[];
  ledger: UniversalCashLedgerEntry[];
  accountFilter: string;
}) {
  const [accountId, setAccountId] = useState('');
  const [transactions, setTransactions] = useState<SavedStatement[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'UNMATCHED' | 'MATCHED' | 'RESOLVED'>('UNMATCHED');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const reload = async () => {
    const records = await listUniversalBankStatementTransactions(props.tenantId);
    setTransactions(records.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)));
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    listUniversalBankStatementTransactions(props.tenantId).then((records) => {
      if (active) setTransactions(records.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)));
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Could not load imported statements.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [props.tenantId]);

  const importFile = async (file?: File) => {
    if (!file) return;
    if (!accountId) { setError('Select a bank or mobile wallet account first.'); return; }
    if (file.size > 2 * 1024 * 1024) { setError('CSV must be 2 MB or smaller.'); return; }
    setLoading(true); setError(''); setMessage('');
    let inserted = 0;
    try {
      const parsed = parseCsv(await file.text());
      if (parsed.length > 500) throw new Error('Maximum 500 transactions per CSV import.');
      const account = props.accounts.find((item) => item.id === accountId);
      if (!account) throw new Error('Selected account is unavailable.');
      const fresh = parsed.filter((item) => !transactions.some((saved) =>
        saved.accountId === account.id && saved.transactionDate === item.transactionDate &&
        saved.amountMinor === item.amountMinor && saved.direction === item.direction &&
        String(saved.reference || '') === String(item.reference || '')
      ));
      if (!fresh.length) throw new Error('All rows are duplicates of previously imported transactions.');
      const batch = crypto.randomUUID().replace(/-/g, '');
      for (let index = 0; index < fresh.length; index += 1) {
        await createUniversalBankStatementTransaction({
          id: 'stmt_' + batch + '_' + index,
          tenantId: props.tenantId,
          accountId: account.id,
          accountName: account.name,
          ...fresh[index],
          importBatchId: batch,
          importedAt: new Date().toISOString(),
          matchStatus: 'UNMATCHED',
        });
        inserted += 1;
      }
      await reload();
      setMessage('Imported ' + fresh.length + ' transaction(s); skipped ' + (parsed.length - fresh.length) + ' duplicate(s).');
    } catch (reason) {
      // A row-by-row API import can partially succeed. Reload persisted rows so a retry
      // skips completed rows instead of creating duplicates or hiding partial progress.
      try { await reload(); } catch { /* preserve the original import error */ }
      if (inserted > 0) setMessage(inserted + ' transaction(s) were saved before the import stopped. Retry the same file to continue; saved rows will be skipped.');
      setError(reason instanceof Error ? reason.message : 'Statement import failed.');
    } finally { setLoading(false); }
  };

  const candidatesFor = (statement: UniversalBankStatementTransaction) => props.ledger.filter((entry) => {
    if (entry.accountId !== statement.accountId || entry.direction !== statement.direction || Number(entry.amountMinor) !== statement.amountMinor) return false;
    const delta = Math.abs(Date.parse(entry.createdAt || '') - Date.parse(statement.transactionDate + 'T00:00:00Z'));
    return Number.isFinite(delta) && delta <= 3 * 86400000;
  }).filter((entry) => !transactions.some((other) => other.matchStatus === 'MATCHED' && other.matchedLedgerEntryId === entry.id));

  const confirmMatch = async (statement: SavedStatement, ledgerId: string) => {
    setError(''); setMessage('');
    try {
      await matchUniversalBankStatementTransaction({ tenantId: props.tenantId, transaction: statement, ledgerEntryId: ledgerId });
      await reload();
      setMessage('Statement row matched to the selected ledger entry.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the match.');
    }
  };

  const reviewStatement = async (statement: SavedStatement, resolution: 'BANK_FEE' | 'IGNORED') => {
    const reason = window.prompt(resolution === 'BANK_FEE' ? 'Reason for classifying this row as a bank fee:' : 'Reason for ignoring this statement row:');
    if (reason === null) return;
    setError(''); setMessage('');
    try {
      await resolveUniversalBankStatementTransaction({ tenantId: props.tenantId, transaction: statement, resolution, reason });
      await reload();
      setMessage(resolution === 'BANK_FEE' ? 'Reviewed as bank fee. No ledger entry was created.' : 'Statement row reviewed and ignored. No ledger entry was changed.');
    } catch (reasonError) { setError(reasonError instanceof Error ? reasonError.message : 'Could not save statement review.'); }
  };

  const visible = transactions.filter((item) =>
    (filter === 'ALL' || item.matchStatus === filter) &&
    (props.accountFilter === 'ALL' || item.accountId === props.accountFilter)
  );
  const possibleBankFees = visible.filter((item) =>
    item.matchStatus === 'UNMATCHED' && /bank fee|service charge|transaction fee|commission|sms charge|vat on charge|maintenance fee|transfer charge/i.test(item.description)
  );

  const exportVisibleCsv = () => {
    const fields = ['Date', 'Account', 'Description', 'Reference', 'Direction', 'Amount Minor', 'Match Status', 'Matched Ledger Entry', 'Resolution', 'Review Reason'];
    const rows = visible.map((item) => [
      item.transactionDate, item.accountName, item.description, item.reference || '',
      item.direction, String(item.amountMinor), item.matchStatus, item.matchedLedgerEntryId || '', item.resolution || '', item.resolutionReason || '',
    ]);
    const quote = (value: string) => '"' + value.replace(/"/g, '""') + '"';
    const csv = [fields, ...rows].map((row) => row.map((value) => quote(String(value))).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'bugichugi-bank-reconciliation.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="text-sm font-semibold">Bank Statement Import &amp; Matching</h3><p className="text-[11px] text-neutral-500">Import CSV transactions and confirm amount/direction matches. Ledger entries are not changed.</p></div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={exportVisibleCsv} disabled={visible.length === 0} className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-semibold disabled:opacity-50">Export CSV</button>
          <select value={filter} onChange={(event) => setFilter(event.target.value as 'ALL' | 'UNMATCHED' | 'MATCHED' | 'RESOLVED')} className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs">
            <option value="UNMATCHED">Unmatched</option><option value="MATCHED">Matched</option><option value="RESOLVED">Reviewed</option><option value="ALL">All rows</option>
          </select>
        </div>
      </div>
      <div className="grid sm:grid-cols-[1fr_1fr] gap-2 print:hidden">
        <select value={accountId} onChange={(event) => setAccountId(event.target.value)} className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs">
          <option value="">Select bank / wallet account</option>
          {props.accounts.filter((item) => item.accountType !== 'CASH').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <input type="file" accept=".csv,text/csv" disabled={loading} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void importFile(file); event.currentTarget.value = ''; }} className="w-full min-w-0 text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-neutral-100 dark:file:bg-neutral-800 file:px-3 file:py-2" />
      </div>
      {loading && <p className="text-xs text-neutral-500">Loading / importing statement data…</p>}
      {message && <p className="text-xs text-emerald-600">{message}</p>}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] text-neutral-500">Statement rows</div><div className="font-mono font-bold text-lg">{transactions.length}</div></div>
        <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] text-neutral-500">Matched</div><div className="font-mono font-bold text-lg text-emerald-600">{transactions.filter((x) => x.matchStatus === 'MATCHED').length}</div></div>
        <div className="rounded-lg bg-neutral-50 dark:bg-neutral-800/60 p-3"><div className="text-[10px] text-neutral-500">Unmatched</div><div className="font-mono font-bold text-lg text-amber-600">{transactions.filter((x) => x.matchStatus === 'UNMATCHED').length}</div></div>
      </div>
      {possibleBankFees.length > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/20"><p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Possible bank charges — review only</p><p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">{possibleBankFees.length} unmatched row(s) contain common fee or charge descriptions. No ledger entry is created automatically.</p><div className="mt-2 space-y-1">{possibleBankFees.slice(0, 5).map((item) => <div key={item.id} className="flex justify-between gap-2 text-[11px]"><span className="truncate">{item.transactionDate} · {item.description}</span><span className="shrink-0 font-mono">{formatBDT(item.amountMinor)}</span></div>)}</div></div>}
      <div className="max-h-[380px] overflow-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="sticky top-0 bg-neutral-50 dark:bg-neutral-900 text-neutral-500"><tr><th className="p-3">Date / Account</th><th className="p-3">Description / Ref</th><th className="p-3 text-right">Amount</th><th className="p-3">Suggested ledger match</th><th className="p-3">Action</th></tr></thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {visible.slice(0, 200).map((item) => {
              const candidates = item.matchStatus === 'MATCHED' ? [] : candidatesFor(item);
              const candidate = candidates.length === 1 ? candidates[0] : null;
              return <tr key={item.id}>
                <td className="p-3"><div className="font-medium">{item.transactionDate}</div><div className="text-[10px] text-neutral-500">{item.accountName}</div></td>
                <td className="p-3"><div className="max-w-[220px] truncate">{item.description}</div><div className="text-[10px] text-neutral-500">{item.reference || 'No reference'}</div></td>
                <td className={'p-3 text-right font-mono font-semibold ' + (item.direction === 'IN' ? 'text-emerald-600' : 'text-red-600')}>{item.direction === 'IN' ? '+' : '-'}{formatBDT(item.amountMinor)}</td>
                <td className="p-3">{item.matchStatus === 'MATCHED' ? <span className="text-emerald-600">Ledger entry linked</span> : item.matchStatus === 'RESOLVED' ? <span className="text-sky-600">Reviewed: {item.resolution === 'BANK_FEE' ? 'Bank fee' : 'Ignored'}</span> : candidate ? <><div>{candidate.description || candidate.entryType}</div><div className="text-[10px] text-neutral-500">{new Date(candidate.createdAt).toLocaleString()}</div></> : <span className="text-amber-600">{candidates.length > 1 ? candidates.length + ' possible matches' : 'No exact match'}</span>}</td>
                <td className="p-3">{item.matchStatus === 'MATCHED' ? <span className="text-emerald-600">Matched</span> : item.matchStatus === 'RESOLVED' ? <span className="text-sky-600">Reviewed</span> : <div className="flex flex-wrap gap-1">{candidate && <button type="button" onClick={() => void confirmMatch(item, candidate.id)} className="px-2.5 py-1.5 rounded-md bg-violet-600 text-white text-[11px] font-semibold">Confirm match</button>}<button type="button" onClick={() => void reviewStatement(item, 'BANK_FEE')} className="px-2 py-1 rounded-md border text-[10px]">Bank fee</button><button type="button" onClick={() => void reviewStatement(item, 'IGNORED')} className="px-2 py-1 rounded-md border text-[10px]">Ignore</button></div>}</td>
              </tr>;
            })}
            {visible.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-neutral-500">No statement transactions in this view.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
