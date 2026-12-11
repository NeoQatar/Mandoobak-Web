'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CreditCard, Landmark, Pencil, Plus, ReceiptText, Wallet } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '@/context/auth-context';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DashboardSwitcher } from '@/components/dashboard-switcher';
import {
  addBankAccount, ensureERPAccounts, getBankingAccount, updateBankingAccount, listBankingAccounts, listERPAccounts, listERPJournals,
  listERPTransactions, validBankColor, type BankingAccount, type BankingKind, type ERPJournal,
} from '@/lib/erp-ledger';

const root = '/erp/banking/banking-overview';
const colors = [
  ['Ocean', '#285fcd'], ['Emerald', '#137951'], ['Violet', '#7340cd'],
  ['Ruby', '#a32442'], ['Teal', '#087b89'], ['Amber', '#a45e16'],
] as const;
const qatarPalettes = [
  { label: 'QNB Blue', color: '#165eae', match: /\bqnb\b|qatar national bank/i },
  { label: 'Commercial Bank Burgundy', color: '#9e285b', match: /commercial bank|\bcbq\b/i },
  { label: 'Doha Bank Deep Blue', color: '#1e4b7b', match: /doha bank/i },
  { label: 'AlRayan Teal', color: '#00817d', match: /al[ -]?rayan|masraf/i },
] as const;

const colorFor = (account: BankingAccount) => {
  if (account.id === 'cash-ledger') return '#a45e16';
  if (validBankColor(account.color)) return account.color;
  const palette = qatarPalettes.find(({ match }) => match.test(`${account.name} ${account.institution || ''}`));
  if (palette) return palette.color;
  if (account.kind === 'Credit Card') return colors[2][1];
  if (account.kind === 'Debit Card') return colors[1][1];
  const variant = Array.from(account.accountCode || account.id).reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
  return colors[variant % colors.length][1];
};

function Watermark() {
  return <span aria-hidden="true" className="nad-bank-waves pointer-events-none absolute inset-0" />;
}

const summaryStyle = (color: string) => ({
  background: `radial-gradient(ellipse at 105% 95%, color-mix(in srgb, ${color} 23%, white), transparent 68%), linear-gradient(133deg, white, color-mix(in srgb, ${color} 10%, white))`,
  borderColor: `color-mix(in srgb, ${color} 27%, white)`,
  color: `color-mix(in srgb, ${color} 25%, #161d33)`,
});
function accountCardStyle(color: string) {
  const [red, green, blue] = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
  const light = red * .2126 + green * .7152 + blue * .0722 > 165;
  return {
    background: `linear-gradient(135deg, color-mix(in srgb, ${color} ${light ? 27 : 56}%, #0d1b33), color-mix(in srgb, ${color} ${light ? 17 : 38}%, #081226))`,
    borderColor: `color-mix(in srgb, ${color} 55%, #111b30)`,
  };
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const currency = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR' });
const money = (cents: number) => currency.format(cents / 100);
const selectClass = 'h-9 rounded-md border bg-card px-3 text-sm';
const dateAgo = (date: string, days: number) => {
  const value = new Date(date + 'T12:00:00Z');
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
};
const mask = (account: BankingAccount) => {
  const suffix = (account.lastFour || account.accountNumber || '').replace(/[^a-z0-9]/gi, '').slice(-4);
  return suffix ? `•••• ${suffix}` : account.accountCode;
};

type LedgerEntry = {
  id: string; date: string; reference: string; description: string; debit: number; credit: number;
  account: BankingAccount; balance: number; source: string;
};

function accountEntries(accounts: BankingAccount[], journals: ERPJournal[], references: Map<string, string>) {
  const byId = new Map(accounts.map((account) => [account.accountId, account]));
  const balances = new Map<string, number>();
  const entries: LedgerEntry[] = [];
  const ordered = [...journals].filter((journal) => journal.status === 'Posted').sort((a, b) => {
    const timestamp = (journal: ERPJournal) => (journal.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return a.date.localeCompare(b.date) || timestamp(a) - timestamp(b) || a.id.localeCompare(b.id);
  });
  for (const journal of ordered) {
    const totals = new Map<string, { account: BankingAccount; debit: number; credit: number }>();
    for (const line of journal.lines) {
      const account = byId.get(line.accountId);
      if (!account) continue;
      const amounts = totals.get(account.id) ?? { account, debit: 0, credit: 0 };
      amounts.debit += Math.round(line.debit * 100);
      amounts.credit += Math.round(line.credit * 100);
      totals.set(account.id, amounts);
    }
    for (const { account, debit, credit } of totals.values()) {
      const balance = (balances.get(account.id) ?? 0) + (account.kind === 'Credit Card' ? credit - debit : debit - credit);
      balances.set(account.id, balance);
      entries.push({
        account, debit, credit, balance, id: `${journal.id}:${account.id}`, date: journal.date,
        reference: references.get(journal.sourceId) || journal.journalNumber,
        description: journal.memo, source: journal.sourceType,
      });
    }
  }
  return { entries, balances };
}

function AccountCard({ account, balance }: { account: BankingAccount; balance: number }) {
  const kind = account.kind || 'Bank';
  const Icon = kind === 'Bank' ? Landmark : CreditCard;
  const href = `${root}/${encodeURIComponent(account.id)}`;
  const tint = colorFor(account);
  return (
    <article style={accountCardStyle(tint)} className="relative isolate w-full max-w-[360px] overflow-hidden rounded-2xl border text-white shadow-md transition-shadow hover:shadow-lg">
      <Watermark />
      <Link href={href} aria-label={`View ${account.name} transactions`}
        className="group relative flex aspect-[1.586] min-h-[152px] min-w-0 flex-col px-4 py-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
        <div className="flex items-start justify-between gap-2 pe-9">
          <span className="rounded-xl border border-white/20 bg-white/10 p-2"><Icon className="size-6" /></span>
          <span className="rounded-full bg-black/20 px-2 py-1 text-xs font-medium">{kind}</span>
        </div>
        <div className="mt-2 min-w-0">
          <p title={account.name} className="truncate text-base font-semibold">{account.name}</p>
          <p className="text-xs text-white/85">{mask(account)}</p>
        </div>
        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
          <div className="min-w-0">
            <p className="truncate text-xl font-bold leading-tight tabular-nums"><AnimatedNumber value={balance} format={money} /></p>
            <p className="text-xs text-white/85">{kind === 'Credit Card' ? 'Outstanding in books' : 'Balance in books'}</p>
          </div>
          <ArrowUpRight className="size-4 shrink-0 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100" aria-hidden />
        </div>
      </Link>
      <Link href={`${href}/edit`} aria-label={`Edit ${account.name}`} title="Edit account"
        className="absolute end-3 top-3 grid size-8 place-items-center rounded-lg border border-white/20 bg-white/10 hover:bg-white/25 focus-visible:outline focus-visible:outline-white">
        <Pencil className="size-3.5" />
      </Link>
    </article>
  );
}

const compactCardGroups: Record<number, { section: string; grid: string }> = {
  1: { section: 'xl:col-span-1', grid: 'xl:grid-cols-1' },
  2: { section: 'xl:col-span-2', grid: 'xl:grid-cols-2' },
  3: { section: 'xl:col-span-3', grid: 'xl:grid-cols-3' },
};

function AccountCardSection({ title, accounts, balanceOf, empty, shareRow }: {
  title: string;
  accounts: BankingAccount[];
  balanceOf: (account: BankingAccount) => number;
  empty: string;
  shareRow: boolean;
}) {
  const compact = shareRow ? compactCardGroups[accounts.length] : undefined;
  return (
    <section className={`min-w-0 space-y-2.5 ${compact?.section ?? ''}`}>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {accounts.length ? (
        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${compact?.grid ?? 'xl:grid-cols-4'}`}>
          {accounts.map((account) => <AccountCard key={account.id} account={account} balance={balanceOf(account)} />)}
        </div>
      ) : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

function SummaryTile({ label, value, icon: Icon, tint, href }: {
  label: string;
  value?: number;
  icon: typeof Wallet;
  tint: string;
  href?: string;
}) {
  const className = 'flex min-h-16 min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5';
  const content = (
    <>
      <span className="shrink-0 rounded-lg border border-white/80 bg-white/65 p-2"><Icon className="size-5" aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-xs font-medium">{label}</span>
        <span className="block break-words text-base font-bold tabular-nums xl:text-lg">
          {value === undefined ? '—' : <AnimatedNumber value={value} format={money} />}
        </span>
      </span>
      {href && <ArrowUpRight className="ms-auto size-3.5 shrink-0" aria-hidden />}
    </>
  );
  return href ? (
    <Link href={href} style={summaryStyle(tint)} className={`${className} transition-shadow hover:shadow-sm`}>
      {content}
    </Link>
  ) : <div style={summaryStyle(tint)} className={className}>{content}</div>;
}

export function BankingWorkspace({ accountId }: { accountId?: string }) {
  const { dbUser } = useAuth();
  const [data, setData] = useState<{ accounts: BankingAccount[]; cash?: BankingAccount; journals: ERPJournal[]; references: Map<string, string> }>();
  const [error, setError] = useState('');
  const [days, setDays] = useState(accountId ? 0 : 30);
  const [scope, setScope] = useState('');
  const [chart, setChart] = useState(true);
  const [search, setSearch] = useState('');
  const administrator = dbUser?.type === 'admin';

  useEffect(() => {
    if (!administrator) return;
    let current = true;
    void Promise.all([listBankingAccounts(), listERPAccounts(), listERPJournals(), listERPTransactions()])
      .then(([accounts, chartAccounts, journals, transactions]) => {
        if (!current) return;
        const cash = chartAccounts.find((account) => account.code === '1000');
        setData({
          accounts, journals, references: new Map(transactions.map((entry) => [entry.id, entry.number])),
          cash: cash && !accounts.some((account) => account.accountId === cash.id) ? {
            id: 'cash-ledger', accountId: cash.id, accountCode: cash.code, name: cash.name, active: cash.active,
          } : undefined,
        });
      }).catch(() => { if (current) setError('Could not load banking records. Refresh the page to try again.'); });
    return () => { current = false; };
  }, [administrator]);

  const ledger = useMemo(() => data && accountEntries(
    data.cash ? [data.cash, ...data.accounts] : data.accounts, data.journals, data.references,
  ), [data]);
  if (!administrator) return <p className="p-5">Banking requires a firm administrator account.</p>;
  if (error) return <p className="p-5" role="alert">{error}</p>;
  if (!data || !ledger) return <p className="p-5" role="status">Loading banking records…</p>;

  const accounts = data.cash ? [data.cash, ...data.accounts] : data.accounts;
  const selected = accounts.find((account) => account.id === (accountId || scope));
  if (accountId && !selected) return <section className="space-y-3 p-5">
    <h1 className="text-xl font-semibold">Account not found</h1><Link className="text-primary underline" href={root}>Back to Banking Overview</Link>
  </section>;
  const dates = dateFormat.format(new Date());
  const start = days ? dateAgo(dates, days - 1) : '';
  const scoped = ledger.entries.filter((row) => !selected || row.account.id === selected.id);
  const period = scoped.filter((row) => (!start || row.date >= start) && row.date <= dates);
  const balanceOf = (account: BankingAccount) => ledger.balances.get(account.id) ?? 0;
  const cash = data.cash ? balanceOf(data.cash) : 0;
  const deposits = data.accounts.filter((row) => row.kind !== 'Credit Card').reduce((sum, row) => sum + balanceOf(row), 0);
  const outstanding = data.accounts.filter((row) => row.kind === 'Credit Card').reduce((sum, row) => sum + balanceOf(row), 0);
  const chartDays = days || 30;
  const chartStart = dateAgo(dates, chartDays - 1);
  const series = { cash: 0, bank: 0, credit: 0, account: 0 };
  const movement = new Map<string, typeof series>();
  for (const row of scoped) {
    const key = selected ? 'account' : row.account.id === 'cash-ledger' ? 'cash' : row.account.kind === 'Credit Card' ? 'credit' : 'bank';
    const delta = row.account.kind === 'Credit Card' ? row.credit - row.debit : row.debit - row.credit;
    if (row.date < chartStart) series[key] += delta;
    else {
      const entry = movement.get(row.date) ?? { cash: 0, bank: 0, credit: 0, account: 0 };
      entry[key] += delta;
      movement.set(row.date, entry);
    }
  }
  const points = Array.from({ length: chartDays }, (_, index) => {
    const day = dateAgo(dates, chartDays - index - 1);
    const entry = movement.get(day);
    if (entry) for (const key of Object.keys(series) as (keyof typeof series)[]) series[key] += entry[key];
    return { day, ...series };
  });
  const seriesList = selected ? [{ key: 'account', label: selected.name, color: colorFor(selected) }]
    : [{ key: 'cash', label: 'Cash ledger', color: '#74849f' }, { key: 'bank', label: 'Bank and debit balances', color: '#17866e' }, { key: 'credit', label: 'Credit card outstanding', color: '#8052ce' }];
  const summary = accountId && selected ? [
    { label: selected.kind === 'Credit Card' ? 'Outstanding in books' : 'Balance in books', value: balanceOf(selected), icon: Wallet },
    { label: 'Debits in period', value: period.reduce((sum, row) => sum + row.debit, 0), icon: ArrowDownLeft },
    { label: 'Credits in period', value: period.reduce((sum, row) => sum + row.credit, 0), icon: ArrowUpRight },
  ] : [
    { label: 'Cash ledger', value: cash, icon: Wallet },
    { label: 'Bank and debit balance', value: deposits, icon: Landmark },
    { label: 'Credit card outstanding', value: outstanding, icon: CreditCard },
  ];
  const bankAccounts = data.accounts.filter((account) => !account.kind || account.kind === 'Bank');
  const paymentCards = data.accounts.filter((account) => account.kind === 'Credit Card' || account.kind === 'Debit Card');
  const shareCardRow = bankAccounts.length > 0 && paymentCards.length > 0 && data.accounts.length <= 4;
  const query = search.trim().toLowerCase();
  const rows = period.filter((row) => `${row.reference} ${row.description} ${row.account.name} ${row.source}`.toLowerCase().includes(query)).reverse();

  return <section className="mx-auto max-w-[1500px] space-y-5 p-4 md:p-6">
    <DashboardSwitcher current="banking" />
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {accountId && <Link href={root} className="mb-2 inline-block text-sm text-primary hover:underline">Banking Overview</Link>}
        <h1 className="text-[26px] font-semibold tracking-tight">{accountId ? selected?.name : 'Banking Overview'}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{accountId && selected ? `${selected.kind || 'Bank'} · ${mask(selected)} · Transactions in NAD AuditX` : 'Balances and transactions from your posted books.'}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {accountId && selected?.id !== 'cash-ledger' && <Button asChild variant="outline"><Link href={`${root}/${encodeURIComponent(accountId)}/edit`}><Pencil className="me-1.5 size-4" />Edit account</Link></Button>}
        <Button asChild variant="outline"><Link href="/erp/banking/transaction-rules">Manage Transaction Rules</Link></Button>
        {accountId && selected?.id !== 'cash-ledger'
          ? <Button asChild><Link href={`/erp/banking/import-statement?account=${encodeURIComponent(accountId)}`}>Import Statement</Link></Button>
          : <Button asChild><Link href="/erp/banking/add-bank-account"><Plus className="me-1.5 size-4" />Add Bank or Card</Link></Button>}
      </div>
    </header>
    <section aria-label="Balance summaries" className={`grid gap-2.5 sm:grid-cols-2 ${accountId ? 'lg:grid-cols-3' : 'lg:grid-cols-4'}`}>
      {summary.map(({ label, value, icon }, index) => (
        <SummaryTile key={label} label={label} value={value} icon={icon} tint={['#ad7222', '#187d78', '#7947a3'][index]} />
      ))}
      {!accountId && <SummaryTile label="Cash in hand" value={data.cash ? cash : undefined} icon={Wallet}
        tint="#a45e16" href={data.cash ? `${root}/cash-ledger` : undefined} />}
    </section>
    {!accountId && (
      <div className={`grid gap-x-4 gap-y-5 ${shareCardRow ? 'xl:grid-cols-4' : ''}`}>
        <AccountCardSection title="Bank accounts" accounts={bankAccounts} balanceOf={balanceOf} empty="No bank accounts yet." shareRow={shareCardRow} />
        <AccountCardSection title="Credit and debit cards" accounts={paymentCards} balanceOf={balanceOf} empty="No credit or debit cards yet." shareRow={shareCardRow} />
      </div>
    )}
    <section className="space-y-4 rounded-2xl border bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {accountId ? <h2 className="font-semibold">Account balance</h2> : <select aria-label="Balance overview account" className={selectClass} value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="">All accounts</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>}
        <select aria-label="Transaction date range" className={selectClass} value={days} onChange={(event) => setDays(Number(event.target.value))}>
          <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={0}>All transactions</option>
        </select>
      </div>
      <Button variant="ghost" size="sm" aria-expanded={chart} aria-controls="bank-balance-chart" onClick={() => setChart(!chart)}>{chart ? 'Hide' : 'Show'} balance chart{chart && !days ? ' · Last 30 days' : ''}</Button>
      {chart && <div id="bank-balance-chart">
        {scoped.length ? <>
          <div className="h-44 w-full md:h-52"><ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ right: 12, left: 3, top: 8 }}>
              <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
              <XAxis dataKey="day" minTickGap={26} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(value: string) => shortDate.format(new Date(value))} />
              <YAxis width={66} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} tickFormatter={(value: number) => new Intl.NumberFormat('en', { notation: 'compact' }).format(value / 100)} />
              <Tooltip formatter={(value: number | string) => money(Number(value))} contentStyle={{ background: 'hsl(var(--card))', borderColor: 'hsl(var(--border))' }} />
              {seriesList.map(({ key, label, color }) => <Line key={key} dataKey={key} name={label} stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer></div>
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">{seriesList.map(({ key, label, color }) => <span key={key} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: color }} />{label}</span>)}</div>
        </> : <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">The balance chart will appear when this ledger has posted entries.</p>}
      </div>}
    </section>
    <section className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div><h2 className="flex items-center gap-2 font-semibold"><ReceiptText className="size-4" />Transactions</h2><p className="mt-1 text-xs text-muted-foreground">{selected ? selected.name : 'All banking accounts'} · Posted journal entries</p></div>
        <Input className="max-w-60" aria-label="Search transactions" placeholder="Search transactions" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm">
        <thead className="bg-muted text-left text-xs text-muted-foreground"><tr>
          {['Date', 'Reference', 'Account', 'Description', 'Debit', 'Credit', 'Running balance'].map((label, index) => <th scope="col" key={label} className={`px-3 py-3 ${index >= 4 ? 'text-end' : ''}`}>{label}</th>)}
        </tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id} className="border-t">
          <td className="whitespace-nowrap px-3 py-3">{shortDate.format(new Date(row.date))} {row.date.slice(0, 4)}</td>
          <td className="whitespace-nowrap px-3 py-3 font-medium">{row.reference}</td>
          <td className="px-3 py-3"><Link className="text-primary hover:underline" href={`${root}/${encodeURIComponent(row.account.id)}`}>{row.account.name}</Link></td>
          <td className="px-3 py-3">{row.description}<div className="text-xs text-muted-foreground">{row.source}</div></td>
          <td className="whitespace-nowrap px-3 py-3 text-end tabular-nums">{row.debit ? money(row.debit) : '—'}</td>
          <td className="whitespace-nowrap px-3 py-3 text-end tabular-nums">{row.credit ? money(row.credit) : '—'}</td>
          <td className="whitespace-nowrap px-3 py-3 text-end font-medium tabular-nums">{money(row.balance)}</td>
        </tr>)}</tbody>
      </table></div>
      {!rows.length && <p className="p-5 text-center text-sm text-muted-foreground">No transactions match the current filters.</p>}
    </section>
  </section>;
}

export function AddBankingAccount() {
  return <BankingAccountForm />;
}

export function EditBankingAccount({ id }: { id: string }) {
  const { dbUser } = useAuth();
  const [account, setAccount] = useState<BankingAccount | null>();
  const [error, setError] = useState('');
  const administrator = dbUser?.type === 'admin';
  useEffect(() => {
    if (!administrator) return;
    let current = true;
    void getBankingAccount(id).then((record) => { if (current) setAccount(record); })
      .catch(() => { if (current) setError('Could not load this account. Refresh to try again.'); });
    return () => { current = false; };
  }, [administrator, id]);
  if (!administrator) return <p className="p-5">Banking requires a firm administrator account.</p>;
  if (error || account === null) return <p className="p-5" role="alert">{error || 'Account not found.'}</p>;
  if (!account) return <p className="p-5" role="status">Loading account…</p>;
  return <BankingAccountForm account={account} />;
}

function BankingAccountForm({ account }: { account?: BankingAccount }) {
  const router = useRouter();
  const { dbUser } = useAuth();
  const [kind, setKind] = useState<BankingKind>(account?.kind || 'Bank');
  const [color, setColor] = useState<string>(account ? colorFor(account) : colors[0][1]);
  const [name, setName] = useState(account?.name || '');
  const [institution, setInstitution] = useState(account?.institution || '');
  const [number, setNumber] = useState(() => {
    if (!account) return '';
    if (account.kind && account.kind !== 'Bank') return (account.lastFour || account.accountNumber || '').replace(/\D/g, '').slice(-4);
    return account.accountNumber || '';
  });
  const suffix = number.replace(/[^a-z0-9]/gi, '').slice(-4) || (kind === 'Bank' && !account?.accountNumber ? account?.lastFour : '');
  const returnPath = account ? `${root}/${encodeURIComponent(account.id)}` : root;
  const [openingBalance, setOpeningBalance] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || dbUser?.type !== 'admin') return;
    setSaving(true);
    setError('');
    try {
      const details = { name, institution, accountNumber: number, color };
      if (account) {
        await updateBankingAccount(account.id, details);
        router.refresh();
        router.push(returnPath);
        return;
      }
      const accounts = await ensureERPAccounts();
      const id = await addBankAccount({ ...details, kind, openingBalance: Number(openingBalance) }, accounts);
      router.push(`${root}/${encodeURIComponent(id)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add this account.');
      setSaving(false);
    }
  }

  if (dbUser?.type !== 'admin') return <p className="p-5">Banking requires a firm administrator account.</p>;
  return <section className="mx-auto max-w-[1080px] space-y-4 p-4 md:p-6">
    <header>
      <Link className="text-sm text-primary hover:underline" href={root}>Banking Overview</Link>
      <h1 className="mt-2 text-[26px] font-semibold tracking-tight">{account ? 'Edit Bank Account or Card' : 'Add Bank Account or Card'}</h1>
    </header>
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={save}>
        <label className="block space-y-1"><span className="text-sm font-medium">Account type</span>
          <select className={`${selectClass} w-full`} disabled={Boolean(account)} value={kind} onChange={(event) => { setKind(event.target.value as BankingKind); setNumber(''); }}>
            <option>Bank</option><option>Credit Card</option><option>Debit Card</option>
          </select>
        </label>
        <label className="block space-y-1"><span className="text-sm font-medium">Account name</span><Input required value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="block space-y-1"><span className="text-sm font-medium">Bank or issuer</span><Input value={institution} onChange={(event) => setInstitution(event.target.value)} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{kind === 'Bank' ? 'Bank account number or IBAN' : 'Card number (last four digits)'} <span className="text-muted-foreground">(optional)</span></span>
            <Input autoComplete="off" placeholder={kind === 'Bank' && !account?.accountNumber && account?.lastFour ? `Saved ending in ${account.lastFour}` : undefined} inputMode={kind === 'Bank' ? 'text' : 'numeric'} value={number}
              pattern={kind === 'Bank' ? undefined : '[0-9]{4}'} maxLength={kind === 'Bank' ? 50 : 4}
              onChange={(event) => setNumber(kind === 'Bank' ? event.target.value : event.target.value.replace(/\D/g, '').slice(0, 4))} />
          </label>
          {!account && <label className="block space-y-1"><span className="text-sm font-medium">{kind === 'Credit Card' ? 'Opening amount owed' : 'Opening balance'} (QAR)</span>
            <Input type="number" min="0" step=".01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} /></label>}
        </div>
        {!account && kind === 'Debit Card' && <p className="text-xs text-muted-foreground">This creates a separate card ledger. Record card activity once to avoid counting it twice.</p>}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Card color</legend>
          <div className="flex flex-wrap items-center gap-2">
            {colors.map(([label, value]) => <button type="button" key={value} title={label} aria-label={label} aria-pressed={color === value}
              className="size-8 rounded-full border ring-offset-2 ring-offset-card aria-pressed:ring-2 aria-pressed:ring-primary"
              style={{ backgroundColor: value }} onClick={() => setColor(value)} />)}
            <label className="flex items-center gap-2 rounded-md border px-2 py-1 text-sm">Custom
              <input className="size-7 cursor-pointer bg-transparent" aria-label="Custom card color" type="color" value={color} onChange={(event) => setColor(event.target.value)} />
            </label>
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Qatar bank palettes</legend>
          <div className="flex flex-wrap gap-2">
            {qatarPalettes.map(({ label, color: value }) => <Button key={label} type="button" size="sm" variant="outline"
              aria-pressed={color === value} className="gap-2 aria-pressed:border-primary aria-pressed:bg-accent" onClick={() => setColor(value)}>
              <span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: value }} />{label}
            </Button>)}
          </div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2 border-t pt-4"><Button type="submit" disabled={saving}>{saving ? 'Saving…' : account ? 'Save changes' : 'Save account'}</Button><Button asChild variant="outline"><Link href={returnPath}>Cancel</Link></Button></div>
      </form>
      <aside className="space-y-2">
        <p className="text-sm font-medium">Card preview</p>
        <div style={accountCardStyle(color)} className="relative isolate aspect-[1.586] overflow-hidden rounded-2xl border p-5 text-white shadow-md">
          <Watermark />
          <div className="relative space-y-3">
          <div className="flex items-center justify-between gap-2">{kind === 'Bank' ? <Landmark className="size-6" /> : <CreditCard className="size-6" />}<span className="text-xs text-white/85">{kind}</span></div>
          <p className="break-words font-semibold">{name.trim() || 'Account name'}</p>
          <p className="text-xs text-white/85">{[institution.trim(), suffix ? `•••• ${suffix}` : ''].filter(Boolean).join(' · ') || 'Bank or issuer'}</p>
          {!account && <p className="flex items-center justify-between text-xl font-semibold tabular-nums">{money(Math.round((Number(openingBalance) || 0) * 100))}<ArrowRight className="size-4" /></p>}
          </div>
        </div>
      </aside>
    </div>
  </section>;
}
