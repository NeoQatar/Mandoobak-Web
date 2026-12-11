import LedgerReports from '@/components/erp/ledger-reports';
import { notFound } from 'next/navigation';
import UserDirectory from '@/components/user-directory';
import { erpNavigation } from '@/lib/erp-navigation';
import { AddBankingAccount, EditBankingAccount, BankingWorkspace } from '@/components/erp/banking-workspace';
import ExpenseWorkspace from '@/components/erp/expense-workspace';
import ChartOfAccounts from '@/components/erp/chart-of-accounts';
import ERPWorkspace from '@/components/erp/erp-workspace';
import SalesCredits from '@/components/erp/sales-credits';
import SalesWorkspace from '@/components/erp/sales-workspace';

export default async function ERPModulePage({
  params, searchParams,
}: {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<{ account?: string | string[] }>;
}) {
  const { path } = await params;
  const [sectionSlug, itemSlug, accountId] = path;
  const section = erpNavigation.find((entry) => entry.slug === sectionSlug);
  const item = section?.items.find((entry) => entry.slug === itemSlug);

  if (!section || !item || item.href) notFound();
  if (section.slug === 'banking' && item.slug === 'banking-overview' && accountId) {
    if (path.length === 4 && path[3] === 'edit' && accountId !== 'cash-ledger') return <EditBankingAccount key={accountId} id={accountId} />;
  }
  if (section.slug === 'banking' && item.slug === 'banking-overview' && path.length <= 3) {
    return <BankingWorkspace key={accountId || 'overview'} accountId={accountId} />;
  }
  if (path.length !== 2) notFound();
  if (sectionSlug === 'reports-and-analysis') return <LedgerReports key={item.slug} slug={item.slug} label={item.label} />;
  if (section.slug === 'human-resources' && item.slug === 'employees-roles-permissions') {
    return <UserDirectory scope="roles" />;
  }
  if (section.slug === 'banking' && item.slug === 'add-bank-account') return <AddBankingAccount />;
  if (section.slug === 'accountant' && item.slug === 'chart-of-accounts') {
    const { account } = await searchParams;
    return <ChartOfAccounts selectedId={typeof account === 'string' ? account : undefined} />;
  }
  if (section.slug === 'purchases' && item.slug === 'expenses') return <ExpenseWorkspace />;
  if (section.slug === 'sales') {
    if (item.slug === 'retainer-invoices' || item.slug === 'credit-notes') {
      return <SalesCredits key={item.slug} retainer={item.slug === 'retainer-invoices'} />;
    }
    return <SalesWorkspace key={item.slug} slug={item.slug as 'customers' | 'estimates' | 'invoices' | 'recurring-invoices' | 'payments-received'} />;
  }
  const { account } = item.slug === 'import-statement' ? await searchParams : {};
  return <ERPWorkspace key={item.slug} initialBankId={typeof account === 'string' ? account : undefined} item={{ section: section.label, label: item.label, slug: item.slug }} />;
}
