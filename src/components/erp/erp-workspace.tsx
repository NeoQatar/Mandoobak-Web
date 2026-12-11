'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { collection, deleteDoc, doc, getDocs, orderBy, query } from 'firebase/firestore';
import { getVendorsFromUsers } from '@/lib/users';
import { db } from '@/lib/firebase';
import { assertERPPeriodOpen, nextERPDocumentNumber, createERPTransaction, ensureERPAccounts, ERPAccount, ERPJournal, ERPJournalLine, ERPTransaction, listERPJournals, listERPTransactions, postERPJournal, saveERPSetting, updateERPAccountStatus } from '@/lib/erp-ledger';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Pencil, Trash2 } from 'lucide-react';

type WorkspaceItem = { section: string; label: string; slug: string };
type DraftLine = { accountId: string; debit: string; credit: string; memo: string };

const titleMap: Record<string, string> = {
  estimates: 'Estimate', invoices: 'Invoice', 'recurring-invoices': 'Recurring Invoice', 'payments-received': 'Payment Received',
  expenses: 'Expense', 'recurring-expenses': 'Recurring Expense', bills: 'Bill', 'recurring-bills': 'Recurring Bill', 'payments-made': 'Payment Made', 'vendor-credits': 'Vendor Credit',
  'transaction-rules': 'Transaction Rule', 'import-statement': 'Import Statement', 'banking-preferences': 'Banking Preference',
  'manual-journals': 'Manual Journal', 'bulk-update': 'Bulk Update', 'currency-adjustments': 'Currency Adjustment', 'transaction-locking': 'Transaction Locking',
};

const postingMap: Record<string, { debitCode: string; creditCode: string }> = {
  invoices: { debitCode: '1100', creditCode: '4000' },
  'payments-received': { debitCode: '1000', creditCode: '1100' },
  expenses: { debitCode: '6000', creditCode: '1000' }, bills: { debitCode: '6000', creditCode: '2000' },
  'payments-made': { debitCode: '2000', creditCode: '1000' }, 'vendor-credits': { debitCode: '2000', creditCode: '6000' },
};

const noAutoPost = new Set(['estimates', 'recurring-invoices', 'recurring-expenses', 'recurring-bills']);
const today = () => new Date().toISOString().slice(0, 10);
const money = (value: number) => new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR', maximumFractionDigits: 2 }).format(value || 0);

function getDocNumber(slug: string, rowNumber: number) {
  const prefix: Record<string, string> = { estimates: 'EST', invoices: 'INV', 'recurring-invoices': 'RINV', 'payments-received': 'PAY', expenses: 'EXP', 'recurring-expenses': 'REXP', bills: 'BILL', 'recurring-bills': 'RBILL', 'payments-made': 'PMT', 'vendor-credits': 'VC' };
  return `${prefix[slug] || 'DOC'}-${new Date().getFullYear()}-${String(rowNumber).padStart(4, '0')}`;
}

export default function ERPWorkspace({ item, initialBankId }: { item: WorkspaceItem; initialBankId?: string }) {
  const [accounts, setAccounts] = useState<ERPAccount[]>([]);
  const [transactions, setTransactions] = useState<ERPTransaction[]>([]);
  const [journals, setJournals] = useState<ERPJournal[]>([]);
  const [banks, setBanks] = useState<Record<string, unknown>[]>([]);
  const [bankPreferences, setBankPreferences] = useState<Record<string, unknown>[]>([]);
  const [settings, setSettings] = useState<Record<string, unknown>[]>([]);
  const [periodLocks, setPeriodLocks] = useState<Record<string, unknown>[]>([]);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [modal, setModal] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<ERPTransaction | null>(null);
  const [contact, setContact] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [dueDate, setDueDate] = useState('');
  const [memo, setMemo] = useState('');
  const [name, setName] = useState('');
  const [vendors, setVendors] = useState<string[]>([]);
  const [frequency, setFrequency] = useState('Monthly');
  const isRecurring = ['recurring-expenses', 'recurring-bills'].includes(item.slug);
  const needsBill = ['payments-made', 'vendor-credits'].includes(item.slug);
  const [relatedId, setRelatedId] = useState('');
  const [bankPostingCode, setBankPostingCode] = useState('1000');
  const [csvText, setCsvText] = useState('');
  const [statementBankId, setStatementBankId] = useState('');
  const [statementOffsetId, setStatementOffsetId] = useState('');
  const [ruleAccountCode, setRuleAccountCode] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [lineDrafts, setLineDrafts] = useState<DraftLine[]>([
    { accountId: '', debit: '', credit: '', memo: '' },
    { accountId: '', debit: '', credit: '', memo: '' },
  ]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const coa = await ensureERPAccounts();
      setAccounts(coa);
      if (item.section === 'Purchases') setVendors((await getVendorsFromUsers()).map((vendor) => vendor.name));
      const [tx, jn] = await Promise.all([listERPTransactions(), listERPJournals()]);
      setTransactions(tx); setJournals(jn);
      const [bankSnap, settingSnap] = await Promise.all([
        getDocs(query(collection(db, 'ERP_BankAccounts'), orderBy('createdAt', 'desc'))),
        ['transaction-rules', 'banking-preferences', 'import-statement'].includes(item.slug)
          ? getDocs(collection(db, item.slug === 'banking-preferences' ? 'ERP_BankingPreferences' : 'ERP_TransactionRules'))
          : Promise.resolve(null),
      ]);
      setBanks(bankSnap?.docs.map((d) => ({ id: d.id, ...d.data() })) || []);
      setSettings(settingSnap?.docs.map((d) => ({ id: d.id, ...d.data() })) || []);
      if (item.slug === 'import-statement') {
        const prefs = await getDocs(collection(db, 'ERP_BankingPreferences'));
        setBankPreferences(prefs.docs.map((row) => row.data()));
      }
      if (item.slug === 'transaction-locking') {
        const lockSnap = await getDocs(collection(db, 'ERP_PeriodLocks'));
        setPeriodLocks(lockSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load accounting records.'); }
    finally { setLoading(false); }
  }, [item.slug, item.section]);

  useEffect(() => { void load(); }, [load]);

  const rowsForItem = useMemo(() => transactions.filter((tx) => tx.moduleSlug === item.slug || tx.module === item.label), [transactions, item]);
  const resetForm = () => { setContact(''); setAmount(''); setDate(today()); setDueDate(''); setMemo(''); setName(''); setRelatedId(''); setBankPostingCode(String(banks[0]?.accountCode || '1000')); setCsvText(''); setStatementBankId(String(banks.find((bank) => bank.id === initialBankId)?.id || banks[0]?.id || '')); setStatementOffsetId(accounts.find((a) => a.code === (bankPreferences.find((entry) => entry.active !== false)?.accountCode || '6000') && a.active)?.id || ''); setRuleAccountCode(accounts.find((a) => a.type === 'Expense' && a.active)?.code || ''); setLineDrafts([{ accountId: accounts[0]?.id || '', debit: '', credit: '', memo: '' }, { accountId: accounts[0]?.id || '', debit: '', credit: '', memo: '' }]); };
  const openCreate = () => { setError(''); setNotice(''); setEditingTransaction(null); resetForm(); setModal(true); };

  const openDraft = (row: ERPTransaction) => {
    if (row.journalId || row.status !== 'Draft') return;
    setError(''); setNotice(''); setEditingTransaction(row); setContact(row.contact); setAmount(String(row.amount)); setDate(row.date); setDueDate(row.dueDate||''); setMemo(row.memo||''); setFrequency(row.frequency||'Monthly'); setModal(true);
  };

  const deleteDraft = async (row: ERPTransaction) => {
    if (row.journalId || row.status !== 'Draft') return;
    if (!window.confirm(`Delete draft ${row.number}? Posted entries stay in the general ledger.`)) return;
    setSaving(true); setError('');
    try { await deleteDoc(doc(db,'ERP_Transactions',row.id)); setNotice(`${row.number} deleted.`); await load(); }
    catch (cause) { setError(cause instanceof Error?cause.message:'Could not delete this draft.'); }
    finally { setSaving(false); }
  };

  const handleTransaction = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('');
    try {
      const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
      const saveAsDraft=submitter?.value==='draft';
      if (needsBill && !relatedId) throw new Error('Select an open bill.');
      const value = Math.round(Number(amount) * 100) / 100;
      if (!Number.isFinite(value) || value <= 0) throw new Error('Enter an amount greater than zero.');
      const posting = postingMap[item.slug] && !saveAsDraft && !noAutoPost.has(item.slug) ? { ...postingMap[item.slug] } : undefined;
      if (posting && ['payments-received', 'payments-made', 'expenses'].includes(item.slug)) {
        if (item.slug === 'payments-received') posting.debitCode = bankPostingCode;
        else posting.creditCode = bankPostingCode;
      }
      const record = { number: editingTransaction?.number || await nextERPDocumentNumber(item.slug, getDocNumber(item.slug, 1).split('-')[0]), module: item.label, moduleSlug: item.slug, contact: contact.trim(), date, ...(dueDate ? { dueDate } : {}), amount: value, memo: memo.trim(), ...(saveAsDraft || noAutoPost.has(item.slug) ? { status: 'Draft' } : {}), ...(isRecurring ? { frequency, nextRunDate: date } : {}), ...(needsBill && relatedId ? { appliesToId: relatedId } : {}), ...(editingTransaction?{draftId:editingTransaction.id}:{}), ...(posting ? { posting } : {}) };
      await createERPTransaction(record as Parameters<typeof createERPTransaction>[0], accounts);
      setModal(false); setEditingTransaction(null); setNotice(saveAsDraft || noAutoPost.has(item.slug) ? 'Saved as a draft. No ledger entry was created.' : 'Saved and posted to the General Ledger.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this record.'); }
    finally { setSaving(false); }
  };

  const handleJournal = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const lines: ERPJournalLine[] = lineDrafts.map((line) => {
        const account = accounts.find((a) => a.id === line.accountId);
        if (!account) throw new Error('Choose an account on every journal line.');
        return { accountId: account.id, accountCode: account.code, accountName: account.name, debit: Number(line.debit) || 0, credit: Number(line.credit) || 0, memo: line.memo.trim() };
      });
      await postERPJournal({ journalNumber: `GJ-${new Date(date).getFullYear()}-${Date.now().toString().slice(-6)}`, date, memo: memo.trim() || 'Manual journal', sourceType: item.slug === 'currency-adjustments' ? 'Currency Adjustment' : 'Manual Journal', sourceId: '', lines });
      setModal(false); setNotice('Balanced manual journal posted to the General Ledger.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not post journal.'); }
    finally { setSaving(false); }
  };

  const handleSetting = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const target = item.slug === 'transaction-rules' ? 'ERP_TransactionRules' : 'ERP_BankingPreferences';
      await saveERPSetting(target, { name: name.trim(), memo: memo.trim(), accountCode: ruleAccountCode, active: true }, item.slug === 'banking-preferences' ? 'statement-defaults' : undefined);
      setModal(false); setNotice('Banking configuration saved.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save configuration.'); }
    finally { setSaving(false); }
  };

  const handlePeriodLock = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      if (!periodStart || !periodEnd || periodStart > periodEnd) throw new Error('Choose a valid start and end date.');
      await saveERPSetting('ERP_PeriodLocks', { name: name.trim() || `${periodStart} to ${periodEnd}`, periodStart, periodEnd, active: true });
      setModal(false); setNotice('Accounting period locked. Future postings within this date range will be rejected.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not lock this period.'); }
    finally { setSaving(false); }
  };

  const togglePeriodLock = async (lock: Record<string, unknown>) => {
    setSaving(true); setError('');
    try {
      const id = String(lock.id || '');
      if (!id) throw new Error('Could not identify this period lock.');
      await saveERPSetting('ERP_PeriodLocks', { name: String(lock.name || ''), periodStart: String(lock.periodStart || ''), periodEnd: String(lock.periodEnd || ''), active: lock.active === false }, id);
      setNotice(lock.active === false ? 'Accounting period locked.' : 'Accounting period reopened.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the period lock.'); }
    finally { setSaving(false); }
  };

  const setSelectedAccountStatus = async (active: boolean) => {
    setSaving(true); setError('');
    try {
      const targets = accounts.filter((account) => selectedAccounts.includes(account.id));
      await updateERPAccountStatus(targets.map((account) => account.id), active);
      setSelectedAccounts([]); setNotice(`${targets.length} chart account${targets.length === 1 ? '' : 's'} updated.`); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update the selected accounts.'); }
    finally { setSaving(false); }
  };

  const handleStatementImport = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const bank = banks.find((value) => value.id === statementBankId);
      const offset = accounts.find((value) => value.id === statementOffsetId && value.active);
      if (!bank || !offset) throw new Error('Choose a bank account and an active offset account.');
      const rows = csvText.split(/\r?\n/).map((row) => row.trim()).filter(Boolean).map((row) => row.split(',').map((cell) => cell.trim().replace(/^"|"$/g, '')));
      const parsed = rows.map((cells) => ({ date: cells[0], description: cells[1] || 'Imported bank transaction', amount: Number(cells[2]) })).filter((row) => row.date && Number.isFinite(row.amount) && row.amount !== 0);
      if (!parsed.length) throw new Error('Paste CSV rows in date,description,amount format. Amounts use positive values for deposits and negative values for withdrawals.');
      for (const row of parsed) await assertERPPeriodOpen(row.date);
      let importedCount = 0;
      for (let index = 0; index < parsed.length; index++) {
        const row = parsed[index];
        if (transactions.some((tx) => tx.moduleSlug === 'import-statement' && tx.date === row.date && tx.memo === row.description && tx.amount === Math.abs(row.amount) && tx.accountId === String(bank.accountId || ''))) continue;
        const matchedRule = settings.find((rule) => rule.active !== false && typeof rule.name === 'string' && Boolean(rule.name.trim()) && row.description.toLowerCase().includes(rule.name.toLowerCase()));
        const matchedOffset = accounts.find((a) => a.code === matchedRule?.accountCode && a.active) || offset;
        await createERPTransaction({ number: `STM-${Date.now().toString().slice(-6)}-${String(index + 1).padStart(3, '0')}`, module: 'Statement Transaction', moduleSlug: 'import-statement', contact: String(bank.name || 'Bank'), date: row.date, amount: Math.abs(row.amount), memo: row.description, accountId: String(bank.accountId || ''), posting: row.amount > 0 ? { debitCode: String(bank.accountCode), creditCode: matchedOffset.code } : { debitCode: matchedOffset.code, creditCode: String(bank.accountCode) } }, accounts);
        importedCount++;
      }
      setModal(false); setNotice(importedCount ? `${importedCount} statement line${importedCount === 1 ? '' : 's'} imported and posted to the linked bank and offset accounts.` : 'These statement lines were already imported; no duplicate journals were created.'); await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not import statement.'); }
    finally { setSaving(false); }
  };

  const generatePurchase = async (template: ERPTransaction) => {
    setSaving(true); setError('');
    try {
      const slug = item.slug === 'recurring-bills' ? 'bills' : 'expenses';
      const runDate = template.nextRunDate || template.date;
      const next = new Date(runDate + 'T12:00:00Z');
      if (template.frequency === 'Weekly') next.setUTCDate(next.getUTCDate() + 7);
      else {
        const day = next.getUTCDate();
        next.setUTCDate(1);
        next.setUTCMonth(next.getUTCMonth() + (template.frequency === 'Yearly' ? 12 : 1));
        const maxDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
        next.setUTCDate(Math.min(day, maxDay));
      }
      await createERPTransaction({
        number: await nextERPDocumentNumber(slug, slug === 'bills' ? 'BILL' : 'EXP'),
        module: slug === 'bills' ? 'Bills' : 'Expenses', moduleSlug: slug,
        contact: template.contact, amount: template.amount, date: runDate,
        memo: `Generated from ${template.number}`, posting: postingMap[slug],
        sourceUpdate: { id: template.id, field: 'nextRunDate', expected: runDate, value: next.toISOString().slice(0, 10) },
      }, accounts);
      setNotice('Transaction posted and the next occurrence updated.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate the transaction.');
    } finally { setSaving(false); }
  };

  const canCreate = ['manual-journals', 'transaction-rules', 'banking-preferences', 'import-statement'].includes(item.slug) || (Boolean(titleMap[item.slug]) && item.slug !== 'bulk-update');
  const createLabel = item.slug === 'manual-journals' ? 'New Journal' : item.slug === 'transaction-locking' ? 'Lock Period' : `New ${titleMap[item.slug] || item.label}`;

  return <div className="space-y-6 p-4 md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold tracking-tight text-slate-900">{item.label}</h1><p className="mt-1 text-sm text-muted-foreground">NAD AuditX · {item.section}</p></div><div className="flex gap-2">{canCreate && <Button onClick={openCreate}>{createLabel}</Button>}<Button variant="outline" onClick={() => void load()}>Refresh</Button></div></div>
    {error && !modal && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
    {notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    {item.slug === 'manual-journals' ? <>
      <div className="rounded-xl border bg-white p-4"><div className="flex justify-between"><div><h2 className="font-semibold">General Ledger</h2><p className="text-sm text-muted-foreground">Posted journal lines across the selected books</p></div><p className="text-sm">{journals.length} posted journals</p></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[800px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Date</th><th className="p-3">Journal</th><th className="p-3">Account</th><th className="p-3">Description</th><th className="p-3 text-right">Debit</th><th className="p-3 text-right">Credit</th></tr></thead><tbody>{journals.flatMap((journal) => journal.lines.map((line, index) => <tr key={`${journal.id}-${index}`} className="border-t"><td className="p-3">{journal.date}</td><td className="p-3 font-mono">{journal.journalNumber}</td><td className="p-3">{line.accountCode} · {line.accountName}</td><td className="p-3">{line.memo || journal.memo}</td><td className="p-3 text-right">{line.debit ? money(line.debit) : '—'}</td><td className="p-3 text-right">{line.credit ? money(line.credit) : '—'}</td></tr>))}</tbody></table>{!journals.length && <p className="p-6 text-center text-sm text-muted-foreground">No journal entries yet. Posted transactions and manual journals appear here.</p>}</div></div>
      <div className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Journal register</h2><div className="mt-3 space-y-2">{journals.map((journal) => <div key={journal.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"><span><span className="font-mono">{journal.journalNumber}</span> · {journal.memo}</span><span>{journal.date} · {money(journal.lines.reduce((s, line) => s + line.debit, 0))}</span></div>)}</div></div>
    </> : item.slug === 'bulk-update' ? <div className="rounded-xl border bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-4"><div><h2 className="font-semibold">Bulk update Chart of Accounts</h2><p className="text-sm text-muted-foreground">Select accounts to activate or deactivate. Existing journal history is retained.</p></div><div className="flex gap-2"><Button variant="outline" disabled={!selectedAccounts.length || saving} onClick={() => void setSelectedAccountStatus(true)}>Activate selected</Button><Button variant="outline" disabled={!selectedAccounts.length || saving} onClick={() => void setSelectedAccountStatus(false)}>Deactivate selected</Button></div></div><div className="divide-y">{accounts.map((account) => <label key={account.id} className="flex cursor-pointer items-center gap-3 p-3 text-sm"><input type="checkbox" checked={selectedAccounts.includes(account.id)} onChange={(e) => setSelectedAccounts((old) => e.target.checked ? [...old, account.id] : old.filter((id) => id !== account.id))} /><span className="w-16 font-mono">{account.code}</span><span className="flex-1">{account.name}</span><span>{account.type}</span><span>{account.active ? 'Active' : 'Inactive'}</span></label>)}</div></div> : item.slug === 'transaction-locking' ? <div className="rounded-xl border bg-white p-4"><h2 className="font-semibold">Locked Accounting Periods</h2><p className="mt-1 text-sm text-muted-foreground">New invoices, expenses, bills, bank imports, and manual journals dated inside a locked period are blocked.</p><div className="mt-3 divide-y">{periodLocks.map((lock, index) => <div key={String(lock.id || index)} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{String(lock.name || 'Accounting period')}</span><span>{String(lock.periodStart)} — {String(lock.periodEnd)}</span><span>{lock.active === false ? 'Inactive' : 'Locked'}</span><Button variant="outline" size="sm" disabled={saving} onClick={() => void togglePeriodLock(lock)}>{lock.active === false ? 'Lock' : 'Reopen'}</Button></div>)}</div>{!periodLocks.length && <p className="py-4 text-sm text-muted-foreground">No accounting periods are locked.</p>}</div> : item.slug === 'transaction-rules' || item.slug === 'banking-preferences' ? <div className="rounded-xl border bg-white p-4"><h2 className="font-semibold">{item.label}</h2><p className="mt-1 text-sm text-muted-foreground">Configure bank statement matching defaults for NAD AuditX.</p><div className="mt-4 divide-y">{settings.map((setting, index) => <div key={String(setting.id || index)} className="py-3"><p className="font-medium">{String(setting.name || '')}</p><p className="text-sm text-muted-foreground">{String(setting.memo || '')}{setting.accountCode ? ` · Offset account ${String(setting.accountCode)}` : ''}</p></div>)}</div>{!settings.length && <p className="py-5 text-sm text-muted-foreground">No configuration saved yet.</p>}</div> : item.slug === 'currency-adjustments' ? <div className="rounded-xl border bg-white p-5"><h2 className="font-semibold">Currency Adjustment</h2><p className="mt-2 text-sm text-muted-foreground">Post exchange differences with a balanced manual journal. Use Foreign Exchange Gain (4100) or Foreign Exchange Loss (6200) as the offset account.</p></div> : <>
      <div className="rounded-xl border bg-white"><div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><div><h2 className="font-semibold">{item.label}</h2><p className="text-sm text-muted-foreground">Records and ledger status</p></div><span className="text-sm text-muted-foreground">{rowsForItem.length} records</span></div><div className="overflow-x-auto"><table className="w-full min-w-[780px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Number</th><th className="p-3">{item.section === 'Purchases' ? 'Vendor' : 'Customer'}</th><th className="p-3">Date</th><th className="p-3">Due date</th><th className="p-3 text-right">Amount</th><th className="p-3">Status</th><th className="p-3">Journal</th><th className="p-3">Action</th></tr></thead><tbody>{rowsForItem.map((row) => <tr key={row.id} className="border-t"><td className="p-3 font-mono">{row.number}</td><td className="p-3">{row.contact}</td><td className="p-3">{row.date}</td><td className="p-3">{row.nextRunDate || row.dueDate || '—'}</td><td className="p-3 text-right">{money(row.amount)}</td><td className="p-3">{row.status}</td><td className="p-3">{row.journalId ? 'Posted' : '—'}</td><td className="p-3"><div className="flex gap-1">{isRecurring && <Button size="sm" variant="outline" disabled={saving} onClick={() => void generatePurchase(row)}>Generate {item.slug === 'recurring-bills' ? 'bill' : 'expense'}</Button>}{row.status==='Draft'&&!row.journalId&&<><Button size="icon" variant="ghost" aria-label="Edit draft" onClick={()=>openDraft(row)}><Pencil className="size-4"/></Button><Button size="icon" variant="ghost" aria-label="Delete draft" disabled={saving} onClick={()=>void deleteDraft(row)}><Trash2 className="size-4"/></Button></>}</div></td></tr>)}</tbody></table>{!rowsForItem.length && <p className="p-6 text-center text-sm text-muted-foreground">No records yet.</p>}</div></div>
      <p className="text-xs text-muted-foreground">{postingMap[item.slug] ? `Posting: Dr ${accounts.find((a) => a.code === postingMap[item.slug].debitCode)?.name || postingMap[item.slug].debitCode} / Cr ${accounts.find((a) => a.code === postingMap[item.slug].creditCode)?.name || postingMap[item.slug].creditCode}.` : noAutoPost.has(item.slug) ? 'Saved as a draft until it is converted or otherwise posted.' : 'Entries are linked to the Chart of Accounts and General Ledger.'}</p>
    </>}
    {loading && <p className="text-sm text-muted-foreground">Loading NAD AuditX accounting records…</p>}

    {modal && <div className="fixed inset-0 z-50 overflow-y-auto bg-[#f4f7fb] p-4 md:p-7"><div className="mx-auto min-h-[calc(100vh-3.5rem)] w-full max-w-7xl overflow-y-auto border border-slate-200 bg-white p-5 md:p-7"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{editingTransaction ? `Edit ${titleMap[item.slug] || item.label}` : createLabel}</h2><button className="rounded px-2 py-1 text-slate-500 hover:bg-slate-100" onClick={() => setModal(false)} aria-label="Close">✕</button></div>{error && <div role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {item.slug === 'manual-journals' || item.slug === 'currency-adjustments' ? <form className="space-y-4" onSubmit={handleJournal}><div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Journal date<Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label><label className="space-y-1 text-sm">Memo<Input value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Purpose of the journal" /></label></div><div className="space-y-3"><div className="grid grid-cols-[1fr_100px_100px] gap-2 text-xs font-semibold uppercase text-slate-500"><span>Account</span><span>Debit</span><span>Credit</span></div>{lineDrafts.map((line, index) => <div key={index} className="grid grid-cols-[1fr_100px_100px] gap-2"><select className="h-10 min-w-0 rounded-md border bg-white px-2 text-sm" value={line.accountId} onChange={(e) => setLineDrafts((old) => old.map((v, i) => i === index ? { ...v, accountId: e.target.value } : v))}><option value="">Select account</option>{accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select><Input type="number" min="0" step="0.01" value={line.debit} onChange={(e) => setLineDrafts((old) => old.map((v, i) => i === index ? { ...v, debit: e.target.value, ...(e.target.value ? { credit: '' } : {}) } : v))} placeholder="0.00" /><Input type="number" min="0" step="0.01" value={line.credit} onChange={(e) => setLineDrafts((old) => old.map((v, i) => i === index ? { ...v, credit: e.target.value, ...(e.target.value ? { debit: '' } : {}) } : v))} placeholder="0.00" /></div>)}</div><Button type="button" variant="outline" onClick={() => setLineDrafts((old) => [...old, { accountId: '', debit: '', credit: '', memo: '' }])}>Add line</Button><div className="flex justify-between rounded-md bg-slate-50 p-3 text-sm"><span>Debits {money(lineDrafts.reduce((s, line) => s + (Number(line.debit) || 0), 0))}</span><span>Credits {money(lineDrafts.reduce((s, line) => s + (Number(line.credit) || 0), 0))}</span></div><FormActions saving={saving} onCancel={() => setModal(false)} label="Post Journal" /></form>
      : item.slug === 'transaction-rules' || item.slug === 'banking-preferences' ? <form className="space-y-4" onSubmit={handleSetting}><label className="block space-y-1 text-sm">{item.slug === 'transaction-rules' ? 'Description contains' : 'Preference name'}<Input required value={name} onChange={(e) => setName(e.target.value)} placeholder={item.slug === 'transaction-rules' ? 'e.g. bank fee' : 'e.g. Default bank account'} /></label><label className="block space-y-1 text-sm">Details<Input value={memo} onChange={(e) => setMemo(e.target.value)} /></label>{<label className="block space-y-1 text-sm">Offset account<select className="h-10 w-full rounded-md border bg-white px-3" value={ruleAccountCode} onChange={(e) => setRuleAccountCode(e.target.value)}>{accounts.filter((a) => a.active && (a.type === 'Expense' || a.type === 'Income')).map((account) => <option key={account.id} value={account.code}>{account.code} · {account.name}</option>)}</select></label>}<p className="text-xs text-muted-foreground">When an imported bank statement description contains this phrase, its journal uses the selected offset account.</p><FormActions saving={saving} onCancel={() => setModal(false)} label="Save Configuration" /></form>
      : item.slug === 'import-statement' ? <form className="space-y-4" onSubmit={handleStatementImport}><label className="block space-y-1 text-sm">Bank account<select required className="h-10 w-full rounded-md border bg-white px-3" value={statementBankId} onChange={(e) => setStatementBankId(e.target.value)}><option value="">Select bank account</option>{banks.map((bank, index) => <option key={String(bank.id || index)} value={String(bank.id)}>{String(bank.name)} · {String(bank.accountCode)}</option>)}</select></label><label className="block space-y-1 text-sm">Offset account<select required className="h-10 w-full rounded-md border bg-white px-3" value={statementOffsetId} onChange={(e) => setStatementOffsetId(e.target.value)}><option value="">Select account</option>{accounts.filter((a) => a.active && a.type !== 'Asset').map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></label><label className="block space-y-1 text-sm">CSV statement<Input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setCsvText(await file.text()); }} /></label><label className="block space-y-1 text-sm">Statement rows<textarea className="min-h-36 w-full rounded-md border p-3 font-mono text-xs" value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder={'2026-12-01,Client receipt,2500\n2026-12-02,Bank fee,-15'} /></label><p className="text-xs text-muted-foreground">CSV columns: date, description, amount. Positive deposits debit the bank; negative withdrawals credit it. Each line is posted as a balanced journal.</p><FormActions saving={saving} onCancel={() => setModal(false)} label="Import and Post" /></form>
      : item.slug === 'transaction-locking' ? <form className="space-y-4" onSubmit={handlePeriodLock}><label className="block space-y-1 text-sm">Period name<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. FY 2026 close" /></label><div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">Start date<Input required type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} /></label><label className="space-y-1 text-sm">End date<Input required type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} /></label></div><p className="text-xs text-muted-foreground">Locking applies to all posting workflows that use the General Ledger. Existing journal entries remain available.</p><FormActions saving={saving} onCancel={() => setModal(false)} label="Lock Period" /></form>
      : <form className="space-y-4" onSubmit={handleTransaction}>{needsBill && <label className="block space-y-1 text-sm">Apply to open bill<select className="h-10 w-full rounded-md border bg-white px-3" value={relatedId} onChange={(e) => { const id = e.target.value; const related = transactions.find((tx) => tx.id === id); setRelatedId(id); if (related) { setContact(related.contact); setAmount(String(Math.max(0, related.amount - Number((related as ERPTransaction & { paidAmount?: number }).paidAmount || 0)))); } }}><option value="">Select an open bill</option>{transactions.filter((tx) => (item.slug === 'payments-received' ? tx.moduleSlug === 'invoices' : tx.moduleSlug === 'bills') && Boolean(tx.journalId) && !['Paid', 'Draft', 'Cancelled', 'Void', 'Voided'].includes(tx.status)).map((tx) => <option key={tx.id} value={tx.id}>{tx.number} · {tx.contact} · {money(Math.max(0, tx.amount - Number((tx as ERPTransaction & { paidAmount?: number }).paidAmount || 0)))}</option>)}</select></label>}<div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">{item.section === 'Purchases' ? 'Vendor' : 'Customer'}<Input required readOnly={needsBill} list="purchase-vendors" value={contact} onChange={(e) => setContact(e.target.value)} /><datalist id="purchase-vendors">{[...new Set(vendors)].map((vendor) => <option key={vendor} value={vendor} />)}</datalist></label><label className="space-y-1 text-sm">Amount (QAR)<Input required type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label><label className="space-y-1 text-sm">Date<Input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label><label className="space-y-1 text-sm">Due date<Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></label></div><label className="block space-y-1 text-sm">Description / reference<Input value={memo} onChange={(e) => setMemo(e.target.value)} /></label>{isRecurring && <label className="block text-sm">Repeat<select className="ml-2 rounded border p-2" value={frequency} onChange={(e) => setFrequency(e.target.value)}><option>Weekly</option><option>Monthly</option><option>Yearly</option></select></label>}{['payments-made', 'expenses'].includes(item.slug) && <label className="block text-sm">Paid from<select className="ml-2 rounded border p-2" value={bankPostingCode} onChange={(e) => setBankPostingCode(e.target.value)}><option value="1000">Cash and Bank</option>{banks.map((bank) => <option key={String(bank.id)} value={String(bank.accountCode)}>{String(bank.name)}</option>)}</select></label>}<div className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">{postingMap[item.slug] ? `This saves the document and posts a balanced journal: Dr ${postingMap[item.slug].debitCode} / Cr ${postingMap[item.slug].creditCode}.` : 'This saves a draft without posting to the General Ledger.'}</div>{item.slug === 'bills' ? <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={() => {setModal(false);setEditingTransaction(null);}}>Cancel</Button><Button type="submit" value="draft" variant="outline" disabled={saving}>Save as Draft</Button><Button type="submit" disabled={saving}>{saving?'Saving…':'Save and Post'}</Button></div> : <FormActions saving={saving} onCancel={() => {setModal(false);setEditingTransaction(null);}} label={noAutoPost.has(item.slug) ? 'Save Draft' : 'Save and Post'} />}</form>}
    </div></div>}
  </div>;
}

function FormActions({ saving, onCancel, label }: { saving: boolean; onCancel: () => void; label: string }) {
  return <div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : label}</Button></div>;
}
