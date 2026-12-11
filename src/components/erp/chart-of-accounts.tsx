'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Folder, MoreHorizontal, Plus, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AccountActivity, chartOfAccountsPath } from './account-activity';
import { accountDescriptionSuggestion, accountNameSuggestions, writingHint } from './account-writing';
import { deleteChartAccount, ensureERPAccounts, isSystemERPAccount, listERPJournals, saveChartAccount, updateERPAccountStatus, type ERPAccount, type ERPAccountType, type ERPJournal } from '@/lib/erp-ledger';

const accountTypes: ERPAccountType[] = ['Asset', 'Liability', 'Equity', 'Income', 'Expense'];
const accountTints: Record<ERPAccountType, string> = {
  Asset: 'border-sky-200/80 bg-sky-50 dark:border-sky-400/20 dark:bg-sky-400/10',
  Liability: 'border-rose-200/80 bg-rose-50 dark:border-rose-400/20 dark:bg-rose-400/10',
  Equity: 'border-violet-200/80 bg-violet-50 dark:border-violet-400/20 dark:bg-violet-400/10',
  Income: 'border-emerald-200/80 bg-emerald-50 dark:border-emerald-400/20 dark:bg-emerald-400/10',
  Expense: 'border-amber-200/80 bg-amber-50 dark:border-amber-400/20 dark:bg-amber-400/10',
};
const money = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR' });
const selectClass = 'h-9 rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60';
type AccountDraft = Parameters<typeof saveChartAccount>[0] & { code: string };
type AccountRow = { account: ERPAccount; branches: boolean[]; hasChildren: boolean };

function ancestorIds(account: ERPAccount, byId: Map<string, ERPAccount>) {
  const ancestors = new Set<string>();
  let parentId = account.parentId;
  while (parentId && parentId !== account.id && !ancestors.has(parentId)) {
    const parent = byId.get(parentId);
    if (!parent) break;
    ancestors.add(parentId);
    parentId = parent.parentId;
  }
  return ancestors;
}

export default function ChartOfAccounts({ selectedId }: { selectedId?: string }) {
  const { dbUser } = useAuth();
  const admin = dbUser?.type === 'admin';
  const [accounts, setAccounts] = useState<ERPAccount[]>([]);
  const [journals, setJournals] = useState<ERPJournal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [draft, setDraft] = useState<AccountDraft | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ERPAccount | null>(null);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextAccounts, nextJournals] = await Promise.all([ensureERPAccounts(), listERPJournals()]);
      setAccounts(nextAccounts);
      setJournals(nextJournals);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the chart of accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (admin) void load(); }, [admin, load]);

  const byId = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);
  const selected = selectedId ? byId.get(selectedId) : undefined;
  const balances = useMemo(() => {
    const sums = new Map<string, number>();
    for (const journal of journals) {
      for (const line of journal.lines) {
        const account = byId.get(line.accountId);
        if (!account) continue;
        const debitNormal = account.type === 'Asset' || account.type === 'Expense';
        const delta = debitNormal ? line.debit - line.credit : line.credit - line.debit;
        sums.set(account.id, (sums.get(account.id) ?? 0) + delta);
      }
    }
    return sums;
  }, [byId, journals]);

  const term = search.trim().toLowerCase();
  const filtering = Boolean(term || type || status);
  const { rows, matchCount } = useMemo(() => {
    const matches = accounts.filter((account) => {
      const parent = account.parentId ? byId.get(account.parentId) : undefined;
      return (!type || account.type === type)
        && (!status || account.active === (status === 'active'))
        && (!term || [account.name, account.code, parent?.name, parent?.code].some((value) => value?.toLowerCase().includes(term)));
    });
    const visible = new Set(matches.map((account) => account.id));
    if (filtering) {
      for (const account of matches) {
        for (const id of ancestorIds(account, byId)) visible.add(id);
      }
    }

    const children = new Map<string | null, ERPAccount[]>();
    for (const account of accounts) {
      if (!visible.has(account.id)) continue;
      const parentId = account.parentId && account.parentId !== account.id && visible.has(account.parentId)
        ? account.parentId
        : null;
      const siblings = children.get(parentId) ?? [];
      siblings.push(account);
      children.set(parentId, siblings);
    }

    const rows: AccountRow[] = [];
    const visited = new Set<string>();
    const walk = (account: ERPAccount, branches: boolean[], hidden = false) => {
      if (visited.has(account.id)) return;
      visited.add(account.id);
      const nested = children.get(account.id) ?? [];
      if (!hidden) rows.push({ account, branches, hasChildren: nested.length > 0 });
      const hideChildren = hidden || (!filtering && collapsed.has(account.id));
      nested.forEach((child, index) => walk(child, [...branches, index < nested.length - 1], hideChildren));
    };
    for (const root of children.get(null) ?? []) walk(root, []);
    for (const account of accounts) {
      if (visible.has(account.id) && !visited.has(account.id)) walk(account, []);
    }
    return { rows, matchCount: matches.length };
  }, [accounts, byId, collapsed, filtering, status, term, type]);

  const parents = draft ? accounts.filter((account) =>
    account.type === draft.type && account.id !== draft.id && (account.active || account.id === draft.parentId)
      && (!draft.id || !ancestorIds(account, byId).has(draft.id)),
  ) : [];

  const nameSuggestions = draft ? accountNameSuggestions(draft.name, draft.type, accounts) : [];
  const nameHint = draft && writingHint(draft.name, false);
  const descriptionHint = draft && writingHint(draft.description, true);
  const descriptionSuggestion = draft && !draft.description.trim() && accountDescriptionSuggestion(draft.name, draft.type);

  function openEditor(account?: ERPAccount, parent?: ERPAccount) {
    setFormError('');
    setNotice('');
    setDraft({
      id: account?.id,
      name: account?.name ?? '',
      code: account?.code ?? '',
      type: account?.type ?? parent?.type ?? 'Expense',
      description: account?.description ?? '',
      parentId: account?.parentId ?? parent?.id ?? null,
    });
  }

  function patchDraft(patch: Partial<AccountDraft>) {
    setDraft((current) => current && { ...current, ...patch });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !admin || saving) return;
    setSaving(true);
    setFormError('');
    try {
      const code = await saveChartAccount(draft);
      if (draft.parentId) {
        const parent = byId.get(draft.parentId);
        const expanded = parent ? ancestorIds(parent, byId) : new Set<string>();
        expanded.add(draft.parentId);
        setCollapsed((current) => new Set([...current].filter((id) => !expanded.has(id))));
      }
      const action = draft.id ? 'Account updated' : draft.parentId ? 'Subaccount added' : 'Account added';
      setNotice(`${action} · ${code}`);
      setDraft(null);
      await load();
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Could not save this account.');
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(account: ERPAccount) {
    if (!admin || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await updateERPAccountStatus([account.id], !account.active);
      setNotice(`${account.name} ${account.active ? 'deactivated' : 'activated'}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not change the account status.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || !admin || saving) return;
    setSaving(true);
    setDeleteError('');
    setNotice('');
    try {
      await deleteChartAccount(pendingDelete.id);
      setNotice(`${pendingDelete.name} deleted.`);
      setPendingDelete(null);
      await load();
    } catch (cause) {
      setDeleteError(cause instanceof Error ? cause.message : 'Could not delete this account.');
    } finally {
      setSaving(false);
    }
  }

  if (!admin) return null;

  return (
    <div className="space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Chart of Accounts</h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading || saving}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
          <Button size="sm" onClick={() => openEditor()} disabled={loading || saving || Boolean(error)}>
            <Plus className="h-4 w-4" /> New Account
          </Button>
        </div>
      </header>

      {error && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border bg-card p-3 text-sm">{notice}</p>}

      {!selected && accounts.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {accountTypes.map((kind) => (
            <div key={kind} className={`flex min-h-24 min-w-0 flex-col justify-center rounded-xl border px-4 py-3 ${accountTints[kind]}`}>
              <dt className="text-sm font-semibold text-muted-foreground">{kind}</dt>
              <dd className="mt-1 break-words text-lg font-bold tabular-nums tracking-tight md:text-xl">
                {money.format(accounts.filter((account) => account.type === kind).reduce((sum, account) => sum + (balances.get(account.id) ?? 0), 0))}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {selectedId && !selected && !loading && !error && (
        <p role="status" className="rounded-lg border bg-card p-3 text-sm">Account unavailable. Select an account from the chart.</p>
      )}
      <div className={selected ? 'grid items-start gap-4 lg:grid-cols-[minmax(235px,1fr)_minmax(0,2.6fr)]' : undefined}>
      <section className={`min-w-0 overflow-hidden rounded-xl border bg-card ${selected ? 'order-2 lg:order-first' : ''}`} aria-label="Ledger accounts">
        <div className="flex flex-wrap items-center gap-2 border-b p-3">
          <div className="relative min-w-36 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <Input aria-label="Search accounts" placeholder="Search by name, code, or parent" className="h-9 pl-9" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <select aria-label="Filter by account type" className={selectClass} value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">All types</option>
            {accountTypes.map((kind) => <option key={kind}>{kind}</option>)}
          </select>
          <select aria-label="Filter by status" className={selectClass} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className={`w-full text-left text-sm ${selected ? 'min-w-0' : 'min-w-[800px]'}`}>
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3">Account name</th>
                {!selected && <>
                <th scope="col" className="px-3 py-3">Code</th>
                <th scope="col" className="px-3 py-3">Type</th>
                <th scope="col" className="px-3 py-3">Parent account</th>
                <th scope="col" className="px-3 py-3 text-right">Ledger balance</th>
                <th scope="col" className="px-3 py-3">Status</th>
                </>}
                <th scope="col" className="px-3 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ account, branches, hasChildren }) => {
                const parent = account.parentId ? byId.get(account.parentId) : undefined;
                const expanded = filtering || !collapsed.has(account.id);
                const Chevron = expanded ? ChevronDown : ChevronRight;
                return (
                  <tr key={account.id} className={`border-t hover:bg-muted/30 ${selectedId === account.id ? 'bg-primary/5' : ''}`}>
                    <th scope="row" className={`relative px-4 py-1.5 font-medium ${selected ? '' : 'min-w-52'}`}>
                      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4">
                        {branches.map((continues, index) => {
                          const branch = index === branches.length - 1;
                          const left = 14 + index * 22;
                          return (
                            <span key={index}>
                              {(branch || continues) && (
                                <span className={`absolute top-0 border-l border-muted-foreground/40 ${continues ? 'bottom-0' : 'h-1/2'}`} style={{ left }} />
                              )}
                              {branch && <span className="absolute top-1/2 w-[22px] border-t border-muted-foreground/40" style={{ left }} />}
                            </span>
                          );
                        })}
                        {hasChildren && expanded && <span className="absolute bottom-0 top-1/2 border-l border-muted-foreground/40" style={{ left: 14 + branches.length * 22 }} />}
                      </span>
                      <div className="relative flex min-h-8 items-center gap-1" style={{ paddingInlineStart: branches.length * 22 }}>
                        {hasChildren ? (
                          <Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0 bg-card text-muted-foreground" disabled={filtering}
                            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${account.name}`} aria-expanded={expanded}
                            onClick={() => setCollapsed((current) => {
                              const next = new Set(current);
                              if (expanded) next.add(account.id);
                              else next.delete(account.id);
                              return next;
                            })}>
                            <Chevron className="h-4 w-4" />
                          </Button>
                        ) : <span className="w-7 shrink-0" />}
                        {hasChildren && <Folder className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                        <Link href={{ pathname: chartOfAccountsPath, query: { account: account.id } }} scroll={false}
                          aria-current={selectedId === account.id ? 'page' : undefined}
                          className="min-w-0 break-words text-left text-sm font-normal leading-snug text-primary hover:underline">
                          {account.name}
                          {selected && <span className="block text-xs font-normal text-muted-foreground">{account.type} · {account.code}</span>}
                        </Link>
                      </div>
                    </th>
                    {!selected && <>
                    <td className="px-3 py-2 font-mono text-xs">{account.code}</td>
                    <td className="px-3 py-2">{account.type}</td>
                    <td className="px-3 py-2 text-muted-foreground">{parent?.name ?? '—'}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{money.format(balances.get(account.id) ?? 0)}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{account.active ? 'Active' : 'Inactive'}</td>
                    </>}
                    <td className="w-12 px-3 py-1">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" disabled={loading || saving} aria-label={`Actions for ${account.name}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => openEditor(account)}>Edit account</DropdownMenuItem>
                          <DropdownMenuItem disabled={!account.active} onSelect={() => openEditor(undefined, account)}>Add subaccount</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem onSelect={() => void changeStatus(account)}>
                            {account.active ? 'Deactivate' : 'Activate'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={isSystemERPAccount(account)}
                            className="text-destructive focus:text-destructive"
                            onSelect={() => { setDeleteError(''); setPendingDelete(account); }}
                          >
                            Delete account
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className="p-6 text-center text-sm text-muted-foreground">{loading ? 'Loading accounts…' : error ? 'Accounts could not be loaded.' : filtering ? 'No accounts match these filters.' : 'No accounts yet.'}</p>}
        <div className="flex flex-wrap justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
          <span>{matchCount} {matchCount === 1 ? 'account' : 'accounts'}{filtering ? ' match' : ''}</span>
          <span>Ledger balances reflect postings to each account.</span>
        </div>
      </section>
      {selected && (
        <AccountActivity key={selected.id} account={selected}
          parent={selected.parentId ? byId.get(selected.parentId) : undefined}
          journals={journals} onEdit={() => openEditor(selected)} />
      )}
      </div>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open && !saving) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {pendingDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>The account will be removed from the chart. You can delete unused accounts after moving or deleting any subaccounts.</AlertDialogDescription>
          </AlertDialogHeader>
          {deleteError && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{deleteError}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <Button type="button" variant="destructive" disabled={saving} onClick={() => void confirmDelete()}>
              {saving ? 'Deleting…' : 'Delete account'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open && !saving) setDraft(null); }}>
        {draft && (
          <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl">
            <DialogHeader>
              <DialogTitle>{draft.id ? 'Edit account' : draft.parentId ? 'New subaccount' : 'New account'}</DialogTitle>
              <DialogDescription>Choose an account of the same type as the parent to group it in the chart.</DialogDescription>
            </DialogHeader>
            <form onSubmit={save} className="space-y-4">
              <fieldset disabled={saving} className="space-y-4">
                {formError && <p role="alert" className="rounded-md border border-destructive/30 p-3 text-sm text-destructive">{formError}</p>}
                <div className="space-y-1">
                  <label htmlFor="chart-account-name" className="text-sm font-medium">Account name</label>
                  <Input id="chart-account-name" required spellCheck lang="en" autoComplete="off" value={draft.name}
                    aria-describedby={nameHint || nameSuggestions.length ? 'chart-name-help' : undefined}
                    onChange={(event) => patchDraft({ name: event.target.value })} />
                  {(nameHint || nameSuggestions.length > 0) && (
                    <div id="chart-name-help" className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                      <span>Suggestions</span>
                      {nameHint && <Button type="button" size="sm" variant="outline" className="h-auto min-h-7 whitespace-normal px-2 py-1 text-xs"
                        onClick={() => patchDraft({ name: nameHint.replacement })}>{nameHint.label}</Button>}
                      {nameSuggestions.map((name) => (
                        <Button key={name} type="button" size="sm" variant="outline" className="h-auto min-h-7 whitespace-normal px-2 py-1 text-xs"
                          onClick={() => patchDraft({ name })}>{name}</Button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1 text-sm font-medium">
                    <span>Account code</span>
                    <Input readOnly value={draft.id ? draft.code : 'Assigned on save'} />
                  </label>
                  <label className="block space-y-1 text-sm font-medium">
                    <span>Account type</span>
                    <select className={selectClass + ' w-full'} disabled={Boolean(draft.id)} value={draft.type} onChange={(event) => patchDraft({ type: event.target.value as ERPAccountType, parentId: null })}>
                      {accountTypes.map((kind) => <option key={kind}>{kind}</option>)}
                    </select>
                  </label>
                </div>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Parent account</span>
                  <select className={selectClass + ' w-full'} value={draft.parentId ?? ''} onChange={(event) => patchDraft({ parentId: event.target.value || null })}>
                    <option value="">None (top-level account)</option>
                    {draft.parentId && !parents.some((account) => account.id === draft.parentId) && <option value={draft.parentId}>Unavailable parent</option>}
                    {parents.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                  </select>
                </label>
                <div className="space-y-1">
                  <label htmlFor="chart-account-description" className="text-sm font-medium">Description</label>
                  <textarea id="chart-account-description" spellCheck lang="en"
                    aria-describedby={descriptionHint || descriptionSuggestion ? 'chart-description-help' : undefined}
                    className="min-h-20 w-full rounded-md border border-input bg-background p-2 text-sm" value={draft.description}
                    onChange={(event) => patchDraft({ description: event.target.value })} />
                  {(descriptionHint || descriptionSuggestion) && (
                    <div id="chart-description-help" className="space-y-1 text-xs text-muted-foreground">
                      {descriptionHint && (
                        <>
                          <p className="break-words whitespace-pre-wrap">{descriptionHint.replacement}</p>
                          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs"
                            onClick={() => patchDraft({ description: descriptionHint.replacement })}>{descriptionHint.label}</Button>
                        </>
                      )}
                      {descriptionSuggestion && (
                        <>
                          <p>{descriptionSuggestion}</p>
                          <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs"
                            onClick={() => patchDraft({ description: descriptionSuggestion })}>Use suggested description</Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </fieldset>
              <DialogFooter>
                <Button type="button" variant="outline" disabled={saving} onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save account'}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
