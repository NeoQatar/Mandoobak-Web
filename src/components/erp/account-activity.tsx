'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ERPAccount, ERPJournal } from '@/lib/erp-ledger';

const currency = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR' });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const batchSize = 10;
export const chartOfAccountsPath = '/erp/accountant/chart-of-accounts';

export function AccountActivity({ account, parent, journals, onEdit }: {
  account: ERPAccount;
  parent?: ERPAccount;
  journals: ERPJournal[];
  onEdit: () => void;
}) {
  const [visibleCount, setVisibleCount] = useState(batchSize);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const { entries, balance } = useMemo(() => {
    let balance = 0;
    const entries = journals.flatMap((journal) => {
      if (journal.status !== 'Posted') return [];
      const lines = journal.lines.filter((line) => line.accountId === account.id);
      if (!lines.length) return [];
      const debit = lines.reduce((sum, line) => sum + line.debit, 0);
      const credit = lines.reduce((sum, line) => sum + line.credit, 0);
      balance += Math.round(debit * 100) - Math.round(credit * 100);
      const details = [...new Set(lines.flatMap((line) => line.memo?.trim() || []))].join(' · ');
      return [{ journal, details, debit, credit }];
    });
    return { entries, balance };
  }, [account.id, journals]);

  return (
    <section aria-labelledby="account-activity-heading" className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4 md:p-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{account.type} · {account.code} · {account.active ? 'Active' : 'Inactive'}</p>
          <h2 id="account-activity-heading" ref={heading} tabIndex={-1} className="break-words text-xl font-bold tracking-tight focus:outline-none">{account.name}</h2>
          {parent && <p className="mt-1 text-sm text-muted-foreground">Parent account · {parent.name}</p>}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" onClick={onEdit}><Pencil className="size-4" /> Edit account</Button>
          <Button variant="ghost" size="icon" asChild><Link href={chartOfAccountsPath} scroll={false} aria-label="Close account activity"><X className="size-4" /></Link></Button>
        </div>
      </div>
      <div className="border-y bg-primary/5 px-4 py-4 md:px-5">
        <p className="text-sm font-medium text-muted-foreground">Closing balance</p>
        <p className="mt-1 text-2xl font-bold tabular-nums text-primary">
          {currency.format(Math.abs(balance) / 100)}
          {balance !== 0 && <span className="ms-2 text-sm font-semibold">{balance > 0 ? 'Dr' : 'Cr'}</span>}
        </p>
        {account.description && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{account.description}</p>}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 px-4 pb-3 pt-5 md:px-5">
        <h3 className="text-base font-semibold">Account transactions</h3>
        <p className="text-xs text-muted-foreground">{entries.length} posted {entries.length === 1 ? 'journal' : 'journals'} · QAR</p>
      </div>
      {entries.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[550px] text-left text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Date</th>
                  <th scope="col" className="px-3 py-2.5">Transaction details</th>
                  <th scope="col" className="px-3 py-2.5">Type</th>
                  <th scope="col" className="px-3 py-2.5 text-right">Debit</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {entries.slice(0, visibleCount).map(({ journal, details, debit, credit }) => (
                  <tr key={journal.id} className="border-t hover:bg-muted/30">
                    <td className="whitespace-nowrap px-4 py-3">{/^\d{4}-\d{2}-\d{2}$/.test(journal.date) && Number.isFinite(Date.parse(journal.date)) ? dateFormat.format(new Date(journal.date)) : journal.date}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium">{journal.memo || details || journal.journalNumber}</p>
                      {(journal.memo || details) && <p className="mt-1 font-mono text-xs text-muted-foreground">{journal.journalNumber}</p>}
                    </td>
                    <td className="px-3 py-3">{journal.sourceType || 'Journal'}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{debit ? currency.format(debit) : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{credit ? currency.format(credit) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {entries.length > visibleCount && (
            <div className="border-t px-4 py-3">
              <Button size="sm" variant="outline" onClick={() => setVisibleCount((count) => count + batchSize)}>Show more transactions</Button>
            </div>
          )}
        </>
      ) : <p className="border-t px-4 py-8 text-center text-sm text-muted-foreground">No posted transactions for this account.</p>}
    </section>
  );
}
