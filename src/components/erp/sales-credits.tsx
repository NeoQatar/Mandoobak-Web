'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/firebase';
import {
  createERPTransaction, ensureERPAccounts, listERPTransactions, nextERPDocumentNumber,
  settleSalesCredit, type ERPAccount, type ERPTransaction,
} from '@/lib/erp-ledger';

type Mode = 'new' | 'receive' | 'apply';
type Customer = { id: string; name: string };
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar' }).format(new Date());
const balance = (item: ERPTransaction) => Math.max(0, item.amount - (item.paidAmount ?? 0));
const money = (amount: number) => `QAR ${amount.toFixed(2)}`;
const field = 'block h-9 w-full rounded-md border bg-card px-2';

export default function SalesCredits({ retainer }: { retainer: boolean }) {
  const slug = retainer ? 'retainer-invoices' : 'credit-notes';
  const label = retainer ? 'Retainer Invoice' : 'Credit Note';
  const [rows, setRows] = useState<ERPTransaction[]>([]);
  const [accounts, setAccounts] = useState<ERPAccount[]>([]);
  const [bankCodes, setBankCodes] = useState<string[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [mode, setMode] = useState<Mode | null>(null);
  const [source, setSource] = useState<ERPTransaction>();
  const [customerId, setCustomerId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [bankCode, setBankCode] = useState('1000');
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [entries, chart, books, crm, banks] = await Promise.all([
        listERPTransactions(), ensureERPAccounts(), getDocs(collection(db, 'ERP_Customers')),
        getDocs(collection(db, 'CRM_Clients')), getDocs(collection(db, 'ERP_BankAccounts')),
      ]);
      setRows(entries);
      setAccounts(chart);
      const contacts = new Map<string, Customer>();
      for (const snapshot of [...crm.docs, ...books.docs]) {
        const data = snapshot.data();
        const name = String(data.displayName || data.legalName || data.companyName || data.name || '').trim();
        if (name) contacts.set(name.toLowerCase(), { id: snapshot.id, name });
      }
      setCustomers([...contacts.values()].sort((a, b) => a.name.localeCompare(b.name)));
      setBankCodes(['1000', ...banks.docs.map((entry) => String(entry.data().accountCode || ''))]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load Sales records.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  function open(next: Mode, row?: ERPTransaction) {
    setMode(next);
    setSource(row);
    setInvoiceId('');
    setAmount(next === 'receive' && row ? balance(row).toFixed(2) : '');
    setDate(today());
    setMemo('');
    setError('');
    setStatus('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const value = Math.round(Number(amount) * 100) / 100;
      if (!Number.isFinite(value) || value <= 0) throw new Error('Enter a positive amount.');
      if (mode === 'new') {
        const customer = customers.find((entry) => entry.id === customerId);
        if (!customer) throw new Error('Select a customer.');
        await createERPTransaction({
          number: await nextERPDocumentNumber(slug, retainer ? 'RET' : 'CN'),
          module: label, moduleSlug: slug, contact: customer.name, customerId,
          date, amount: value, memo, status: retainer ? 'Awaiting Payment' : 'Open',
          unusedAmount: retainer ? 0 : value,
          ...(!retainer ? { posting: { debitCode: '4050', creditCode: '2250' } } : {}),
        }, accounts);
      } else if (source && mode) {
        if (mode === 'apply' && !invoiceId) throw new Error('Choose an invoice.');
        await settleSalesCredit({
          sourceId: source.id, date, amount: value,
          ...(mode === 'apply' ? { invoiceId } : { bankCode }),
        }, accounts);
      }
      setStatus(mode === 'apply' ? 'Credit applied.' : mode === 'receive' ? 'Retainer payment recorded.' : `${label} created.`);
      setMode(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this transaction.');
    } finally {
      setSaving(false);
    }
  }

  const invoices = rows.filter((row) => row.moduleSlug === 'invoices' && row.journalId && row.customerId === source?.customerId &&
    !['Draft', 'Cancelled', 'Void', 'Voided'].includes(row.status) && balance(row) > 0);
  const records = rows.filter((row) => row.moduleSlug === slug);

  return <section className="space-y-4 p-4 md:p-6">
    <header className="flex items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{label}s</h1>
      <Button disabled={loading || saving} onClick={() => open('new')}>New {label}</Button>
    </header>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {status && <p role="status">{status}</p>}
    {mode && <form onSubmit={save} className="max-w-2xl space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">{mode === 'apply' ? `Apply ${source?.number}` : mode === 'receive' ? `Receive payment for ${source?.number}` : `New ${label}`}</h2>
      {mode === 'new' && <label className="block">Customer
        <select required className={field} value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
          <option value="">Select customer</option>
          {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
        </select>
      </label>}
      {mode === 'apply' && <label className="block">Open invoice
        <select required className={field} value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)}>
          <option value="">{invoices.length ? 'Select invoice' : 'No posted invoices with an open balance'}</option>
          {invoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number} · {money(balance(invoice))}</option>)}
        </select>
      </label>}
      {mode === 'receive' && <label className="block">Deposit to
        <select required className={field} value={bankCode} onChange={(event) => setBankCode(event.target.value)}>
          {accounts.filter((account) => account.active && bankCodes.includes(account.code)).map((account) => <option key={account.id} value={account.code}>{account.code} · {account.name}</option>)}
        </select>
      </label>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Date<Input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Amount (QAR)<Input required type="number" step="0.01" min="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      </div>
      {mode === 'new' && <label className="block">Notes<Input value={memo} onChange={(event) => setMemo(event.target.value)} /></label>}
      <div className="flex gap-2">
        <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => setMode(null)}>Cancel</Button>
      </div>
    </form>}
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full min-w-[660px] text-left text-sm">
        <thead className="bg-muted"><tr>{['Date', 'Number', 'Customer', 'Amount', 'Available', 'Status', 'Actions'].map((title) => <th className="p-3" key={title}>{title}</th>)}</tr></thead>
        <tbody>{records.map((row) => <tr className="border-t" key={row.id}>
          <td className="p-3">{row.date}</td><td className="p-3">{row.number}</td><td className="p-3">{row.contact}</td>
          <td className="p-3">{money(row.amount)}</td><td className="p-3">{money(row.unusedAmount ?? 0)}</td><td className="p-3">{row.status}</td>
          <td className="space-x-2 p-3">
            {retainer && row.customerId && balance(row) > 0 && <Button size="sm" variant="outline" disabled={saving} onClick={() => open('receive', row)}>Receive payment</Button>}
            {(row.unusedAmount ?? 0) > 0 && <Button size="sm" variant="outline" disabled={saving} onClick={() => open('apply', row)}>Apply to invoice</Button>}
          </td>
        </tr>)}
        {!records.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{loading ? 'Loading…' : `No ${label.toLowerCase()}s yet.`}</td></tr>}</tbody>
      </table>
    </div>
  </section>;
}
