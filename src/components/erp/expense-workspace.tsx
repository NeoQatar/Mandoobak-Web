'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { CalendarDays, Download, Hourglass, Plus, ReceiptText, RefreshCw, RotateCcw, Search, Trash2, Pencil } from 'lucide-react';
import { deleteDoc, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useAuth } from '@/context/auth-context';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  createERPTransaction, ensureERPAccounts, listBankingAccounts, listERPJournals,
  listERPTransactions, nextERPDocumentNumber, type ERPAccount, type ERPTransaction,
} from '@/lib/erp-ledger';

const money = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR' }).format;
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar' }).format(new Date());
const palette = ['#2861ac', '#138377', '#8256bf', '#b36917', '#aa4563', '#047c9b', '#547444', '#5d6c8e'];
const months = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'Asia/Qatar' });
const selectClass = 'h-9 rounded-md border bg-card px-3 text-sm';
type Expense = ERPTransaction & { category: string; categoryCode: string; payment: string };

export default function ExpenseWorkspace() {
  const { dbUser } = useAuth();
  const admin = dbUser?.type === 'admin';
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [accounts, setAccounts] = useState<ERPAccount[]>([]);
  const [funding, setFunding] = useState<ERPAccount[]>([]);
  const [recurring, setRecurring] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [period, setPeriod] = useState('all');
  const [editor, setEditor] = useState(false);
  const [record, setRecord] = useState<Expense>();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [contact, setContact] = useState('');
  const [memo, setMemo] = useState('');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [expenseCode, setExpenseCode] = useState('');
  const [paymentCode, setPaymentCode] = useState('');

  const load = useCallback(async () => {
    if (!admin) return;
    setLoading(true);
    setError('');
    try {
      const [chart, banks, journals, transactions] = await Promise.all([
        ensureERPAccounts(), listBankingAccounts(), listERPJournals(), listERPTransactions(),
      ]);
      const byCode = new Map(chart.map((account) => [account.code, account]));
      const byJournal = new Map(journals.map((journal) => [journal.id, journal]));
      const bankCodes = new Set(['1000', ...banks.filter((bank) => bank.active !== false).map((bank) => bank.accountCode)]);
      setAccounts(chart.filter((account) => account.type === 'Expense' && account.active));
      setFunding(chart.filter((account) => account.active && bankCodes.has(account.code)));
      setRecurring(transactions.filter((item) => item.moduleSlug === 'recurring-expenses' && !['Cancelled', 'Inactive', 'Paused'].includes(item.status)).length);
      setExpenses(transactions.filter((item) => item.moduleSlug === 'expenses').map((item) => {
        const journal = item.journalId ? byJournal.get(item.journalId) : undefined;
        const categoryLine = journal?.lines.find((line) => line.debit > 0 && byCode.get(line.accountCode)?.type === 'Expense');
        const categoryCode = item.expenseAccountCode || categoryLine?.accountCode || '';
        const paymentLine = journal?.lines.find((line) => line.credit > 0);
        const paymentAccountCode = item.paymentAccountCode || paymentLine?.accountCode || '';
        return {
          ...item, categoryCode, expenseAccountCode: categoryCode, paymentAccountCode,
          category: byCode.get(categoryCode)?.name || categoryLine?.accountName || 'Uncategorized',
          payment: byCode.get(paymentAccountCode)?.name || paymentLine?.accountName || '—',
        };
      }));
    } catch {
      setError('Could not load expenses. Select Refresh to try again.');
    } finally {
      setLoading(false);
    }
  }, [admin]);

  useEffect(() => { void load(); }, [load]);

  const monthKey = today().slice(0, 7);
  const posted = expenses.filter((row) => row.journalId && !['Cancelled', 'Void', 'Voided'].includes(row.status));
  const month = posted.filter((row) => row.date.startsWith(monthKey));
  const sum = (rows: Expense[]) => rows.reduce((total, row) => total + Math.round(row.amount * 100), 0) / 100;
  const categories = useMemo(() => {
    const byCode = new Map(expenses.map((row) => [row.categoryCode, row.category]));
    for (const account of accounts) byCode.set(account.code, account.name);
    return [...byCode].sort((a, b) => a[1].localeCompare(b[1]));
  }, [expenses, accounts]);
  const categoryKey = (code: string) => code || 'uncategorized';
  const baseRows = expenses.filter((row) => (period === 'all' || row.date.startsWith(monthKey)) &&
    (!status || row.status === status) &&
    `${row.number} ${row.memo || ''} ${row.contact}`.toLowerCase().includes(search.trim().toLowerCase()));
  const rows = baseRows.filter((row) => !category || categoryKey(row.categoryCode) === category);
  const categoryTotals = new Map<string, { key: string; name: string; amount: number }>();
  for (const row of baseRows) {
    if (!row.journalId || ['Cancelled', 'Void', 'Voided'].includes(row.status)) continue;
    const key = categoryKey(row.categoryCode);
    const existing = categoryTotals.get(key);
    categoryTotals.set(key, { key, name: row.category, amount: (existing?.amount ?? 0) + Math.round(row.amount * 100) });
  }
  const breakdown = [...categoryTotals.values()].sort((a, b) => b.amount - a.amount).map((item, index) => ({
    ...item, amount: item.amount / 100, fill: palette[index % palette.length],
  }));
  const focused = breakdown.find((item) => item.key === category);
  const chartTotal = focused?.amount ?? breakdown.reduce((total, item) => total + item.amount, 0);
  const toggleCategory = (key: string) => setCategory((current) => current === key ? '' : key);

  function open(row?: Expense) {
    setRecord(row);
    setContact(row?.contact || '');
    setMemo(row?.memo || '');
    setDate(row?.date || today());
    setAmount(row ? String(row.amount) : '');
    setExpenseCode(row?.expenseAccountCode || accounts.find((account) => account.code === '6000')?.code || accounts[0]?.code || '');
    setPaymentCode(row?.paymentAccountCode || funding.find((account) => account.code === '1000')?.code || funding[0]?.code || '');
    setFormError('');
    setEditor(true);
  }

  async function deleteDraft(row: Expense) {
    if (row.journalId || row.status !== 'Draft') return;
    if (!window.confirm(`Delete draft expense ${row.number}? Posted expenses remain in the ledger.`)) return;
    setSaving(true); setError('');
    try { await deleteDoc(doc(db,'ERP_Transactions',row.id)); setNotice(`${row.number} deleted.`); await load(); }
    catch (cause) { setError(cause instanceof Error?cause.message:'Could not delete this draft.'); }
    finally { setSaving(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || !admin || record?.journalId || (record && record.status !== 'Draft')) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const approve = submitter?.value === 'approve';
    const value = Math.round(Number(amount) * 100) / 100;
    setSaving(true);
    setFormError('');
    try {
      if (!contact.trim() || !date || !Number.isFinite(value) || value <= 0) throw new Error('Enter a payee, date, and positive amount.');
      if (!accounts.some((account) => account.code === expenseCode) || !funding.some((account) => account.code === paymentCode)) {
        throw new Error('Select an active expense category and payment account.');
      }
      await createERPTransaction({
        number: record?.number || await nextERPDocumentNumber('expenses', 'EXP'),
        module: 'Expenses', moduleSlug: 'expenses', date, contact: contact.trim(), memo: memo.trim(),
        amount: value, expenseAccountCode: expenseCode, paymentAccountCode: paymentCode,
        status: approve ? 'Posted' : 'Draft', draftId: record?.id,
        ...(approve ? { posting: { debitCode: expenseCode, creditCode: paymentCode } } : {}),
      }, [...accounts, ...funding]);
      setNotice(approve ? 'Expense approved and posted to the ledger.' : 'Expense saved for approval.');
      setEditor(false);
      await load();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not save the expense.');
    } finally {
      setSaving(false);
    }
  }

  function exportRows() {
    const cell = (value: string | number) => {
      const raw = String(value);
      const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(raw) ? "'" + raw : raw;
      return '"' + safe.replace(/"/g, '""') + '"';
    };
    const csv = [['Expense', 'Category', 'Description', 'Date', 'Amount (QAR)', 'Paid from', 'Status'],
      ...rows.map((row) => [row.number, row.category, row.memo || row.contact, row.date, row.amount, row.payment, row.status])]
      .map((row) => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `nad-auditx-expenses-${today()}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!admin) return <p className="p-5">Expenses require a firm administrator account.</p>;
  const lockedRecord = Boolean(record && (record.journalId || record.status !== 'Draft'));

  if (editor) return <main className="mx-auto min-h-[calc(100vh-3.5rem)] max-w-[1500px] space-y-5 bg-[#f4f7fb] p-4 md:p-7">
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-5"><div><p className="text-sm font-medium text-blue-700">Purchases</p><h1 className="mt-1 text-2xl font-bold">{record?.number || 'Add Expense'}</h1><p className="mt-1 text-sm text-slate-500">{lockedRecord ? 'Posted expense details.' : 'Save for approval or approve and post to the ledger.'}</p></div></header>
    <form className="max-w-5xl space-y-5 rounded-xl border bg-white p-5 md:p-7" onSubmit={(event) => void save(event)}>
      <fieldset disabled={saving || lockedRecord} className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Payee<Input required value={contact} onChange={(event) => setContact(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Date<Input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Category<select required className={selectClass} value={expenseCode} onChange={(event) => setExpenseCode(event.target.value)}><option value="">Select expense account</option>{lockedRecord && !accounts.some((account) => account.code === expenseCode) && <option value={expenseCode}>{record?.category}</option>}{accounts.map((account) => <option key={account.id} value={account.code}>{account.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Paid from<select required className={selectClass} value={paymentCode} onChange={(event) => setPaymentCode(event.target.value)}><option value="">Select payment account</option>{lockedRecord && !funding.some((account) => account.code === paymentCode) && <option value={paymentCode}>{record?.payment}</option>}{funding.map((account) => <option key={account.id} value={account.code}>{account.name}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Amount (QAR)<Input required type="number" min=".01" step=".01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Description<Input value={memo} onChange={(event) => setMemo(event.target.value)} /></label>
      </fieldset>
      {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t pt-4"><Button type="button" variant="ghost" disabled={saving} onClick={() => setEditor(false)}>{lockedRecord ? 'Back to expenses' : 'Cancel'}</Button>{!lockedRecord && <><Button type="submit" value="draft" disabled={saving} variant="outline">Save for approval</Button><Button type="submit" value="approve" disabled={saving}>{saving ? 'Saving…' : 'Approve and post'}</Button></>}</div>
    </form>
  </main>;
  const stats = [
    { label: 'Total expenses', value: sum(posted), hint: 'All posted expenses', icon: ReceiptText, color: '#2861ac', format: money },
    { label: 'This month', value: sum(month), hint: months.format(new Date()), icon: CalendarDays, color: '#138377', format: money },
    { label: 'Pending approval', value: expenses.filter((row) => row.status === 'Draft').length, hint: 'Saved drafts', icon: Hourglass, color: '#b36917' },
    { label: 'Recurring expenses', value: recurring, hint: 'View recurring expenses', icon: RefreshCw, color: '#8256bf' },
  ];

  return <section className="mx-auto max-w-[1500px] space-y-5 p-4 md:p-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-[28px] font-semibold tracking-tight">Expenses</h1><p className="mt-1 text-sm text-muted-foreground">Record, categorize, and approve expenses.</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={loading} onClick={() => void load()}><RefreshCw className="me-2 size-4" />Refresh</Button>
        <Button variant="outline" disabled={!rows.length || loading} onClick={exportRows}><Download className="me-2 size-4" />Export</Button>
        <Button disabled={loading || !!error} onClick={() => open()}><Plus className="me-2 size-4" />Add Expense</Button>
      </div>
    </header>
    {error && <p role="alert" className="rounded-lg border p-3 text-destructive">{error}</p>}
    {notice && <p role="status" className="rounded-lg border bg-card p-3">{notice}</p>}
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {stats.map(({ label, value, hint, icon: Icon, color, format }) => <div key={label} className="min-w-0 rounded-xl border bg-card p-4"
        style={{ backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${color} 7%, transparent), transparent 70%)` }}>
        <span className="inline-flex rounded-lg p-2" style={{ background: `${color}20`, color }}><Icon className="size-5" /></span>
        <p className="mt-2 text-sm text-muted-foreground">{label}</p>
        <p className="break-words text-xl font-semibold tracking-tight sm:text-2xl">{loading || error ? '—' : <AnimatedNumber value={value} format={format} />}</p>
        {label === 'Recurring expenses' ? <Link href="/erp/purchases/recurring-expenses" className="text-xs text-primary hover:underline">{hint}</Link> : <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>)}
    </div>

    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
      <div className="relative min-w-48 flex-1"><Search className="absolute start-3 top-2.5 size-4 text-muted-foreground" />
        <Input className="ps-9" aria-label="Search expenses" placeholder="Search expense number, payee, or description" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      <select aria-label="Expense category" className={selectClass} value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">All categories</option>{categories.map(([code, label]) => <option key={categoryKey(code)} value={categoryKey(code)}>{label}</option>)}
      </select>
      <select aria-label="Expense status" className={selectClass} value={status} onChange={(event) => setStatus(event.target.value)}>
        <option value="">All statuses</option><option value="Draft">Pending approval</option><option value="Posted">Posted</option>
      </select>
      <select aria-label="Expense period" className={selectClass} value={period} onChange={(event) => setPeriod(event.target.value)}>
        <option value="all">All dates</option><option value="month">This month</option>
      </select>
      <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setCategory(''); setStatus(''); setPeriod('all'); }}><RotateCcw className="me-1 size-4" />Reset</Button>
    </div>

    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2.3fr)_minmax(280px,1fr)]">
      <section className="overflow-hidden rounded-xl border bg-card">
        <header className="border-b p-4"><h2 className="font-semibold">{category ? categories.find(([code]) => categoryKey(code) === category)?.[1] || 'Filtered Expenses' : 'All Expenses'}</h2>
          <p role="status" className="mt-1 text-xs text-muted-foreground">{loading ? 'Loading…' : `${rows.length} ${rows.length === 1 ? 'expense' : 'expenses'}`}</p></header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] text-sm">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground"><tr>{['Expense #', 'Category', 'Description', 'Date', 'Amount', 'Paid from', 'Status', 'Actions'].map((label) => <th scope="col" className="px-3 py-3" key={label}>{label}</th>)}</tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id} className="border-t hover:bg-muted/35">
              <td className="p-3"><button type="button" className="whitespace-nowrap font-semibold text-primary hover:underline" onClick={() => open(row)}>{row.number}</button></td>
              <td className="p-3"><button type="button" aria-pressed={category === categoryKey(row.categoryCode)} className="text-start hover:underline aria-pressed:font-semibold" onClick={() => toggleCategory(categoryKey(row.categoryCode))}>{row.category}</button></td>
              <td className="p-3">{row.memo || row.contact}</td><td className="whitespace-nowrap p-3">{row.date}</td>
              <td className="whitespace-nowrap p-3 font-semibold tabular-nums">{money(row.amount)}</td><td className="p-3">{row.payment}</td>
              <td className="p-3"><span className="whitespace-nowrap rounded-full bg-muted px-2.5 py-1 text-xs">{row.status === 'Draft' ? 'Pending approval' : row.status}</span></td>
              <td className="p-3"><div className="flex gap-1"><Button size="icon" variant="ghost" aria-label="View or edit expense" onClick={() => open(row)}><Pencil className="size-4"/></Button>{row.status==='Draft'&&!row.journalId&&<Button size="icon" variant="ghost" aria-label="Delete draft expense" disabled={saving} onClick={()=>void deleteDraft(row)}><Trash2 className="size-4"/></Button>}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!loading && !rows.length && <p className="p-8 text-center text-sm text-muted-foreground">No expenses match the current filters.</p>}
      </section>
      <section className="rounded-xl border bg-card">
        <header className="flex items-start justify-between gap-2 border-b p-4">
          <div><h2 className="font-semibold">Expense by Category</h2><p className="mt-1 text-xs text-muted-foreground">{period === 'month' ? 'This month' : 'All dates'} · Posted expenses</p></div>
          {category && <Button variant="ghost" size="sm" onClick={() => setCategory('')}>Show all</Button>}
        </header>
        {breakdown.length ? <>
          <div className="relative h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart><Pie data={breakdown} dataKey="amount" nameKey="name" innerRadius="62%" outerRadius="85%"
                paddingAngle={breakdown.length > 1 ? 2 : 0} stroke="none" isAnimationActive={false}
                onClick={(_, index) => { const item = breakdown[index]; if (item) toggleCategory(item.key); }}>
                {breakdown.map((item) => <Cell key={item.key} fill={item.fill} opacity={!category || category === item.key ? 1 : .3} className="cursor-pointer" />)}
              </Pie><Tooltip formatter={(value: number | string) => money(Number(value))} contentStyle={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--border))' }} /></PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <p className="text-xl font-bold"><AnimatedNumber value={chartTotal} format={compact} /></p>
              <p className="max-w-24 truncate text-xs text-muted-foreground">{focused?.name || 'Total QAR'}</p>
            </div>
          </div>
          <div className="space-y-1 px-3 pb-4">{breakdown.map((item) => <button type="button" aria-pressed={category === item.key} onClick={() => toggleCategory(item.key)} key={item.key}
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-start text-sm hover:bg-muted aria-pressed:bg-accent">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.fill }} />
            <span className="flex-1">{item.name}</span><span className="shrink-0 font-medium tabular-nums">{money(item.amount)}</span>
          </button>)}</div>
        </> : <p className="p-5 text-sm text-muted-foreground">{loading ? 'Loading breakdown…' : 'No posted expenses for these filters.'}</p>}
      </section>
    </div>

  </section>;
}
