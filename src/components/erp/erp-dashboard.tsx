'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardSwitcher } from '@/components/dashboard-switcher';
import Link from 'next/link';
import { ArrowUpRight, Banknote, FileText, Receipt, RefreshCw, Wallet } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { Button } from '@/components/ui/button';
import { listBankingAccounts, listERPAccounts, listERPJournals, listERPTransactions, type BankingAccount, type ERPAccount, type ERPJournal, type ERPTransaction } from '@/lib/erp-ledger';

const currency = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR', maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 });
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const palette = ['#c8102e', '#80111f', '#f5a623', '#1976d2', '#15946b', '#7651b5'];
const fiscalYear = new Date().getFullYear();
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const startOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
const shiftDays = (date: string, days: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const daysBetween = (start: string, end: string) => Math.max(1, Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1);
const labelDate = (date: string, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const dateRange = (preset: string, customStart: string, customEnd: string, todayValue: string): [string, string] => {
  if (preset === 'This Week') { const d = new Date(`${todayValue}T12:00:00Z`); const offset = (d.getUTCDay() + 6) % 7; return [shiftDays(todayValue, -offset), todayValue]; }
  if (preset === 'Last Month') { const d = new Date(`${todayValue.slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); const start = d.toISOString().slice(0, 10); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return [start, d.toISOString().slice(0, 10)]; }
  if (preset === 'Custom Range' && customStart && customEnd && customStart <= customEnd) return [customStart, customEnd];
  if (preset === 'This Fiscal Year') return [`${fiscalYear}-01-01`, `${fiscalYear}-12-31`];
  return [startOfMonth(todayValue), todayValue];
};
const posted = (row: ERPTransaction) => Boolean(row.journalId) && !['Draft', 'Cancelled', 'Void', 'Voided'].includes(row.status);

export default function ERPDashboard() {
  const [records, setRecords] = useState<ERPTransaction[]>([]);
  const [journals, setJournals] = useState<ERPJournal[]>([]);
  const [accounts, setAccounts] = useState<ERPAccount[]>([]);
  const [banks, setBanks] = useState<BankingAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [salesRange, setSalesRange] = useState('This Month');
  const [customStart, setCustomStart] = useState(`${fiscalYear}-01-01`);
  const [customEnd, setCustomEnd] = useState(today());
  const [incomeBasis, setIncomeBasis] = useState<'Accrual' | 'Cash'>('Accrual');
  const [cashRange, setCashRange] = useState('This Fiscal Year');
  const [incomeRange, setIncomeRange] = useState('This Fiscal Year');
  const [expenseRange, setExpenseRange] = useState('This Fiscal Year');

  const load = useCallback(async () => {
    setLoading(true); setError(false);
    try {
      const [tx, jr, coa, bankRows] = await Promise.all([listERPTransactions(), listERPJournals(), listERPAccounts(), listBankingAccounts()]);
      setRecords(tx); setJournals(jr); setAccounts(coa); setBanks(bankRows.filter((row) => row.kind !== 'Credit Card' && row.active !== false));
    } catch { setError(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const day = today();
  const [salesFrom, salesTo] = dateRange(salesRange, customStart, customEnd, day);
  const salesRecords = records.filter((row) => row.moduleSlug === 'invoices' && posted(row) && row.date >= salesFrom && row.date <= salesTo);
  const totalSales = sum(salesRecords.map((row) => row.amount));
  const categories = useMemo(() => {
    const grouped = new Map<string, number>();
    salesRecords.forEach((row) => {
      const lines = row.items?.length ? row.items : [{ itemName: row.subject || row.module || 'Professional Services', amount: row.amount }];
      lines.forEach((line) => { const name = line.itemName?.trim() || 'Professional Services'; grouped.set(name, (grouped.get(name) || 0) + line.amount); });
    });
    return [...grouped.entries()].map(([name, amount], index) => ({ name, amount, percent: totalSales ? amount / totalSales * 100 : 0, fill: palette[index % palette.length] })).sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [salesRecords, totalSales]);
  const salesTrend = useMemo(() => {
    const span = daysBetween(salesFrom, salesTo);
    const buckets = Math.min(7, span);
    return Array.from({ length: buckets }, (_, index) => {
      const from = shiftDays(salesFrom, Math.floor(index * span / buckets));
      const to = shiftDays(salesFrom, Math.max(0, Math.floor((index + 1) * span / buckets) - 1));
      const matching = salesRecords.filter((row) => row.date >= from && row.date <= to);
      return { label: span <= 7 ? labelDate(from, { weekday: 'short' }) : `${labelDate(from)}–${labelDate(to)}`, amount: sum(matching.map((row) => row.amount)) };
    });
  }, [salesFrom, salesTo, salesRecords]);

  const cashCodes = useMemo(() => new Set(['1000', ...banks.map((bank) => bank.accountCode)]), [banks]);
  const byCode = useMemo(() => new Map(accounts.map((account) => [account.code, account])), [accounts]);
  const monthlyCash = useMemo(() => Array.from({ length: 12 }, (_, monthIndex) => {
    const month = String(monthIndex + 1).padStart(2, '0'); const key = `${fiscalYear}-${month}`;
    const lines = journals.filter((journal) => journal.date.startsWith(key)).flatMap((journal) => journal.lines.filter((line) => cashCodes.has(line.accountCode)));
    const incoming = sum(lines.map((line) => Math.max(0, line.debit - line.credit)));
    const outgoing = sum(lines.map((line) => Math.max(0, line.credit - line.debit)));
    return { month: key, label: new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(fiscalYear, monthIndex, 1))), incoming, outgoing, delta: incoming - outgoing };
  }), [journals, cashCodes]);
  const isIncome = (code: string) => byCode.get(code)?.type === 'Income';
  const isExpense = (code: string) => byCode.get(code)?.type === 'Expense';
  const incomeJournalLines = journals.flatMap((journal) => journal.lines.filter((line) => isIncome(line.accountCode)).map((line) => ({ ...line, date: journal.date })));
  const expenseJournalLines = journals.flatMap((journal) => journal.lines.filter((line) => isExpense(line.accountCode)).map((line) => ({ ...line, date: journal.date })));
  const [incomeFrom, incomeTo] = dateRange(incomeRange, customStart, customEnd, day);
  const [expenseFrom, expenseTo] = dateRange(expenseRange, customStart, customEnd, day);
  const [cashFrom, cashTo] = dateRange(cashRange, customStart, customEnd, day);
  const cashOpening = sum(journals.filter((journal) => journal.date < cashFrom).flatMap((journal) => journal.lines.filter((line) => cashCodes.has(line.accountCode)).map((line) => line.debit - line.credit)));
  const rangeCashLines = journals.filter((journal) => journal.date >= cashFrom && journal.date <= cashTo).flatMap((journal) => journal.lines.filter((line) => cashCodes.has(line.accountCode)));
  const incomingCash = sum(rangeCashLines.map((line) => Math.max(0, line.debit - line.credit)));
  const outgoingCash = sum(rangeCashLines.map((line) => Math.max(0, line.credit - line.debit)));
  const closingCash = cashOpening + incomingCash - outgoingCash;
  const selectedCashTrend = monthlyCash.filter((row) => row.month >= cashFrom.slice(0, 7) && row.month <= cashTo.slice(0, 7));
  const dateLabel = (date: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const incomeMonthly = useMemo(() => Array.from({ length: 12 }, (_, index) => {
    const month = `${fiscalYear}-${String(index + 1).padStart(2, '0')}`;
    const accrual = sum(incomeJournalLines.filter((line) => line.date.startsWith(month)).map((line) => line.credit - line.debit));
    const accrualExpense = sum(expenseJournalLines.filter((line) => line.date.startsWith(month)).map((line) => line.debit - line.credit));
    const cashIn = sum(records.filter((row) => row.moduleSlug === 'payments-received' && posted(row) && row.date.startsWith(month)).map((row) => row.amount));
    const cashOut = sum(records.filter((row) => ['expenses','payments-made'].includes(row.moduleSlug || '') && posted(row) && row.date.startsWith(month)).map((row) => row.amount));
    return { month, label: new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(fiscalYear, index, 1))), income: incomeBasis === 'Accrual' ? accrual : cashIn, expenses: incomeBasis === 'Accrual' ? accrualExpense : cashOut };
  }), [incomeJournalLines, expenseJournalLines, journals, cashCodes, incomeBasis, records]);
  const selectedIncomeTrend = incomeMonthly.filter((row) => row.month >= incomeFrom.slice(0, 7) && row.month <= incomeTo.slice(0, 7));
  const totalIncome = incomeBasis === 'Accrual'
    ? sum(incomeJournalLines.filter((line) => line.date >= incomeFrom && line.date <= incomeTo).map((line) => line.credit - line.debit))
    : sum(records.filter((row) => row.moduleSlug === 'payments-received' && posted(row) && row.date >= incomeFrom && row.date <= incomeTo).map((row) => row.amount));
  const totalExpenses = incomeBasis === 'Accrual'
    ? sum(expenseJournalLines.filter((line) => line.date >= incomeFrom && line.date <= incomeTo).map((line) => line.debit - line.credit))
    : sum(records.filter((row) => ['expenses','payments-made'].includes(row.moduleSlug || '') && posted(row) && row.date >= incomeFrom && row.date <= incomeTo).map((row) => row.amount));
  const expenseLinesInRange = expenseJournalLines.filter((line) => line.date >= expenseFrom && line.date <= expenseTo);
  const allExpenseTotal = sum(expenseLinesInRange.map((line) => line.debit - line.credit));
  const topExpenses = expenseLinesInRange.reduce<Array<{ name: string; amount: number }>>((rows, line) => {
    const name = line.accountName || 'Operating Expenses'; const found = rows.find((row) => row.name === name);
    if (found) found.amount += line.debit - line.credit; else rows.push({ name, amount: line.debit - line.credit });
    return rows;
  }, []).filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 5);

  const metrics = [
    { label: 'Invoiced this month', value: records.filter((row) => row.moduleSlug === 'invoices' && posted(row) && row.date.startsWith(day.slice(0, 7))).reduce((n, row) => n + row.amount, 0), href: '/erp/sales/invoices', icon: FileText },
    { label: 'Received this month', value: records.filter((row) => row.moduleSlug === 'payments-received' && posted(row) && row.date.startsWith(day.slice(0, 7))).reduce((n, row) => n + row.amount, 0), href: '/erp/sales/payments-received', icon: Banknote },
    { label: 'Open invoice balances', value: records.filter((row) => row.moduleSlug === 'invoices' && posted(row)).reduce((n, row) => n + Math.max(0, row.amount - (row.paidAmount ?? 0)), 0), href: '/erp/sales/invoices', icon: Wallet },
    { label: 'Open bill balances', value: records.filter((row) => row.moduleSlug === 'bills' && posted(row)).reduce((n, row) => n + Math.max(0, row.amount - (row.paidAmount ?? 0)), 0), href: '/erp/purchases/bills', icon: Receipt },
  ];
  const rangeOptions = ['This Week', 'This Month', 'Last Month', 'Custom Range'];
  const fiscalOptions = ['This Fiscal Year', 'This Month', 'Last Month'];
  const panel = 'rounded-[22px] border border-slate-200 bg-white shadow-[0_2px_12px_rgba(20,40,70,.04)]';
  const periodControl = (value: string, set: (v: string) => void, options: string[]) => <select aria-label="Reporting period" value={value} onChange={(event) => set(event.target.value)} className="h-10 rounded-full border border-slate-200 bg-white px-4 text-sm font-medium text-slate-600 outline-none focus:ring-2 focus:ring-rose-100">{options.map((option) => <option key={option}>{option}</option>)}</select>;

  return <section className="auditx-dashboard nad-glass-dashboard mx-auto min-h-full max-w-[1600px] space-y-5 bg-[#fafafa] p-4 text-foreground md:p-7">
    <DashboardSwitcher current="erp" />
    <header className="dashboard-banner nad-dashboard-hero flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 md:p-6"><div><h1 className="text-[28px] font-bold leading-tight tracking-tight">ERP Dashboard</h1><p className="mt-1 text-sm text-muted-foreground">Sales, cash position, income, and expenses at a glance.</p></div><div className="flex gap-2"><Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}><RefreshCw className="me-2 size-4"/>Refresh</Button><Button size="sm" asChild><Link href="/erp/accountant/chart-of-accounts">Chart of Accounts</Link></Button></div></header>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-card p-3 text-sm">Could not load ERP records. Select Refresh to try again.</p>}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">{metrics.map(({ label, value, href, icon: Icon }) => <Link key={label} href={href} className="dashboard-tile nad-glass-card nad-glass-metric rounded-xl border bg-card p-4"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><span className="rounded-lg bg-accent p-2 text-accent-foreground"><Icon className="size-4"/></span></div><p className="mt-2 text-[24px] font-bold tabular-nums tracking-tight">{loading || error ? '—' : <AnimatedNumber value={value} format={currency.format}/>}</p></Link>)}</div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(380px,.96fr)]">
      <section className={panel}><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-5"><div><h2 className="text-xl font-semibold tracking-tight">Sales Overview</h2><p className="mt-1 text-sm text-slate-500">{salesRange === 'Custom Range' ? `${salesFrom} – ${salesTo}` : salesRange}</p></div><div className="flex flex-wrap items-center gap-2">{rangeOptions.map((option) => <button key={option} type="button" onClick={() => setSalesRange(option)} className={`rounded-full px-3 py-2 text-sm font-medium transition ${salesRange === option ? 'bg-[#bd1020] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'}`}>{option}</button>)}</div></header>
        {salesRange === 'Custom Range' && <div className="flex flex-wrap gap-3 border-b border-slate-100 px-6 py-3"><label className="text-xs text-slate-500">From <input aria-label="Sales start date" type="date" value={customStart} onChange={(event) => setCustomStart(event.target.value)} className="ms-2 rounded-md border px-2 py-1 text-sm text-slate-700"/></label><label className="text-xs text-slate-500">To <input aria-label="Sales end date" type="date" value={customEnd} onChange={(event) => setCustomEnd(event.target.value)} className="ms-2 rounded-md border px-2 py-1 text-sm text-slate-700"/></label></div>}
        <div className="flex items-baseline gap-3 px-6 pt-5"><strong className="text-3xl font-bold tracking-tight">{loading || error ? '—' : currency.format(totalSales)}</strong><span className="text-sm text-slate-500">Total Sales</span></div>
        {loading ? <div className="m-6 h-64 animate-pulse rounded-xl bg-slate-50"/> : <div className="h-[280px] px-4 pb-3 pt-2"><ResponsiveContainer width="100%" height="100%"><AreaChart data={salesTrend} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}><defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#c8102e" stopOpacity={.2}/><stop offset="100%" stopColor="#c8102e" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#e8e8e8" strokeDasharray="4 5" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#737373', fontSize: 12 }}/><YAxis axisLine={false} tickLine={false} tick={{ fill: '#737373', fontSize: 11 }} tickFormatter={(value) => compact.format(Number(value))}/><Tooltip formatter={(value: number | string) => currency.format(Number(value))}/><Area type="monotone" dataKey="amount" name="Sales" stroke="#bd1020" strokeWidth={3} fill="url(#salesFill)"/></AreaChart></ResponsiveContainer></div>}
      </section>
      <section className={panel}><header className="border-b border-slate-100 px-6 py-5"><h2 className="text-xl font-semibold tracking-tight">Sales by Category</h2></header><div className="grid min-h-[350px] place-items-center p-4">{categories.length ? <div className="w-full"><div className="relative mx-auto h-[220px] w-full max-w-[300px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categories} dataKey="amount" nameKey="name" innerRadius={76} outerRadius={104} paddingAngle={3} stroke="none">{categories.map((row) => <Cell key={row.name} fill={row.fill}/>)}</Pie><Tooltip formatter={(value: number | string) => currency.format(Number(value))}/></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 grid place-content-center text-center"><span className="text-xs uppercase tracking-widest text-slate-500">Total</span><strong className="mt-1 text-xl">{currency.format(totalSales)}</strong></div></div><ul className="mt-3 space-y-3">{categories.map((row) => <li key={row.name} className="flex items-center justify-between gap-2 text-sm"><span className="flex min-w-0 items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{backgroundColor:row.fill}}/><span className="truncate">{row.name}</span></span><strong className="shrink-0">{currency.format(row.amount)}</strong><span className="w-12 shrink-0 text-right text-slate-500">{row.percent.toFixed(1)}%</span></li>)}</ul></div> : <p className="text-center text-sm text-slate-500">{loading ? 'Loading sales categories…' : 'No posted sales in this period.'}</p>}</div></section>
    </div>

    <section className={panel}><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-4"><h2 className="text-xl font-semibold tracking-tight">Cash Flow</h2>{periodControl(cashRange,setCashRange,fiscalOptions)}</header><div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(230px,.45fr)]"><div className="h-[300px] min-w-0"><ResponsiveContainer width="100%" height="100%"><AreaChart data={selectedCashTrend} margin={{top:8,right:8,bottom:0,left:0}}><defs><linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2684f4" stopOpacity={.15}/><stop offset="100%" stopColor="#2684f4" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#dce4f3" strokeDasharray="3 5" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{fill:'#586078',fontSize:12}}/><YAxis axisLine={false} tickLine={false} tick={{fill:'#586078',fontSize:11}} tickFormatter={(value)=>compact.format(Number(value))}/><Tooltip formatter={(value:number|string)=>currency.format(Number(value))}/><Area type="monotone" dataKey="delta" name="Net cash movement" stroke="#2583f2" strokeWidth={2} fill="url(#cashFill)"/></AreaChart></ResponsiveContainer></div><dl className="grid content-center gap-5">{[{label:`Cash as on ${dateLabel(cashFrom)}`,value:cashOpening,color:'#9d9db8'},{label:'Incoming',value:incomingCash,color:'#18b77d'},{label:'Outgoing',value:outgoingCash,color:'#d94b5c'},{label:`Cash as on ${dateLabel(cashTo)}`,value:closingCash,color:'#2583f2'}].map((row)=><div key={row.label} className="flex gap-3"><i className="mt-1.5 size-3 shrink-0 rounded" style={{backgroundColor:row.color}}/><dt className="min-w-0 flex-1 text-sm text-slate-600">{row.label}<dd className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{loading||error?'—':currency.format(row.value)}</dd></dt></div>)}</dl></div></section>

    <div className="grid gap-5 xl:grid-cols-2">
      <section className={panel}><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-4"><div><h2 className="text-xl font-semibold tracking-tight">Income and Expense</h2><p className="text-sm text-slate-500">{incomeRange}</p></div><div className="flex flex-wrap items-center gap-2"><div className="flex rounded-lg border bg-white p-1">{(['Accrual','Cash'] as const).map((basis)=><button key={basis} type="button" aria-pressed={incomeBasis===basis} onClick={()=>setIncomeBasis(basis)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${incomeBasis===basis?'bg-slate-200 text-slate-900':'text-slate-500 hover:bg-slate-50'}`}>{basis}</button>)}</div>{periodControl(incomeRange,setIncomeRange,fiscalOptions)}</div></header><div className="flex flex-wrap gap-6 px-6 py-4 text-sm">{[{label:'Total Income',value:totalIncome,color:'#18b77d'},{label:'Total Expenses',value:totalExpenses,color:'#d94b5c'}].map((row)=><div key={row.label}><span className="mb-1 flex items-center gap-2 text-slate-500"><i className="size-2.5 rounded-full" style={{backgroundColor:row.color}}/>{row.label}</span><strong className="text-xl">{loading||error?'—':currency.format(row.value)}</strong></div>)}</div><div className="h-[260px] px-4 pb-2"><ResponsiveContainer width="100%" height="100%"><BarChart data={selectedIncomeTrend} margin={{top:4,right:8,bottom:0,left:-12}}><CartesianGrid stroke="#e4e9f3" strokeDasharray="3 4" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false} tick={{fill:'#586078',fontSize:11}}/><YAxis axisLine={false} tickLine={false} tick={{fill:'#586078',fontSize:10}} tickFormatter={(value)=>compact.format(Number(value))}/><Tooltip formatter={(value:number|string)=>currency.format(Number(value))}/><Bar dataKey="income" name="Total Income" fill="#18b77d" radius={[3,3,0,0]}/><Bar dataKey="expenses" name="Total Expenses" fill="#d94b5c" radius={[3,3,0,0]}/></BarChart></ResponsiveContainer></div><p className="px-6 pb-5 text-xs text-slate-500">* Income and expense values displayed are exclusive of taxes.</p></section>
      <section className={panel}><header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-6 py-4"><h2 className="text-xl font-semibold tracking-tight">Top Expenses</h2>{periodControl(expenseRange,setExpenseRange,fiscalOptions)}</header>{topExpenses.length ? <div className="grid min-h-[360px] gap-5 p-5 md:grid-cols-[minmax(230px,.8fr)_minmax(0,1fr)]"><div className="relative h-[300px]"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={topExpenses} dataKey="amount" nameKey="name" innerRadius={76} outerRadius={112} paddingAngle={2} stroke="none">{topExpenses.map((row,index)=><Cell key={row.name} fill={palette[(index+1)%palette.length]}/>)}</Pie><Tooltip formatter={(value:number|string)=>currency.format(Number(value))}/></PieChart></ResponsiveContainer><div className="pointer-events-none absolute inset-0 grid place-content-center text-center"><span className="text-xs text-slate-500">All Expenses</span><strong className="mt-1 text-lg">{currency.format(allExpenseTotal)}</strong></div></div><ul className="grid content-center gap-5">{topExpenses.map((row,index)=><li key={row.name} className="flex items-center justify-between gap-3 text-sm"><span className="flex min-w-0 items-center gap-2 text-slate-600"><i className="size-3 shrink-0 rounded" style={{backgroundColor:palette[(index+1)%palette.length]}}/><span className="truncate">{row.name}</span></span><strong className="shrink-0">{currency.format(row.amount)}</strong></li>)}</ul></div> : <div className="grid min-h-[360px] place-items-center p-6 text-center text-sm text-slate-500">{loading?'Loading expenses…':'No posted expenses in this period.'}</div>}</section>
    </div>
    <div className="flex justify-end"><Link href="/erp/accountant/manual-journals" className="inline-flex items-center gap-1 text-sm font-semibold text-primary">Open journals <ArrowUpRight className="size-4"/></Link></div>
  </section>;
}
