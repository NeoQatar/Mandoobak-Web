import { collection, deleteField, doc, getDoc, getDocs, getDocsFromServer, orderBy, query, runTransaction, serverTimestamp, where, writeBatch, type Transaction } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export type ERPAccountType = 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
export type ERPAccount = { id: string; code: string; name: string; type: ERPAccountType; active: boolean; description?: string; parentId?: string | null };
export type ERPJournalLine = { accountId: string; accountCode: string; accountName: string; debit: number; credit: number; memo?: string };
export type ERPJournal = { id: string; journalNumber: string; date: string; memo: string; sourceType: string; sourceId: string; status: 'Posted'; lines: ERPJournalLine[]; createdAt?: unknown };
export type ERPDocumentLine = { itemName: string; description?: string; quantity: number; rate: number; discountPercent?: number; amount: number; accountCode?: string };
export type ERPPaymentAllocation = { invoiceId: string; amount: number };
export type ERPTransaction = { id: string; number: string; module: string; moduleSlug?: string; contact: string; customerId?: string; companyName?: string; expenseAccountCode?: string; paymentAccountCode?: string; date: string; dueDate?: string; expiryDate?: string; amount: number; paidAmount?: number; status: string; memo?: string; subject?: string; referenceNumber?: string; salesperson?: string; terms?: string; customerNotes?: string; currency?: string; items?: ERPDocumentLine[]; frequency?: string; nextRunDate?: string; journalId?: string; accountId?: string; paymentMode?: string; bankCharges?: number; allocations?: ERPPaymentAllocation[]; unusedAmount?: number; attachments?: Array<{ name: string; url: string; path: string }>; createdAt?: unknown };

export const defaultAccounts: Omit<ERPAccount, 'id'>[] = [
  { code: '1000', name: 'Cash and Bank', type: 'Asset', active: true },
  { code: '1100', name: 'Accounts Receivable', type: 'Asset', active: true },
  { code: '1200', name: 'Other Current Assets', type: 'Asset', active: true },
  { code: '2000', name: 'Accounts Payable', type: 'Liability', active: true },
  { code: '2200', name: 'Client Retainers / Unearned Revenue', type: 'Liability', active: true },
  { code: '2250', name: 'Unapplied Customer Credits', type: 'Liability', active: true },
  { code: '2100', name: 'Taxes Payable', type: 'Liability', active: true },
  { code: '3000', name: 'Owner Equity', type: 'Equity', active: true },
  { code: '4000', name: 'Professional Services Revenue', type: 'Income', active: true },
  { code: '4050', name: 'Sales Returns and Credits', type: 'Income', active: true },
  { code: '4100', name: 'Foreign Exchange Gain', type: 'Income', active: true },
  { code: '6000', name: 'Operating Expenses', type: 'Expense', active: true },
  { code: '6100', name: 'Bank Fees', type: 'Expense', active: true },
  { code: '6200', name: 'Foreign Exchange Loss', type: 'Expense', active: true },
];

export async function listERPAccounts(): Promise<ERPAccount[]> {
  const snap = await getDocs(query(collection(db, 'ERP_Accounts'), orderBy('code')));
  const unique = new Map<string, ERPAccount>();
  snap.docs.forEach((d) => {
    if (d.data().deletedAt) return;
    const account = { id: d.id, ...d.data() } as ERPAccount;
    const current = unique.get(account.code);
    if (!current || (!current.active && account.active)) unique.set(account.code, account);
  });
  return [...unique.values()].sort((a, b) => a.code.localeCompare(b.code));
}

export async function ensureERPAccounts(): Promise<ERPAccount[]> {
  const existing = await listERPAccounts();
  const existingCodes = new Set(existing.map((account) => account.code));
  const missing = defaultAccounts.filter((account) => !existingCodes.has(account.code));
  const raw = await getDocs(query(collection(db, 'ERP_Accounts'), orderBy('code')));
  const duplicates = raw.docs.filter((entry) => {
    const data = entry.data();
    if (data.deletedAt) return false;
    const canonical = existing.find((account) => account.code === data.code);
    return canonical && canonical.id !== entry.id && data.duplicateOf !== canonical.id;
  });
  if (!missing.length && !duplicates.length) return existing;
  const batch = writeBatch(db);
  duplicates.forEach((entry) => {
    const canonical = existing.find((account) => account.code === entry.data().code);
    batch.update(entry.ref, { active: false, duplicateOf: canonical?.id, updatedAt: serverTimestamp() });
  });
  const refs = missing.map((account) => {
    const ref = doc(db, 'ERP_Accounts', `erp-account-${account.code}`);
    batch.set(ref, { ...account, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    return { id: ref.id, ...account };
  });
  await batch.commit();
  return [...existing, ...refs].sort((a, b) => a.code.localeCompare(b.code));
}

export async function assertERPPeriodOpen(date: string) {
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== date) throw new Error('Enter a valid accounting date.');
  const snap = await getDocsFromServer(collection(db, 'ERP_PeriodLocks'));
  const locked = snap.docs.some((entry) => {
    const data = entry.data();
    return data.active !== false && typeof data.periodStart === 'string' && typeof data.periodEnd === 'string' && date >= data.periodStart && date <= data.periodEnd;
  });
  if (locked) throw new Error(`The accounting period containing ${date} is locked.`);
}

export async function listERPTransactions(): Promise<ERPTransaction[]> {
  const snap = await getDocs(query(collection(db, 'ERP_Transactions'), orderBy('date', 'desc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ERPTransaction));
}

export async function listERPJournals(): Promise<ERPJournal[]> {
  const snap = await getDocs(query(collection(db, 'ERP_Journals'), orderBy('date', 'desc')));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as ERPJournal));
}

// Start above the built-in accounts and the bank and credit-card code ranges.
const chartCodeRanges: Record<ERPAccountType, readonly [number, number]> = {
  Asset: [1300, 1999],
  Liability: [2400, 2999],
  Equity: [3100, 3999],
  Income: [4200, 4999],
  Expense: [6300, 6999],
};

export async function saveChartAccount(input: {
  id?: string;
  name: string;
  type: ERPAccountType;
  description: string;
  parentId: string | null;
}): Promise<string> {
  const name = input.name.trim();
  if (!name) throw new Error('Enter an account name.');
  if (!Object.prototype.hasOwnProperty.call(chartCodeRanges, input.type)) throw new Error('Select an account type.');

  const accountRef = input.id ? doc(db, 'ERP_Accounts', input.id) : null;
  const [linkedBanks, usedCodes] = await Promise.all([
    accountRef ? getDocs(query(collection(db, 'ERP_BankAccounts'), where('accountId', '==', accountRef.id))) : null,
    accountRef ? null : getDocs(collection(db, 'ERP_Accounts')).then((snap) => new Set(snap.docs.map((entry) => entry.data().code))),
  ]);
  const counterRef = doc(db, 'ERP_Sequences', `chart-account-${input.type.toLowerCase()}`);

  return runTransaction(db, async (transaction) => {
    const existing = accountRef ? (await transaction.get(accountRef)).data() : undefined;
    if (accountRef && (!existing || existing.deletedAt)) throw new Error('This account no longer exists.');
    if (existing && existing.type !== input.type) {
      throw new Error('Existing account types are fixed to preserve ledger references.');
    }

    let parentId = input.parentId;
    const seen = new Set(accountRef ? [accountRef.id] : []);
    const newParentRef = input.parentId && input.parentId !== existing?.parentId
      ? doc(db, 'ERP_Accounts', input.parentId)
      : null;
    while (parentId) {
      if (seen.has(parentId)) throw new Error('An account cannot be placed under itself or one of its subaccounts.');
      seen.add(parentId);
      const parent = (await transaction.get(doc(db, 'ERP_Accounts', parentId))).data();
      if (!parent || parent.deletedAt || parent.type !== input.type) throw new Error('Choose a parent with the same account type.');
      if (parentId === input.parentId && !parent.active && parentId !== existing?.parentId) {
        throw new Error('Choose an active parent account.');
      }
      parentId = parent.parentId || null;
    }

    const details = { name, description: input.description.trim(), parentId: input.parentId, updatedAt: serverTimestamp() };
    if (accountRef && existing) {
      if (newParentRef) transaction.update(newParentRef, { updatedAt: serverTimestamp() });
      transaction.update(accountRef, details);
      for (const bank of linkedBanks?.docs ?? []) {
        if (bank.data().name !== name) transaction.update(bank.ref, { name, updatedAt: serverTimestamp() });
      }
      return existing.code;
    }

    const [first, last] = chartCodeRanges[input.type];
    const counter = await transaction.get(counterRef);
    const previous = Number(counter.data()?.lastNumber);
    const start = Number.isInteger(previous) && previous >= first ? previous + 1 : first;
    for (let number = start; number <= last; number++) {
      const code = String(number);
      if (usedCodes?.has(code)) continue;
      const nextRef = doc(db, 'ERP_Accounts', `erp-account-${code}`);
      if ((await transaction.get(nextRef)).exists()) continue;
      if (newParentRef) transaction.update(newParentRef, { updatedAt: serverTimestamp() });
      transaction.set(counterRef, { lastNumber: number, updatedAt: serverTimestamp() }, { merge: true });
      transaction.set(nextRef, { ...details, code, type: input.type, active: true, createdAt: serverTimestamp() });
      return code;
    }
    throw new Error(`No automatic account codes are available for ${input.type.toLowerCase()} accounts.`);
  });
}

export function isSystemERPAccount(account: ERPAccount) {
  return defaultAccounts.some(({ code }) => code === account.code);
}

export async function updateERPAccountStatus(ids: string[], active: boolean) {
  const refs = ids.map((id) => doc(db, 'ERP_Accounts', id));
  await runTransaction(db, async (transaction) => {
    const accounts = await Promise.all(refs.map((ref) => transaction.get(ref)));
    for (const account of accounts) {
      if (!account.exists() || account.data().deletedAt) {
        throw new Error('An account has been deleted. Refresh the Chart of Accounts.');
      }
      transaction.update(account.ref, { active, updatedAt: serverTimestamp() });
    }
  });
}

export async function deleteChartAccount(id: string) {
  const ref = doc(db, 'ERP_Accounts', id);
  await runTransaction(db, async (transaction) => {
    const account = (await transaction.get(ref)).data();
    if (!account || account.deletedAt) return;
    if (isSystemERPAccount({ id, ...account } as ERPAccount)) {
      throw new Error('System accounts are required by the ledger and cannot be deleted.');
    }
    if (account.lastPostedAt) throw new Error('This account has posted journal entries. Deactivate it to retain its history.');

    const [children, banks, duplicates, rules, preferences, journals, documents] = await Promise.all([
      getDocsFromServer(query(collection(db, 'ERP_Accounts'), where('parentId', '==', id))),
      getDocsFromServer(query(collection(db, 'ERP_BankAccounts'), where('accountId', '==', id))),
      getDocsFromServer(query(collection(db, 'ERP_Accounts'), where('code', '==', account.code))),
      getDocsFromServer(query(collection(db, 'ERP_TransactionRules'), where('accountCode', '==', account.code))),
      getDocsFromServer(query(collection(db, 'ERP_BankingPreferences'), where('accountCode', '==', account.code))),
      getDocsFromServer(collection(db, 'ERP_Journals')),
      getDocsFromServer(collection(db, 'ERP_Transactions')),
    ]);
    if (children.docs.some((child) => !child.data().deletedAt)) {
      throw new Error('Move or delete this account’s subaccounts first.');
    }
    if (!banks.empty) throw new Error('This account is linked to Banking and cannot be deleted.');
    if (duplicates.docs.some((entry) => entry.id !== id && !entry.data().deletedAt)) {
      throw new Error('This account code is shared by legacy records. Deactivate the account instead.');
    }
    if (!rules.empty || !preferences.empty) throw new Error('Remove this account from banking rules and preferences first.');
    const inJournal = journals.docs.some((entry) => (entry.data().lines as ERPJournalLine[] | undefined)?.some(
      (line) => line.accountId === id || line.accountCode === account.code,
    ));
    const inDocument = documents.docs.some((entry) => {
      const data = entry.data();
      return data.accountId === id || [data.accountCode, data.expenseAccountCode, data.paymentAccountCode].includes(account.code)
        || (data.items as ERPDocumentLine[] | undefined)?.some((line) => line.accountCode === account.code);
    });
    if (inJournal || inDocument) throw new Error('This account is used by accounting records. Deactivate it to retain its history.');

    // Keep the code reserved and preserve the original record for accounting history.
    transaction.update(ref, { active: false, deletedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
}

async function readPostingAccounts(transaction: Transaction, ids: string[]) {
  const accounts = await Promise.all([...new Set(ids)].map((id) => transaction.get(doc(db, 'ERP_Accounts', id))));
  for (const account of accounts) {
    if (!account.exists() || !account.data().active || account.data().deletedAt) {
      throw new Error('Journal lines must use active accounts in the Chart of Accounts.');
    }
  }
  return accounts;
}

function markAccountsPosted(transaction: Transaction, accounts: Awaited<ReturnType<typeof readPostingAccounts>>) {
  for (const account of accounts) {
    if (!account.data()?.lastPostedAt) transaction.update(account.ref, { lastPostedAt: serverTimestamp() });
  }
}

// Accept floating-point noise from line arithmetic, never fractional dirhams.
function cents(value: number) {
  const n = Math.round(value * 100);
  if (!Number.isSafeInteger(n) || Math.abs(value * 100 - n) > 1e-6 || value < 0)
    throw new Error('Enter a non-negative amount with at most two decimal places.');
  return n;
}

export function balancedLines(lines: ERPJournalLine[]) {
  let debit = 0, credit = 0;
  try {
    for (const line of lines) {
      const dr = cents(line.debit), cr = cents(line.credit);
      if (!line.accountId || Boolean(dr) === Boolean(cr)) return false;
      debit += dr;
      credit += cr;
    }
  } catch { return false; }
  return Number.isSafeInteger(debit) && debit > 0 && debit === credit;
}

export async function postERPJournal(input: Omit<ERPJournal, 'id' | 'createdAt' | 'status'>) {
  if (!balancedLines(input.lines)) throw new Error('Journal debits and credits must balance and be greater than zero.');
  await assertERPPeriodOpen(input.date);
  const journalRef = doc(collection(db, 'ERP_Journals'));
  await runTransaction(db, async (transaction) => {
    const postingAccounts = await readPostingAccounts(transaction, input.lines.map((line) => line.accountId));
    if (input.sourceId) {
      const source = await transaction.get(doc(db, 'ERP_Transactions', input.sourceId));
      if (!source.exists() || source.data().journalId) throw new Error('Source missing or already posted.');
    }
    const lines = input.lines.map(line => {
      const account = postingAccounts.find(entry => entry.id === line.accountId)!.data()!;
      return { ...line, accountCode: account.code, accountName: account.name, debit: cents(line.debit) / 100, credit: cents(line.credit) / 100 };
    });
    markAccountsPosted(transaction, postingAccounts);
    transaction.set(journalRef, { ...input, lines, status: 'Posted', createdAt: serverTimestamp() });
    if (input.sourceId) transaction.update(doc(db, 'ERP_Transactions', input.sourceId), { journalId: journalRef.id, status: 'Posted', updatedAt: serverTimestamp() });
  });
  return journalRef.id;
}

export async function createERPTransaction(input: Omit<ERPTransaction, 'id' | 'journalId' | 'createdAt' | 'status'> & { status?: string; appliesToId?: string; draftId?: string; sourceUpdate?: { id: string; field: 'status' | 'nextRunDate'; expected: string; value: string; }; posting?: { debitCode?: string; creditCode?: string; debitAmount?: number; creditAmount?: number; lines?: Array<{ accountCode: string; debit: number; credit: number; memo?: string }> } }, accounts: ERPAccount[]) {
  if (input.posting) await assertERPPeriodOpen(input.date);
  const transactionRef = input.draftId ? doc(db, 'ERP_Transactions', input.draftId) : doc(collection(db, 'ERP_Transactions'));
  let journalData: (Record<string, unknown> & { lines: ERPJournalLine[] }) | undefined;
  let journalRef: ReturnType<typeof doc> | undefined;
  const posting = input.posting;
  const appliesToId = input.appliesToId;
  const base = { ...input } as Record<string, unknown>;
  delete base.posting;
  delete base.appliesToId;
  delete base.draftId;
  delete base.sourceUpdate;
  for (const key of Object.keys(base)) if (base[key] === undefined) delete base[key];
  const record = { ...base, ...(appliesToId ? { appliesToId } : {}), status: input.status || (posting ? 'Posted' : 'Draft'), createdAt: serverTimestamp() };
  if (posting) {
    const amount = Number(input.amount);
    const lines: ERPJournalLine[] = posting.lines
      ? posting.lines.map((line) => {
        const account = accounts.find((a) => a.code === line.accountCode && a.active);
        if (!account) throw new Error(`Required active account ${line.accountCode} is missing from the Chart of Accounts.`);
        return { accountId: account.id, accountCode: account.code, accountName: account.name, debit: line.debit, credit: line.credit, memo: line.memo || input.memo || '' };
      })
      : (() => {
        const debit = accounts.find((a) => a.code === posting.debitCode && a.active);
        const credit = accounts.find((a) => a.code === posting.creditCode && a.active);
        if (!debit || !credit) throw new Error('Required active accounts are missing from the Chart of Accounts.');
        return [
          { accountId: debit.id, accountCode: debit.code, accountName: debit.name, debit: posting.debitAmount ?? amount, credit: 0, memo: input.memo || '' },
          { accountId: credit.id, accountCode: credit.code, accountName: credit.name, debit: 0, credit: posting.creditAmount ?? amount, memo: input.memo || '' },
        ];
      })();
    if (!balancedLines(lines)) throw new Error('Generated journal is not balanced.');
    journalRef = doc(collection(db, 'ERP_Journals'));
    journalData = {
      journalNumber: `GJ-${input.date.slice(0, 4)}-${journalRef.id.slice(0, 6).toUpperCase()}`,
      date: input.date, memo: `${input.module}: ${input.contact}`, sourceType: input.module,
      sourceId: transactionRef.id, status: 'Posted', lines, createdAt: serverTimestamp(),
    };
  }
  await runTransaction(db, async (transaction) => {
    const postingAccounts = journalData ? await readPostingAccounts(transaction, journalData.lines.map((line) => line.accountId)) : [];
    const draft = input.draftId ? await transaction.get(transactionRef) : undefined;
    if (draft && (!draft.exists() || draft.data().status !== 'Draft' || draft.data().journalId)) {
      throw new Error('This draft has already been posted or removed.');
    }
    const appliedRef = appliesToId ? doc(db, 'ERP_Transactions', appliesToId) : null;
    const applied = appliedRef ? (await transaction.get(appliedRef)).data() as ERPTransaction | undefined : undefined;
    if (input.sourceUpdate) {
      const { id, field, expected, value } = input.sourceUpdate;
      const ref = doc(db, 'ERP_Transactions', id);
      const source = (await transaction.get(ref)).data();
      if (!source || (source[field] ?? (field === 'nextRunDate' ? source.date : '')) !== expected) {
        throw new Error('This source transaction has already changed. Refresh and try again.');
      }
      transaction.update(ref, { [field]: value, updatedAt: serverTimestamp() });
    }
    if (appliedRef) {
      if (!applied?.journalId || applied.moduleSlug !== 'bills' ||
          ['Draft', 'Cancelled', 'Void', 'Voided'].includes(applied.status) ||
          applied.contact !== input.contact) throw new Error('Choose a posted bill for the same vendor.');
      const paidAmount = Math.round(((applied.paidAmount || 0) + input.amount) * 100) / 100;
      if (paidAmount > applied.amount + 0.005) throw new Error('The amount exceeds the open bill balance.');
      transaction.update(appliedRef, { paidAmount, status: paidAmount + 0.005 >= applied.amount ? 'Paid' : 'Partially Paid', updatedAt: serverTimestamp() });
    }
    markAccountsPosted(transaction, postingAccounts);
    if (journalRef && journalData) transaction.set(journalRef, journalData);
    const data = { ...record, ...(journalRef ? { journalId: journalRef.id } : {}) };
    if (draft) {
      const { createdAt, ...changes } = data;
      transaction.update(transactionRef, { ...changes, updatedAt: serverTimestamp() });
    } else transaction.set(transactionRef, data);
  });
  return { id: transactionRef.id, journalId: journalRef?.id };
}

export async function nextERPDocumentNumber(sequence: string, prefix: string): Promise<string> {
  const sequenceRef = doc(db, 'ERP_Sequences', sequence);
  return runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(sequenceRef);
    const next = Number(snapshot.data()?.lastNumber || 0) + 1;
    transaction.set(sequenceRef, { lastNumber: next, updatedAt: serverTimestamp() }, { merge: true });
    return `${prefix}-${String(next).padStart(6, '0')}`;
  });
}

export async function createERPPayment(input: {
  number: string;
  contact: string;
  customerId?: string;
  date: string;
  amount: number;
  bankCharges: number;
  paymentMode: string;
  accountId: string;
  accountCode: string;
  referenceNumber?: string;
  allocations: ERPPaymentAllocation[];
  notes?: string;
  attachments?: Array<{ name: string; url: string; path: string }>;
  sendThankYou?: boolean;
}, accounts: ERPAccount[]) {
  await assertERPPeriodOpen(input.date);
  const amount = cents(input.amount) / 100;
  const bankCharges = cents(input.bankCharges ?? 0) / 100;
  const allocated = input.allocations.reduce((sum, entry) => sum + cents(entry.amount), 0);
  if (new Set(input.allocations.map(entry => entry.invoiceId)).size !== input.allocations.length)
    throw new Error('Allocate each invoice only once per payment.');
  if (!amount || bankCharges > amount || allocated > cents(amount)) throw new Error('Check the payment amount, bank charges, and allocated total.');
  const cash = accounts.find((account) => account.code === input.accountCode && account.active);
  const receivable = accounts.find((account) => account.code === '1100' && account.active);
  const advance = accounts.find((account) => account.code === '2200' && account.active);
  const fees = accounts.find((account) => account.code === '6100' && account.active);
  if (!cash || !receivable || !advance || !fees) throw new Error('Required active accounts are missing from the Chart of Accounts.');
  const unusedAmount = (cents(amount) - allocated) / 100;
  const paymentRef = doc(collection(db, 'ERP_Transactions'));
  const journalRef = doc(collection(db, 'ERP_Journals'));
  const refs = input.allocations.map((allocation) => doc(db, 'ERP_Transactions', allocation.invoiceId));
  await runTransaction(db, async (transaction) => {
    const snapshots = await Promise.all(refs.map((reference) => transaction.get(reference)));
    const postingIds = [cash.id];
    if (bankCharges > 0) postingIds.push(fees.id);
    if (input.allocations.length) postingIds.push(receivable.id);
    if (unusedAmount > 0) postingIds.push(advance.id);
    const postingAccounts = await readPostingAccounts(transaction, postingIds);
    const lines: ERPJournalLine[] = [];
    if (amount > bankCharges) lines.push({ accountId: cash.id, accountCode: cash.code, accountName: cash.name, debit: (cents(amount) - cents(bankCharges)) / 100, credit: 0, memo: `Payment ${input.number}` });
    if (bankCharges > 0) lines.push({ accountId: fees.id, accountCode: fees.code, accountName: fees.name, debit: bankCharges, credit: 0, memo: `Bank charges — ${input.number}` });
    input.allocations.forEach((allocation, index) => {
      const snapshot = snapshots[index];
      if (!snapshot.exists()) throw new Error('An allocated invoice no longer exists.');
      const invoice = snapshot.data() as ERPTransaction;
      const alreadyPaid = Number(invoice.paidAmount || 0);
      const openBalance = Number(invoice.amount) - alreadyPaid;
      if (invoice.customerId !== input.customerId || invoice.moduleSlug !== 'invoices' || !invoice.journalId || ['Draft', 'Cancelled', 'Void', 'Voided'].includes(invoice.status) || allocation.amount <= 0 || allocation.amount > openBalance + 0.005) throw new Error(`Allocation exceeds the open balance for ${invoice.number}.`);
      lines.push({ accountId: receivable.id, accountCode: receivable.code, accountName: receivable.name, debit: 0, credit: allocation.amount, memo: `Applied to ${invoice.number}` });
      const nextPaid = (cents(alreadyPaid) + cents(allocation.amount)) / 100;
      transaction.update(refs[index], { paidAmount: nextPaid, status: nextPaid + 0.005 >= Number(invoice.amount) ? 'Paid' : 'Partially Paid', updatedAt: serverTimestamp() });
    });
    if (unusedAmount > 0) lines.push({ accountId: advance.id, accountCode: advance.code, accountName: advance.name, debit: 0, credit: unusedAmount, memo: `Unused customer credit — ${input.contact}` });
    if (!balancedLines(lines)) throw new Error('Payment journal is not balanced.');
    markAccountsPosted(transaction, postingAccounts);
    transaction.set(journalRef, {
      journalNumber: `GJ-${new Date(input.date).getFullYear()}-${journalRef.id.slice(0, 6).toUpperCase()}`,
      date: input.date,
      memo: `Payment received from ${input.contact}`,
      sourceType: 'Payment Received',
      sourceId: paymentRef.id,
      status: 'Posted',
      lines,
      createdAt: serverTimestamp(),
    });
    transaction.set(paymentRef, {
      number: input.number,
      module: 'Payment Received',
      moduleSlug: 'payments-received',
      contact: input.contact,
      customerId: input.customerId || '',
      date: input.date,
      amount,
      bankCharges,
      paymentMode: input.paymentMode,
      accountId: input.accountId,
      accountCode: input.accountCode,
      referenceNumber: input.referenceNumber || '',
      allocations: input.allocations,
      unusedAmount,
      status: 'Paid',
      memo: input.notes || '',
      attachments: input.attachments || [],
      sendThankYou: Boolean(input.sendThankYou),
      journalId: journalRef.id,
      createdAt: serverTimestamp(),
    });
  });
  return { id: paymentRef.id, journalId: journalRef.id, unusedAmount };
}

export type BankingKind = 'Bank' | 'Credit Card' | 'Debit Card';
export type BankingAccount = {
  id: string;
  accountId: string;
  accountCode: string;
  name: string;
  institution?: string;
  accountNumber?: string;
  lastFour?: string;
  color?: string;
  kind?: BankingKind;
  active?: boolean;
};

export function validBankColor(color: unknown): color is string {
  return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
}

export async function listBankingAccounts(): Promise<BankingAccount[]> {
  const snapshot = await getDocs(collection(db, 'ERP_BankAccounts'));
  return snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }) as BankingAccount)
    .sort((a, b) => a.name.localeCompare(b.name));
}

type BankingDetails = { name: string; institution: string; accountNumber: string; color?: string };

function bankDetails(input: BankingDetails, kind: BankingKind) {
  const name = input.name.trim();
  const accountNumber = input.accountNumber.replace(/[\s-]/g, '').toUpperCase();
  if (!name) throw new Error('Enter an account name.');
  if (input.color !== undefined && !validBankColor(input.color)) throw new Error('Choose a valid card color.');
  if (accountNumber && (kind === 'Bank' ? !/^[A-Z0-9]{4,34}$/.test(accountNumber) : !/^\d{4}$/.test(accountNumber))) {
    throw new Error(kind === 'Bank' ? 'Enter a valid account number or IBAN.' : 'Enter the last four digits of the card.');
  }
  return {
    name,
    institution: input.institution.trim(),
    lastFour: accountNumber.slice(-4),
    ...(kind === 'Bank' ? { accountNumber } : {}),
    ...(input.color ? { color: input.color } : {}),
  };
}

export async function getBankingAccount(id: string): Promise<BankingAccount | null> {
  const snapshot = await getDoc(doc(db, 'ERP_BankAccounts', id));
  return snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as BankingAccount : null;
}

export async function updateBankingAccount(id: string, input: BankingDetails) {
  const bankRef = doc(db, 'ERP_BankAccounts', id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(bankRef);
    if (!snapshot.exists()) throw new Error('This account no longer exists.');
    const account = snapshot.data() as BankingAccount;
    const kind = account.kind ?? 'Bank';
    const details = bankDetails(input, kind);
    const linkedRef = doc(db, 'ERP_Accounts', account.accountId);
    if (!(await transaction.get(linkedRef)).exists()) throw new Error('The linked chart account could not be found.');
    // Older records may have a saved suffix without the original bank account number.
    const preserveLegacySuffix = kind === 'Bank' && !account.accountNumber && !details.accountNumber && Boolean(account.lastFour);
    transaction.update(bankRef, {
      ...details,
      ...(preserveLegacySuffix ? { lastFour: account.lastFour } : {}),
      ...(kind !== 'Bank' ? { accountNumber: deleteField() } : {}),
      updatedAt: serverTimestamp(),
    });
    transaction.update(linkedRef, { name: details.name, updatedAt: serverTimestamp() });
  });
}

export async function addBankAccount(input: {
  name: string;
  institution: string;
  accountNumber: string;
  openingBalance: number;
  kind?: BankingKind;
  color?: string;
}, accounts: ERPAccount[]) {
  const amount = Math.round(input.openingBalance * 100) / 100;
  const kind = input.kind ?? 'Bank';
  if (!Number.isFinite(amount) || amount < 0 || !['Bank', 'Credit Card', 'Debit Card'].includes(kind)) {
    throw new Error('Enter a name, account type, and valid opening balance.');
  }
  const details = bankDetails(input, kind);
  const { name } = details;
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar' }).format(new Date());
  const equity = accounts.find((account) => account.code === '3000' && account.active);
  if (amount > 0) {
    if (!equity) throw new Error('An active Owner Equity account is required for the opening balance.');
    await assertERPPeriodOpen(date);
  }
  const card = kind === 'Credit Card';
  const prefix = card ? '23' : '10';
  const bankRef = doc(collection(db, 'ERP_BankAccounts'));
  const counterRef = doc(db, 'ERP_Sequences', `banking-account-${prefix}`);
  const journalRef = doc(collection(db, 'ERP_Journals'));
  const accountRecords = await getDocs(collection(db, 'ERP_Accounts'));
  const used = new Set(accountRecords.docs.map((entry) => entry.data().code));

  await runTransaction(db, async (transaction) => {
    const counter = await transaction.get(counterRef);
    let suffix = Number(counter.data()?.lastNumber || 0) + 1;
    let code = prefix + String(suffix).padStart(2, '0');
    let accountRef = doc(db, 'ERP_Accounts', `erp-account-${code}`);
    while (used.has(code) || (await transaction.get(accountRef)).exists()) {
      code = prefix + String(++suffix).padStart(2, '0');
      accountRef = doc(db, 'ERP_Accounts', `erp-account-${code}`);
    }
    const postingAccounts = amount > 0 && equity ? await readPostingAccounts(transaction, [equity.id]) : [];
    markAccountsPosted(transaction, postingAccounts);
    transaction.set(counterRef, { lastNumber: suffix, updatedAt: serverTimestamp() }, { merge: true });
    transaction.set(accountRef, {
      code, name, type: card ? 'Liability' : 'Asset', active: true,
      ...(amount > 0 ? { lastPostedAt: serverTimestamp() } : {}),
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    transaction.set(bankRef, {
      ...details, kind, openingBalance: amount,
      accountId: accountRef.id, accountCode: code, active: true, createdAt: serverTimestamp(),
    });
    if (amount > 0 && equity) {
      transaction.set(journalRef, {
        journalNumber: `GJ-${date.slice(0, 4)}-${journalRef.id.slice(0, 6).toUpperCase()}`,
        date, memo: `Opening balance — ${name}`, sourceType: 'Opening Balance', sourceId: bankRef.id,
        status: 'Posted', createdAt: serverTimestamp(),
        lines: [
          { accountId: accountRef.id, accountCode: code, accountName: name, debit: card ? 0 : amount, credit: card ? amount : 0 },
          { accountId: equity.id, accountCode: equity.code, accountName: equity.name, debit: card ? amount : 0, credit: card ? 0 : amount },
        ],
      });
    }
  });
  return bankRef.id;
}

export async function saveERPSetting(collectionName: string, data: Record<string, unknown>, id?: string) {
  const ref = id ? doc(db, collectionName, id) : doc(collection(db, collectionName));
  const batch = writeBatch(db);
  batch.set(ref, { ...data, updatedAt: serverTimestamp(), ...(!id ? { createdAt: serverTimestamp() } : {}) }, { merge: true });
  await batch.commit();
  return ref.id;
}

export async function settleSalesCredit(input: {
  sourceId: string;
  date: string;
  amount: number;
  bankCode?: string;
  invoiceId?: string;
}, accounts: ERPAccount[]) {
  const cents = Math.round(input.amount * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('Enter a positive amount.');
  await assertERPPeriodOpen(input.date);
  const sourceRef = doc(db, 'ERP_Transactions', input.sourceId);
  const invoiceRef = input.invoiceId ? doc(db, 'ERP_Transactions', input.invoiceId) : null;
  const journalRef = doc(collection(db, 'ERP_Journals'));
  await runTransaction(db, async (tx) => {
    const source = (await tx.get(sourceRef)).data() as ERPTransaction | undefined;
    const invoice = invoiceRef ? (await tx.get(invoiceRef)).data() as ERPTransaction | undefined : undefined;
    if (!source?.customerId || !['retainer-invoices', 'credit-notes'].includes(source.moduleSlug || '') || ['Draft', 'Cancelled', 'Void', 'Voided'].includes(source.status)) {
      throw new Error('This credit document is unavailable.');
    }
    const retainer = source.moduleSlug === 'retainer-invoices';
    const amount = cents / 100;
    const available = Math.round((source.unusedAmount ?? 0) * 100);
    let debit: string;
    let credit: string;
    let action: string;
    let nextInvoice: { paidAmount: number; status: string } | undefined;
    let nextSource: { unusedAmount: number; status: string; paidAmount?: number; journalId?: string };
    if (invoiceRef) {
      if (!invoice?.journalId || invoice.moduleSlug !== 'invoices' || invoice.customerId !== source.customerId ||
          ['Draft', 'Cancelled', 'Void', 'Voided'].includes(invoice.status)) throw new Error('Choose a posted invoice for the same customer.');
      const paid = Math.round((invoice.paidAmount || 0) * 100) + cents;
      if (cents > available || paid > Math.round(invoice.amount * 100)) throw new Error('The amount exceeds the available credit or open invoice balance.');
      debit = retainer ? '2200' : '2250';
      credit = '1100';
      action = 'Credit applied';
      nextInvoice = { paidAmount: paid / 100, status: paid >= Math.round(invoice.amount * 100) ? 'Paid' : 'Partially Paid' };
      nextSource = { unusedAmount: (available - cents) / 100, status: available === cents ? 'Applied' : 'Open' };
    } else {
      if (!retainer || !input.bankCode) throw new Error('Choose a deposit account.');
      const paid = Math.round((source.paidAmount || 0) * 100) + cents;
      if (paid > Math.round(source.amount * 100)) throw new Error('The amount exceeds the unpaid retainer.');
      debit = input.bankCode;
      credit = '2200';
      action = 'Retainer received';
      nextSource = { paidAmount: paid / 100, unusedAmount: (available + cents) / 100, status: 'Open', journalId: journalRef.id };
    }
    const lines = [debit, credit].map((code, index) => {
      const account = accounts.find((row) => row.code === code && row.active);
      if (!account) throw new Error(`Required active account ${code} is missing.`);
      return { accountId: account.id, accountCode: code, accountName: account.name, debit: index ? 0 : amount, credit: index ? amount : 0 };
    });
    if (!balancedLines(lines)) throw new Error('Journal is out of balance.');
    const postingAccounts = await readPostingAccounts(tx, lines.map((line) => line.accountId));
    markAccountsPosted(tx, postingAccounts);
    if (invoiceRef && nextInvoice) tx.update(invoiceRef, { ...nextInvoice, updatedAt: serverTimestamp() });
    tx.update(sourceRef, { ...nextSource, updatedAt: serverTimestamp() });
    tx.set(journalRef, {
      journalNumber: `GJ-${input.date.slice(0, 4)}-${journalRef.id.slice(0, 6).toUpperCase()}`,
      date: input.date, memo: `${action}: ${source.number}${invoice ? ' → ' + invoice.number : ''}`, lines,
      sourceType: action, sourceId: source.id || sourceRef.id, status: 'Posted', createdAt: serverTimestamp(),
    });
  });
}
