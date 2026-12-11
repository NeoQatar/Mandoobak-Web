'use client';

import { useEffect, useState } from 'react';
import { listBankingAccounts, listERPAccounts, listERPJournals, listERPTransactions, type ERPAccount, type ERPJournal, type ERPTransaction } from '@/lib/erp-ledger';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const money = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR' });
type Data = { bankIds: string[]; accounts: ERPAccount[]; journals: ERPJournal[]; transactions: ERPTransaction[] };
type Cell = string | number;

export default function LedgerReports({ slug, label }: { slug: string; label: string }) {
  const [data, setData] = useState<Data>({ bankIds: [], accounts: [], journals: [], transactions: [] });
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [filter, setFilter] = useState('');
  const [account, setAccount] = useState('');
  const [refresh, reload] = useState(0);
  const [state, setState] = useState('Loading report…');
  useEffect(() => {
    let disposed = false;
    setState('Loading report…');
    Promise.all([listERPAccounts(), listERPJournals(), listERPTransactions(), slug === 'bank-reports' ? listBankingAccounts() : []]).then(([accounts, journals, transactions, banks]) => {
      if (!disposed) { setData({ accounts, journals, transactions, bankIds: banks.map(b => b.accountId) }); setState(''); }
    }).catch(() => { if (!disposed) setState('Could not read report data. Check your access and refresh.'); });
    return () => { disposed = true; };
  }, [refresh, slug]);

  const inRange = (date: string) => (!start || date >= start) && (!end || date <= end);
  const entries = data.journals.filter(j => j.status === 'Posted' && inRange(j.date))
    .flatMap(j => j.lines.map(line => ({ j, line }))).filter(({ line }) => !account || line.accountId === account);
  let columns = ['Date', 'Journal', 'Account', 'Source', 'Description', 'Debit', 'Credit'];
  let rows: Cell[][] = entries.map(({ j, line }) => [j.date, j.journalNumber, line.accountName, j.sourceType, line.memo || j.memo, line.debit, line.credit]);
  let description = 'Posted journal lines in QAR';
  if (slug === 'financial-reports') {
    description = 'Trial balance · posted activity in the selected period';
    columns = ['Code', 'Account', 'Debit balance', 'Credit balance'];
    const net = new Map<string, number>();
    for (const { line } of entries) net.set(line.accountId, (net.get(line.accountId) || 0) + Math.round(line.debit * 100) - Math.round(line.credit * 100));
    rows = data.accounts.filter(a => net.has(a.id)).map(a => {
      const balance = net.get(a.id)! / 100;
      return [a.code, a.name, Math.max(0, balance), Math.max(0, -balance)];
    });
  } else if (slug === 'sales-reports' || slug === 'inventory-reports') {
    const invoices = data.transactions.filter(t => t.moduleSlug === 'invoices' && t.journalId && inRange(t.date) && !['Draft','Void','Voided','Cancelled'].includes(t.status));
    if (slug === 'sales-reports') {
      description = 'Posted invoices and current outstanding amounts';
      columns = ['Date', 'Invoice', 'Customer', 'Status', 'Invoiced', 'Outstanding'];
      rows = invoices.map(t => [t.date, t.number, t.contact, t.status, t.amount, Math.max(0, t.amount - (t.paidAmount || 0))]);
    } else {
      description = 'Invoiced items and quantities sold. Stock on hand requires opening counts and goods receipts.';
      columns = ['Date','Invoice','Item','Quantity','Sales'];
      rows = invoices.flatMap(t => (t.items || []).map(i => [t.date,t.number,i.itemName,String(i.quantity),i.amount]));
    }
  } else if (slug === 'bank-reports') {
    const bankIds = new Set([...data.bankIds, ...data.accounts.filter(a => a.code === '1000').map(a => a.id)]);
    rows = rows.filter((_, i) => bankIds.has(entries[i].line.accountId));
    description = 'Cash, bank and card journal entries in QAR';
  }
  const visible = rows.filter(row => row.join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  const invalid = start && end && start > end;
  const exportCsv = () => {
    const csv = [columns,...visible].map(row => row.map(value => {
      const safe = typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'"+value : String(value);
      return '"'+safe.replaceAll('"','""')+'"';
    }).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF',csv], {type:'text/csv;charset=utf-8'}));
    link.download = slug+'.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return <main className="space-y-5 p-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">{label}</h1><p className="text-sm text-muted-foreground">{description}</p></div>
      <div className="flex gap-2"><Button variant="outline" onClick={()=>reload(x=>x+1)}>Refresh</Button><Button disabled={!!state || !!invalid || !visible.length} onClick={exportCsv}>Export CSV</Button></div>
    </header>
    <div className="flex flex-wrap items-end gap-3 text-sm">
      <label>From<Input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>Through<Input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
      {slug === 'custom-reports' && <label>Account<select className="block h-10 rounded-md border bg-background px-3" value={account} onChange={e=>setAccount(e.target.value)}><option value="">All accounts</option>{data.accounts.map(a=><option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></label>}
      <label className="min-w-48 flex-1">Search<Input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Filter report rows"/></label>
    </div>
    {invalid || state || !visible.length ? <p role="status">{invalid ? 'End date must be on or after the start date.' : state || 'No matching entries.'}</p> :
      <div className="overflow-x-auto rounded-xl border bg-background"><table className="w-full text-left text-sm"><thead className="bg-muted"><tr>{columns.map(c=><th className="p-3" key={c}>{c}</th>)}</tr></thead>
        <tbody>{visible.map((row,i)=><tr className="border-t" key={i}>{row.map((v,k)=><td className="p-3 tabular-nums" key={k}>{typeof v==='number'?money.format(v):v}</td>)}</tr>)}</tbody>
        <tfoot className="border-t font-semibold">{<tr>{columns.map((c,k)=><td key={c} className="p-3">{k===0 ? visible.length+' rows' : typeof visible[0][k]==='number' ? money.format(visible.reduce((sum,r)=>sum+Math.round(Number(r[k])*100),0)/100) : ''}</td>)}</tr>}</tfoot>
      </table></div>}
  </main>;
}
