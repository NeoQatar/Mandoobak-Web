'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, deleteDoc, doc, getDocs, updateDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Plus, Search, MoreHorizontal, Pencil, RefreshCw, ArrowRight, Copy, Trash2 } from 'lucide-react';
import { db, storage } from '@/lib/firebase';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ERPAccount, ERPDocumentLine, ERPTransaction, createERPTransaction, createERPPayment, ensureERPAccounts, listERPAccounts, listERPTransactions, nextERPDocumentNumber, saveERPSetting } from '@/lib/erp-ledger';

type SalesSlug = 'customers' | 'estimates' | 'invoices' | 'recurring-invoices' | 'payments-received';
type Customer = { id: string; displayName: string; companyName: string; email: string; mobilePhone: string; workPhone: string; status: string; source: 'books' | 'crm'; raw: Record<string, unknown> };
type ItemDraft = { itemName: string; description: string; quantity: string; rate: string; discountPercent: string; accountCode: string };
type AllocationDraft = { invoiceId: string; amount: string };
type UploadedFile = { name: string; url: string; path: string };

const today = () => new Date().toISOString().slice(0, 10);
const money = (value: number) => new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
const itemAmount = (row: ItemDraft) => Math.round(Math.max(0, (Number(row.quantity) || 0) * (Number(row.rate) || 0) * (1 - (Number(row.discountPercent) || 0) / 100)) * 100) / 100;
const blankItem = (code = '4000'): ItemDraft => ({ itemName: '', description: '', quantity: '1', rate: '', discountPercent: '0', accountCode: code });
const docPrefixes: Record<string, string> = { estimates: 'EST', invoices: 'INV', 'recurring-invoices': 'RINV', 'payments-received': 'PAY' };

function customerFrom(data: Record<string, unknown>, id: string, source: Customer['source']): Customer {
  const contacts = Array.isArray(data.contacts) ? data.contacts as Array<Record<string, unknown>> : [];
  const primary = contacts.find((contact) => contact.isPrimary) || contacts[0] || {};
  const displayName = String(data.displayName || data.legalName || data.companyName || data.name || `${data.firstName || ''} ${data.lastName || ''}`.trim());
  return {
    id,
    displayName,
    companyName: String(data.companyName || data.legalName || displayName),
    email: String(data.email || primary.email || ''),
    mobilePhone: String(data.mobilePhone || data.phone || primary.phone || ''),
    workPhone: String(data.workPhone || ''),
    status: String(data.status || 'Active'),
    source,
    raw: data,
  };
}

function totalFor(items: ERPDocumentLine[]) { return items.reduce((sum, item) => sum + item.amount, 0); }

export default function SalesWorkspace({ slug }: { slug: SalesSlug }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<ERPTransaction[]>([]);
  const [accounts, setAccounts] = useState<ERPAccount[]>([]);
  const [banks, setBanks] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [view, setView] = useState(slug === 'customers' ? 'Active' : 'All');
  const [editor, setEditor] = useState(false);
  const [addingCustomerToDocument, setAddingCustomerToDocument] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [customerType, setCustomerType] = useState<'Business' | 'Individual'>('Business');
  const [salutation, setSalutation] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [mobilePhone, setMobilePhone] = useState('');
  const [workPhone, setWorkPhone] = useState('');
  const [currency, setCurrency] = useState('QAR');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [paymentTerms, setPaymentTerms] = useState('Due on Receipt');
  const [customerLanguage, setCustomerLanguage] = useState('English');
  const [portalEnabled, setPortalEnabled] = useState(false);
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerRemarks, setCustomerRemarks] = useState('');
  const [customerTab, setCustomerTab] = useState('Other Details');

  const [documentId, setDocumentId] = useState('');
  const [number, setNumber] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [documentDate, setDocumentDate] = useState(today());
  const [dueDate, setDueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [salesperson, setSalesperson] = useState('');
  const [subject, setSubject] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [documentFiles, setDocumentFiles] = useState<File[]>([]);
  const [terms, setTerms] = useState('');
  const [items, setItems] = useState<ItemDraft[]>([blankItem()]);
  const [frequency, setFrequency] = useState('Monthly');
  const [nextRunDate, setNextRunDate] = useState(today());

  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentNumber, setPaymentNumber] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [bankCharges, setBankCharges] = useState('0');
  const [paymentMode, setPaymentMode] = useState('Bank Transfer');
  const [depositAccountId, setDepositAccountId] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentFiles, setPaymentFiles] = useState<File[]>([]);
  const [sendThankYou, setSendThankYou] = useState(false);
  const [receivedFullAmount, setReceivedFullAmount] = useState(false);
  const [subTab, setSubTab] = useState('Other Details');
  const [editingRecord, setEditingRecord] = useState<ERPTransaction | null>(null);
  const [previewRecord, setPreviewRecord] = useState<ERPTransaction | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      await ensureERPAccounts();
      const [customerSnap, crmSnap, tx, coa, bankSnap] = await Promise.all([
        getDocs(collection(db, 'ERP_Customers')),
        getDocs(collection(db, 'CRM_Clients')),
        listERPTransactions(),
        listERPAccounts(),
        getDocs(collection(db, 'ERP_BankAccounts')),
      ]);
      const booksCustomers = customerSnap.docs.map((record) => customerFrom(record.data(), record.id, 'books'));
      const known = new Set(booksCustomers.map((customer) => customer.displayName.toLowerCase()));
      const crmCustomers = crmSnap.docs.map((record) => customerFrom(record.data(), record.id, 'crm')).filter((customer) => customer.displayName && !known.has(customer.displayName.toLowerCase()));
      setCustomers([...booksCustomers, ...crmCustomers]);
      setTransactions(tx); setAccounts(coa); setBanks(bankSnap.docs.map((record) => ({ id: record.id, ...record.data() })).filter((record: Record<string, unknown>) => record.kind !== 'Credit Card'));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load Sales records.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const selectedCustomer = customers.find((customer) => customer.id === customerId);
  const customerInvoices = useMemo(() => transactions.filter((record) => record.moduleSlug === 'invoices' && Boolean(record.journalId) && record.customerId === customerId && !['Draft', 'Cancelled'].includes(record.status)), [transactions, customerId]);
  const totals = useMemo(() => {
    const due = (customer: Customer) => transactions.filter((record) => record.moduleSlug === 'invoices' && Boolean(record.journalId) && record.status !== 'Cancelled' && record.customerId === customer.id).reduce((sum, record) => sum + Math.max(0, Number(record.amount) - Number(record.paidAmount || 0)), 0);
    const credits = (customer: Customer) => transactions.filter((record) => ['payments-received', 'retainer-invoices', 'credit-notes'].includes(record.moduleSlug || '') && Boolean(record.journalId) && record.customerId === customer.id).reduce((sum, record) => sum + Number(record.unusedAmount || 0), 0);
    return { due, credits };
  }, [transactions]);

  const openCustomer = (record?: Customer) => {
    setError(''); setNotice(''); setCustomerTab('Other Details');
    const data = record?.raw || {};
    const contactName = String(data.firstName || '');
    const fullContact = String(data.contacts && Array.isArray(data.contacts) ? ((data.contacts[0] as Record<string, unknown>)?.name || '') : '');
    setCustomerId(record?.source === 'books' ? record.id : '');
    setCustomerType(String(data.customerType || 'Business') === 'Individual' ? 'Individual' : 'Business');
    setSalutation(String(data.salutation || '')); setFirstName(contactName || fullContact.split(' ')[0] || ''); setLastName(String(data.lastName || fullContact.split(' ').slice(1).join(' ')));
    setCompanyName(String(data.companyName || data.legalName || '')); setDisplayName(record?.displayName || ''); setEmail(record?.email || ''); setMobilePhone(record?.mobilePhone || ''); setWorkPhone(record?.workPhone || '');
    setCurrency(String(data.currency || 'QAR')); setOpeningBalance(String(data.openingBalance || '0')); setPaymentTerms(String(data.paymentTerms || 'Due on Receipt')); setCustomerLanguage(String(data.customerLanguage || 'English')); setPortalEnabled(Boolean(data.portalEnabled)); setCustomerAddress(String(data.address || data.registeredAddress || '')); setCustomerRemarks(String(data.remarks || ''));
    setEditor(true);
  };

  const resetDocument = async () => {
    setError(''); setNotice(''); setEditingRecord(null); setCustomerId(''); setReferenceNumber(''); setDocumentDate(today()); setDueDate(''); setExpiryDate(''); setSalesperson(''); setSubject(''); setCustomerNotes(''); setDocumentFiles([]); setTerms(''); setItems([blankItem(accounts.find((account) => account.type === 'Income')?.code || '4000')]); setFrequency('Monthly'); setNextRunDate(today());
    if (slug !== 'payments-received') setNumber(await nextERPDocumentNumber(slug, docPrefixes[slug] || 'DOC'));
    if (slug === 'payments-received') { setPaymentNumber(await nextERPDocumentNumber('payments-received', 'PAY')); setPaymentDate(today()); setPaymentAmount(''); setBankCharges('0'); setPaymentMode('Bank Transfer'); setDepositAccountId(String(banks[0]?.accountId || '')); setPaymentReference(''); setAllocations({}); setPaymentNotes(''); setPaymentFiles([]); setSendThankYou(false); setReceivedFullAmount(false); }
    setEditor(true);
  };

  const toggleCustomerStatus = async (customer: Customer) => {
    if (customer.source !== 'books') return;
    const next = customer.status === 'Active' ? 'Inactive' : 'Active';
    const action = next === 'Inactive' ? 'deactivate' : 'reactivate';
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} ${customer.displayName}? Invoices and payment history will be kept.`)) return;
    setSaving(true); setError(''); setNotice('');
    try {
      await saveERPSetting('ERP_Customers', { ...customer.raw, status: next }, customer.id);
      setNotice(`${customer.displayName} ${next.toLowerCase()}.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update customer status.'); }
    finally { setSaving(false); }
  };

  const updateItem = (index: number, key: keyof ItemDraft, value: string) => setItems((current) => current.map((item, row) => row === index ? { ...item, [key]: value } : item));
  const calculateItems = (): ERPDocumentLine[] => items.filter((item) => item.itemName.trim()).map((item) => ({ itemName: item.itemName.trim(), description: item.description.trim(), quantity: Number(item.quantity) || 0, rate: Number(item.rate) || 0, discountPercent: Number(item.discountPercent) || 0, amount: itemAmount(item), accountCode: item.accountCode || '4000' }));
  const uploadFiles = async (files: File[], folder: string): Promise<UploadedFile[]> => {
    const isPayment = folder === 'payments-received';
    if (files.length > (isPayment ? 5 : 10)) throw new Error(`You can attach up to ${isPayment ? 5 : 10} files.`);
    const maxBytes = (isPayment ? 5 : 10) * 1024 * 1024;
    if (files.some((file) => file.size > maxBytes)) throw new Error(`Each file must be ${isPayment ? '5' : '10'} MB or smaller.`);
    return Promise.all(files.map(async (file) => {
      const path = `erp/${folder}/${Date.now()}-${Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('')}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const uploaded = await uploadBytes(ref(storage, path), file);
      return { name: file.name, path, url: await getDownloadURL(uploaded.ref) };
    }));
  };

  const saveCustomer = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const name = displayName.trim() || [firstName, lastName].filter(Boolean).join(' ').trim();
      if (!name) throw new Error('Enter a display name.');
      const record = { customerType, salutation, firstName, lastName, companyName: companyName || name, displayName: name, email: email.trim(), mobilePhone: mobilePhone.trim(), workPhone: workPhone.trim(), currency, openingBalance: Number(openingBalance) || 0, paymentTerms, customerLanguage, portalEnabled, address: customerAddress, remarks: customerRemarks, status: 'Active' };
      const id = customerId || undefined;
      const savedId = await saveERPSetting('ERP_Customers', record, id);
      if (!id && Number(openingBalance) > 0) {
        const number = await nextERPDocumentNumber('customer-openings', 'OPEN');
        await createERPTransaction({ number, module: 'Customer Opening Balance', moduleSlug: 'customer-opening', contact: name, customerId: savedId, date: today(), amount: Number(openingBalance), memo: 'Opening receivable balance', posting: { debitCode: '1100', creditCode: '3000' } }, accounts);
      }
      if (addingCustomerToDocument) {
        setAddingCustomerToDocument(false);
        setCustomerId(savedId);
      } else setEditor(false);
      setNotice('Customer saved.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save customer.'); }
    finally { setSaving(false); }
  };

  const saveDocument = async (status: 'Draft' | 'Sent') => {
    setSaving(true); setError('');
    try {
      if (!selectedCustomer) throw new Error('Select a customer before saving.');
      if (items.some((item) => item.itemName.trim() && (Number(item.quantity) <= 0 || Number(item.rate) < 0 || Number(item.discountPercent) < 0 || Number(item.discountPercent) > 100))) {
        throw new Error('Check quantities, rates, and discount percentages.');
      }
      const documentItems = calculateItems();
      const amount = totalFor(documentItems);
      if (!documentItems.length || amount <= 0) throw new Error('Add at least one item with a quantity and rate.');
      const attachments = [...(editingRecord?.attachments || []), ...await uploadFiles(documentFiles, slug)];
      const posting = slug === 'invoices' && status === 'Sent' ? { lines: [
        { accountCode: '1100', debit: amount, credit: 0, memo: 'Invoice receivable' },
        ...documentItems.map((item) => ({ accountCode: item.accountCode || '4000', debit: 0, credit: item.amount, memo: item.itemName })),
      ] } : undefined;
      const module = slug === 'estimates' ? 'Estimate' : slug === 'invoices' ? 'Invoice' : 'Recurring Invoice';
      const record = {
        number: number || await nextERPDocumentNumber(slug, docPrefixes[slug] || 'DOC'), module, moduleSlug: slug,
        contact: selectedCustomer.displayName, companyName: selectedCustomer.companyName, customerId: selectedCustomer.id,
        date: documentDate, amount, status: slug === 'recurring-invoices' ? 'Active' : status,
        ...(dueDate ? { dueDate } : {}), ...(expiryDate ? { expiryDate } : {}), referenceNumber, salesperson,
        memo: subject, subject, customerNotes, terms, currency: 'QAR', items: documentItems, attachments,
        ...(slug === 'recurring-invoices' ? { frequency, nextRunDate } : {}),
        ...(posting ? { posting } : {}),
      };
      if (editingRecord && posting) {
        await createERPTransaction({ ...record, draftId: editingRecord.id }, accounts);
      } else if (editingRecord && (editingRecord.status === 'Draft' || slug === 'recurring-invoices')) {
        const { posting: _posting, ...editable } = record as Parameters<typeof createERPTransaction>[0];
        await updateDoc(doc(db, 'ERP_Transactions', editingRecord.id), { ...editable, updatedAt: new Date().toISOString() });
      } else {
        await createERPTransaction(record as Parameters<typeof createERPTransaction>[0], accounts);
      }
      setEditor(false); setNotice(slug === 'invoices' && status === 'Sent' ? 'Invoice saved and posted to Accounts Receivable and Revenue. It is marked Sent; this local build does not send external email.' : slug === 'estimates' && status === 'Sent' ? 'Estimate saved and marked Sent.' : slug === 'recurring-invoices' ? 'Recurring invoice template saved.' : 'Draft saved.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save the document.'); }
    finally { setSaving(false); }
  };

  const openDocument = async (record?: ERPTransaction) => {
    setError(''); setNotice(''); setEditingRecord(record || null);
    if (record) {
      setNumber(record.number); setCustomerId(record.customerId || ''); setReferenceNumber(record.referenceNumber || ''); setDocumentDate(record.date || today()); setDueDate(record.dueDate || ''); setExpiryDate(record.expiryDate || ''); setSalesperson(record.salesperson || ''); setSubject(record.memo || ''); setCustomerNotes(record.customerNotes || ''); setTerms(record.terms || ''); setFrequency(record.frequency || 'Monthly'); setNextRunDate(record.nextRunDate || today()); setItems((record.items || []).map((item) => ({ itemName: item.itemName, description: item.description || '', quantity: String(item.quantity), rate: String(item.rate), discountPercent: String(item.discountPercent || 0), accountCode: item.accountCode || '4000' }))); setEditor(true); return;
    }
    await resetDocument();
  };

  const deleteDraftDocument = async (record: ERPTransaction) => {
    if (record.journalId || !['Draft','Sent','Expired'].includes(record.status) || record.status==='Invoiced') {
      setError('Posted or converted records cannot be deleted. Use the relevant credit or adjustment workflow.'); return;
    }
    if (!window.confirm(`Delete ${record.number}? This removes the unposted ${slug === 'estimates' ? 'estimate' : 'invoice draft'} from the register.`)) return;
    setSaving(true); setError('');
    try {
      await Promise.allSettled((record.attachments||[]).map(file=>file.path?deleteObject(ref(storage,file.path)):Promise.resolve()));
      await deleteDoc(doc(db,'ERP_Transactions',record.id));
      setNotice(`${record.number} deleted.`); await load();
    } catch(cause) { setError(cause instanceof Error?cause.message:'Could not delete this record.'); }
    finally { setSaving(false); }
  };

  const convertEstimate = async (estimate: ERPTransaction) => {
    setSaving(true); setError('');
    try {
      const invoiceNumber = await nextERPDocumentNumber('invoices', 'INV');
      const lines = (estimate.items || []).map((item) => ({ accountCode: item.accountCode || '4000', debit: 0, credit: item.amount, memo: item.itemName }));
      await createERPTransaction({ number: invoiceNumber, module: 'Invoice', moduleSlug: 'invoices', contact: estimate.contact, customerId: estimate.customerId, companyName: estimate.companyName, date: today(), dueDate: estimate.dueDate, amount: estimate.amount, memo: `Converted from ${estimate.number}`, subject: estimate.memo, items: estimate.items, status: 'Sent', sourceUpdate: { id: estimate.id, field: 'status', expected: estimate.status, value: 'Invoiced' }, posting: { lines: [{ accountCode: '1100', debit: estimate.amount, credit: 0 }, ...lines] } }, accounts);
      
      setNotice(`${estimate.number} converted and posted as ${invoiceNumber}.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not convert estimate.'); }
    finally { setSaving(false); }
  };

  const generateRecurring = async (template: ERPTransaction) => {
    setSaving(true); setError('');
    try {
      const invoiceNumber = await nextERPDocumentNumber('invoices', 'INV');
      const lines = (template.items || []).map((item) => ({ accountCode: item.accountCode || '4000', debit: 0, credit: item.amount, memo: item.itemName }));
      const runDate = template.nextRunDate || template.date;
      const next = new Date(runDate + 'T12:00:00Z');
      if (template.frequency === 'Weekly') next.setUTCDate(next.getUTCDate() + 7);
      else {
        const day = next.getUTCDate();
        next.setUTCDate(1);
        next.setUTCMonth(next.getUTCMonth() + (template.frequency === 'Yearly' ? 12 : template.frequency === 'Quarterly' ? 3 : 1));
        const maxDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
        next.setUTCDate(Math.min(day, maxDay));
      }
      await createERPTransaction({
        number: invoiceNumber, module: 'Invoice', moduleSlug: 'invoices', contact: template.contact,
        customerId: template.customerId, companyName: template.companyName, date: runDate,
        amount: template.amount, memo: `Generated from recurring template ${template.number}`, items: template.items, status: 'Sent',
        posting: { lines: [{ accountCode: '1100', debit: template.amount, credit: 0 }, ...lines] },
        sourceUpdate: { id: template.id, field: 'nextRunDate', expected: runDate, value: next.toISOString().slice(0, 10) },
      }, accounts);
      setNotice(`Invoice ${invoiceNumber} generated from ${template.number}.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not generate invoice.'); }
    finally { setSaving(false); }
  };

  const allocatePayment = (invoiceId: string, value: string) => setAllocations((current) => ({ ...current, [invoiceId]: value }));
  const handleFullPayment = (checked: boolean) => {
    setReceivedFullAmount(checked);
    if (checked) {
      const full = customerInvoices.map((invoice) => ({ ...invoice, open: Math.max(0, invoice.amount - Number(invoice.paidAmount || 0)) })).filter((invoice) => invoice.open > 0);
      setPaymentAmount(String(full.reduce((sum, invoice) => sum + invoice.open, 0)));
      setAllocations(Object.fromEntries(full.map((invoice) => [invoice.id, String(invoice.open)])));
    } else setAllocations({});
  };

  const savePayment = async (event: FormEvent, draft: boolean) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      if (!selectedCustomer) throw new Error('Select a customer.');
      const amount = Number(paymentAmount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter an amount received greater than zero.');
      const allocationsForPayment = Object.entries(allocations).map(([invoiceId, value]) => ({ invoiceId, amount: Number(value) || 0 })).filter((entry) => entry.amount > 0);
      const attachments = await uploadFiles(paymentFiles, 'payments-received');
      if (draft) {
        await createERPTransaction({ number: paymentNumber, module: 'Payment Received', moduleSlug: 'payments-received', contact: selectedCustomer.displayName, customerId, date: paymentDate, amount, bankCharges: Number(bankCharges) || 0, paymentMode, accountId: depositAccountId, referenceNumber: paymentReference, allocations: allocationsForPayment, unusedAmount: amount - allocationsForPayment.reduce((sum, entry) => sum + entry.amount, 0), memo: paymentNotes, attachments, status: 'Draft' }, accounts);
      } else {
        const bank = banks.find((record) => record.accountId === depositAccountId);
        const account = accounts.find((record) => record.id === (bank?.accountId || depositAccountId));
        await createERPPayment({ number: paymentNumber, contact: selectedCustomer.displayName, customerId, date: paymentDate, amount, bankCharges: Number(bankCharges) || 0, paymentMode, accountId: String(bank?.accountId || depositAccountId || ''), accountCode: String(bank?.accountCode || account?.code || '1000'), referenceNumber: paymentReference, allocations: allocationsForPayment, notes: paymentNotes, attachments, sendThankYou }, accounts);
      }
      setEditor(false); setNotice(draft ? 'Payment saved as a draft. No ledger posting was created.' : 'Payment recorded and posted to the selected bank, receivable, and bank fee accounts.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save payment.'); }
    finally { setSaving(false); }
  };

  const filteredCustomers = customers.filter((customer) => {
    const needle = `${customer.displayName} ${customer.companyName} ${customer.email} ${customer.mobilePhone}`.toLowerCase();
    const statusMatches = view === 'All' || (view === 'Active' && customer.status === 'Active') || (view === 'Inactive' && customer.status !== 'Active');
    return statusMatches && needle.includes(search.toLowerCase());
  });
  const filteredRecords = transactions.filter((record) => record.moduleSlug === slug).filter((record) => {
    const needle = `${record.number} ${record.contact} ${record.companyName || ''} ${record.referenceNumber || ''}`.toLowerCase();
    return (view === 'All' || record.status === view) && needle.includes(search.toLowerCase());
  });
  const total = totalFor(calculateItems());
  const allocationTotal = Object.values(allocations).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const openInvoices = customerInvoices.map((invoice) => ({ ...invoice, openBalance: Math.max(0, invoice.amount - Number(invoice.paidAmount || 0)) })).filter((invoice) => invoice.openBalance > 0);
  const title = slug === 'customers' ? `${view === 'All' ? 'All' : view} Customers` : slug === 'estimates' ? `${view === 'All' ? 'All' : view} Estimates` : slug === 'invoices' ? `${view === 'All' ? 'All' : view} Invoices` : slug === 'recurring-invoices' ? 'Recurring Invoices' : `${view === 'All' ? 'All' : view} Received Payments`;
  const canCreate = ['customers', 'estimates', 'invoices', 'recurring-invoices', 'payments-received'].includes(slug);
  const closeCustomerEditor = () => {
    if (addingCustomerToDocument) setAddingCustomerToDocument(false);
    else setEditor(false);
  };
  const openNew = () => slug === 'customers' ? openCustomer() : void openDocument();

  return <main className="min-h-[calc(100vh-3.5rem)] space-y-5 bg-[#f4f7fb] p-4 md:p-7">
    {!editor && !previewRecord && <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><select aria-label="Current Sales view" value={view} onChange={(event) => setView(event.target.value)} className="h-10 border-0 bg-transparent p-0 text-2xl font-bold text-slate-900 focus:ring-0">{(slug === 'customers' ? ['Active', 'All', 'Inactive'] : slug === 'estimates' ? ['All', 'Draft', 'Sent', 'Invoiced', 'Expired'] : slug === 'invoices' ? ['All', 'Draft', 'Sent', 'Partially Paid', 'Paid', 'Overdue'] : slug === 'payments-received' ? ['All', 'Paid', 'Draft'] : ['All', 'Active', 'Paused']).map((option) => <option key={option}>{option}</option>)}</select></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal className="h-4 w-4" /></Button>{canCreate && <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" />New</Button>}</div></div>
    {error && !editor && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}{notice && <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <div className="flex flex-wrap items-center gap-2"><div className="relative min-w-64 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={`Search in ${slug === 'customers' ? 'Customers' : title.replace(/^(All|Active|Draft|Sent|Paid|Paused) /, '')}`} /></div><Button variant="outline" onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></div>
    {slug === 'customers' ? <div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-slate-50 uppercase text-slate-500"><tr>{['Name', 'Company Name', 'Email', 'Receivables', 'Unused Credits', 'Mobile Phone', 'Receivables (BCY)', 'Actions'].map((column) => <th key={column} className="px-4 py-3 font-medium">{column}</th>)}</tr></thead><tbody>{filteredCustomers.map((customer) => <tr key={`${customer.source}-${customer.id}`} className="border-t hover:bg-slate-50" onDoubleClick={() => openCustomer(customer)}><td className="px-4 py-4"><button className="font-medium text-blue-600 hover:underline" onClick={() => openCustomer(customer)}>{customer.displayName}</button></td><td className="px-4 py-4">{customer.companyName}</td><td className="px-4 py-4">{customer.email || '—'}</td><td className="px-4 py-4">{money(totals.due(customer))}</td><td className="px-4 py-4">{money(totals.credits(customer))}</td><td className="px-4 py-4">{customer.mobilePhone || '—'}</td><td className="px-4 py-4">{money(totals.due(customer))}</td><td className="px-4 py-4"><div className="flex items-center gap-1">{customer.source === 'books' ? <><Button size="icon" variant="ghost" aria-label={'Edit '+customer.displayName} onClick={() => openCustomer(customer)}><Pencil className="size-4"/></Button><Button size="sm" variant="ghost" disabled={saving} onClick={() => void toggleCustomerStatus(customer)}>{customer.status === 'Active' ? 'Deactivate' : 'Reactivate'}</Button></> : <Button asChild size="sm" variant="ghost"><Link href="/crm/clients">Manage in Clients</Link></Button>}</div></td></tr>)}{!filteredCustomers.length && <tr><td colSpan={8} className="p-10 text-center text-muted-foreground">{loading ? 'Loading customers…' : 'No customers found. Add a customer to begin invoicing.'}</td></tr>}</tbody></table></div>
      : slug === 'recurring-invoices' ? <div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[950px] text-left text-sm"><thead className="bg-slate-50 uppercase text-slate-500"><tr>{['Template #', 'Customer', 'Frequency', 'Next Invoice Date', 'Amount', 'Status', 'Action'].map((column) => <th key={column} className="px-4 py-3 font-medium">{column}</th>)}</tr></thead><tbody>{filteredRecords.map((record) => <tr key={record.id} className="border-t"><td className="px-4 py-3 font-mono">{record.number}</td><td className="px-4 py-3">{record.contact}</td><td className="px-4 py-3">{record.frequency || 'Monthly'}</td><td className="px-4 py-3">{record.nextRunDate || '—'}</td><td className="px-4 py-3">{money(record.amount)}</td><td className="px-4 py-3">{record.status}</td><td className="px-4 py-3"><Button size="sm" variant="outline" disabled={saving || record.status !== 'Active'} onClick={() => void generateRecurring(record)}>Generate Invoice</Button></td></tr>)}{!filteredRecords.length && <tr><td colSpan={7} className="p-10 text-center text-muted-foreground">{loading ? 'Loading recurring invoices…' : 'No recurring templates yet.'}</td></tr>}</tbody></table></div>
      : slug === 'payments-received' ? <div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-slate-50 uppercase text-slate-500"><tr>{['Date', 'Payment #', 'Type', 'Reference Number', 'Customer Name', 'Invoice #', 'Mode', 'Amount', 'Unused Amount', 'Status'].map((column) => <th key={column} className="px-3 py-3 font-medium">{column}</th>)}</tr></thead><tbody>{filteredRecords.map((record) => { const links = (record.allocations || []).map((allocation) => transactions.find((invoice) => invoice.id === allocation.invoiceId)?.number).filter(Boolean).join(', '); return <tr key={record.id} className="border-t"><td className="px-3 py-3">{record.date}</td><td className="px-3 py-3 font-mono text-blue-600">{record.number}</td><td className="px-3 py-3">Invoice Payment</td><td className="px-3 py-3">{record.referenceNumber || '—'}</td><td className="px-3 py-3">{record.contact}</td><td className="px-3 py-3">{links || '—'}</td><td className="px-3 py-3">{record.paymentMode || '—'}</td><td className="px-3 py-3">{money(record.amount)}</td><td className="px-3 py-3">{money(record.unusedAmount || 0)}</td><td className="px-3 py-3">{record.status}</td></tr>; })}{!filteredRecords.length && <tr><td colSpan={10} className="p-10 text-center text-muted-foreground">{loading ? 'Loading received payments…' : 'No payments received yet.'}</td></tr>}</tbody></table></div>
      : <div className="overflow-x-auto rounded-lg border bg-white"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-slate-50 uppercase text-slate-500"><tr>{(slug === 'estimates' ? ['Date', 'Estimate #', 'Reference', 'Customer Name', 'Status', 'Expiry Date', 'Amount', 'Action'] : ['Date', 'Invoice #', 'Reference', 'Customer Name', 'Status', 'Due Date', 'Amount', 'Balance Due', 'Action']).map((column) => <th key={column} className="px-3 py-3 font-medium">{column}</th>)}</tr></thead><tbody>{filteredRecords.map((record) => <tr key={record.id} className="border-t"><td className="px-3 py-3">{record.date}</td><td className="px-3 py-3 font-mono text-blue-600">{record.number}</td><td className="px-3 py-3">{record.referenceNumber || '—'}</td><td className="px-3 py-3">{record.contact}</td><td className="px-3 py-3">{record.status}</td><td className="px-3 py-3">{slug === 'estimates' ? record.expiryDate || '—' : record.dueDate || '—'}</td><td className="px-3 py-3">{money(record.amount)}</td>{slug === 'invoices' && <td className="px-3 py-3">{money(Math.max(0, record.amount - Number(record.paidAmount || 0)))}</td>}<td className="px-3 py-3"><div className="flex items-center gap-1"><Button size="sm" variant="outline" onClick={() => setPreviewRecord(record)}>View PDF</Button>{slug === 'estimates' && !['Invoiced', 'Expired'].includes(record.status) ? <Button size="sm" variant="outline" disabled={saving} onClick={() => void convertEstimate(record)}><ArrowRight className="mr-1 h-3.5 w-3.5" />Convert</Button> : ['Draft', 'Active'].includes(record.status) ? <Button size="sm" variant="ghost" onClick={() => void openDocument(record)} aria-label="Edit document"><Pencil className="h-4 w-4" /></Button> : null}{!record.journalId && record.status !== 'Invoiced' && <Button size="sm" variant="ghost" aria-label="Delete draft" disabled={saving} onClick={() => void deleteDraftDocument(record)}><Trash2 className="h-4 w-4" /></Button>}</div></td></tr>)}{!filteredRecords.length && <tr><td colSpan={slug === 'estimates' ? 8 : 9} className="p-10 text-center text-muted-foreground">{loading ? `Loading ${slug}…` : `No ${slug.replaceAll('-', ' ')} found.`}</td></tr>}</tbody></table></div>}

    </section>}
    {previewRecord && <section className="mx-auto w-full max-w-[980px] space-y-4"><div className="flex flex-wrap justify-between gap-2 print:hidden"><div><h1 className="text-2xl font-bold">{slug === 'estimates' ? 'Quotation preview' : 'Invoice preview'}</h1><p className="text-sm text-slate-500">PDF ready · {previewRecord.number}</p></div><div className="flex gap-2"><Button variant="outline" onClick={() => setPreviewRecord(null)}>Back to list</Button><Button onClick={() => window.print()}>Print / Save PDF</Button></div></div><article className="nad-pdf-document min-h-[900px] border bg-white p-8 shadow-sm print:min-h-0 print:border-0 print:p-0 print:shadow-none"><div className="flex justify-between border-b pb-6"><div><p className="text-xl font-bold text-slate-900">NAD AuditX</p><p className="mt-1 text-sm text-slate-500">Audit and assurance services · Doha, Qatar</p></div><div className="text-right"><h2 className="text-3xl font-semibold tracking-wide text-blue-800">{slug === 'estimates' ? 'QUOTATION' : 'INVOICE'}</h2><p className="mt-2 font-mono text-sm">{previewRecord.number}</p></div></div><div className="grid grid-cols-2 gap-8 py-7"><div><p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Bill to</p><p className="font-semibold">{previewRecord.contact}</p><p className="text-sm text-slate-500">{previewRecord.companyName || ''}</p></div><div className="grid grid-cols-2 gap-3 text-sm"><p className="text-slate-500">Issue date</p><p className="text-right">{previewRecord.date}</p><p className="text-slate-500">{slug === 'estimates' ? 'Expiry date' : 'Due date'}</p><p className="text-right">{slug === 'estimates' ? previewRecord.expiryDate || '—' : previewRecord.dueDate || '—'}</p><p className="text-slate-500">Reference</p><p className="text-right">{previewRecord.referenceNumber || '—'}</p></div></div>{previewRecord.subject && <p className="mb-5 text-sm"><strong>Subject:</strong> {previewRecord.subject}</p>}<table className="w-full text-sm"><thead className="border-y bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Description</th><th className="p-3 text-right">Qty</th><th className="p-3 text-right">Rate</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{(previewRecord.items || []).map((item,index)=><tr key={index} className="border-b"><td className="p-3"><strong>{item.itemName}</strong>{item.description&&<div className="text-xs text-slate-500">{item.description}</div>}</td><td className="p-3 text-right">{item.quantity}</td><td className="p-3 text-right">{money(item.rate)}</td><td className="p-3 text-right">{money(item.amount)}</td></tr>)}</tbody></table><div className="ml-auto mt-5 max-w-xs space-y-2 text-sm"><div className="flex justify-between"><span>Subtotal</span><span>{money(previewRecord.amount)}</span></div><div className="flex justify-between border-t pt-3 text-lg font-bold"><span>Total (QAR)</span><span>{money(previewRecord.amount)}</span></div></div>{previewRecord.customerNotes&&<div className="mt-10 border-t pt-5"><p className="text-xs font-semibold uppercase text-slate-500">Customer notes</p><p className="mt-2 text-sm">{previewRecord.customerNotes}</p></div>}{previewRecord.terms&&<div className="mt-6"><p className="text-xs font-semibold uppercase text-slate-500">Terms &amp; Conditions</p><p className="mt-2 whitespace-pre-line text-sm">{previewRecord.terms}</p></div>}<p className="mt-16 border-t pt-4 text-center text-xs text-slate-400">NAD AuditX · Generated from the local audit management workspace</p></article></section>}
    {editor && (slug === 'customers' || addingCustomerToDocument) && <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4"><form onSubmit={saveCustomer} className="my-6 w-full max-w-5xl space-y-5 rounded-xl bg-white p-6 shadow-xl"><div className="flex items-center justify-between border-b pb-4"><div><h2 className="text-xl font-semibold">{customerId ? 'Edit Customer' : 'New Customer'}</h2><p className="text-sm text-muted-foreground">Customer details and billing preferences</p></div><button type="button" onClick={closeCustomerEditor} className="text-2xl text-slate-400">×</button></div><div className="grid gap-4 sm:grid-cols-2"><fieldset className="space-y-2"><legend className="text-sm font-medium">Customer Type</legend><div className="flex gap-4">{(['Business', 'Individual'] as const).map((kind) => <label key={kind} className="flex items-center gap-2"><input type="radio" checked={customerType === kind} onChange={() => setCustomerType(kind)} />{kind}</label>)}</div></fieldset><label className="space-y-1 text-sm">Primary Contact<div className="grid grid-cols-[100px_1fr_1fr] gap-2"><select className="h-10 rounded-md border px-2" value={salutation} onChange={(event) => setSalutation(event.target.value)}><option value="">Salutation</option><option>Mr.</option><option>Ms.</option><option>Mrs.</option><option>Dr.</option></select><Input placeholder="First Name" value={firstName} onChange={(event) => setFirstName(event.target.value)} /><Input placeholder="Last Name" value={lastName} onChange={(event) => setLastName(event.target.value)} /></div></label><label className="space-y-1 text-sm">Company Name<Input value={companyName} onChange={(event) => setCompanyName(event.target.value)} /></label><label className="space-y-1 text-sm">Display Name *<Input required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Select or type to add" /></label><label className="space-y-1 text-sm">Email Address<Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label><div className="grid grid-cols-2 gap-2"><label className="space-y-1 text-sm">Work Phone<Input value={workPhone} onChange={(event) => setWorkPhone(event.target.value)} placeholder="+974" /></label><label className="space-y-1 text-sm">Mobile Phone<Input value={mobilePhone} onChange={(event) => setMobilePhone(event.target.value)} placeholder="+974" /></label></div><label className="space-y-1 text-sm">Customer Language<select className="h-10 w-full rounded-md border px-3" value={customerLanguage} onChange={(event) => setCustomerLanguage(event.target.value)}><option>English</option><option>Arabic</option></select></label></div><div className="flex flex-wrap gap-5 border-b border-t py-3 text-sm">{['Other Details', 'Address', 'Contact Persons', 'Custom Fields', 'Reporting Tags', 'Remarks'].map((tab) => <button type="button" key={tab} className={customerTab === tab ? 'border-b-2 border-blue-500 pb-2 font-semibold text-blue-600' : 'text-slate-600'} onClick={() => setCustomerTab(tab)}>{tab}</button>)}</div><div className="grid gap-4 sm:grid-cols-2">{customerTab === 'Other Details' && <><label className="space-y-1 text-sm">Currency<select className="h-10 w-full rounded-md border px-3" value={currency} onChange={(event) => setCurrency(event.target.value)}><option value="QAR">QAR — Qatari Riyal</option><option value="USD">USD — US Dollar</option><option value="EUR">EUR — Euro</option></select></label><label className="space-y-1 text-sm">Opening Balance (QAR)<Input type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} disabled={Boolean(customerId)} /></label><label className="space-y-1 text-sm">Payment Terms<select className="h-10 w-full rounded-md border px-3" value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)}>{['Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60'].map((term) => <option key={term}>{term}</option>)}</select></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={portalEnabled} onChange={(event) => setPortalEnabled(event.target.checked)} />Allow portal access for this customer</label></>}{customerTab === 'Address' && <label className="space-y-1 text-sm sm:col-span-2">Billing Address<textarea className="min-h-24 w-full rounded-md border p-3" value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} /></label>}{customerTab === 'Contact Persons' && <p className="text-sm text-muted-foreground sm:col-span-2">Primary contact: {firstName} {lastName} · {email || 'No email entered'}</p>}{customerTab === 'Custom Fields' && <p className="text-sm text-muted-foreground sm:col-span-2">Custom fields can be configured in NAD AuditX settings.</p>}{customerTab === 'Reporting Tags' && <label className="space-y-1 text-sm sm:col-span-2">Reporting Tags<Input placeholder="Add tags separated by commas" /></label>}{customerTab === 'Remarks' && <label className="space-y-1 text-sm sm:col-span-2">Remarks<textarea className="min-h-24 w-full rounded-md border p-3" value={customerRemarks} onChange={(event) => setCustomerRemarks(event.target.value)} /></label>}</div>{error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2 border-t pt-4"><Button type="button" variant="outline" onClick={closeCustomerEditor}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Customer'}</Button></div></form></div>}

    {editor && !addingCustomerToDocument && slug !== 'customers' && slug !== 'payments-received' && <div className="min-h-[calc(100vh-7rem)] overflow-y-auto"><form onSubmit={(event) => { event.preventDefault(); void saveDocument('Draft'); }} className="mx-auto flex min-h-[calc(100vh-7rem)] w-full max-w-7xl flex-col border border-slate-200 bg-white"><div className="flex items-center justify-between border-b px-6 py-4"><h2 className="text-xl font-semibold">{editingRecord ? `Edit ${slug === 'estimates' ? 'Estimate' : 'Invoice'}` : slug === 'estimates' ? 'New Estimate' : slug === 'invoices' ? 'New Invoice' : 'New Recurring Invoice'}</h2><button type="button" className="text-2xl text-slate-400" onClick={() => setEditor(false)}>×</button></div><div className="flex-1 space-y-5 overflow-y-auto p-5 md:p-7"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><label className="space-y-1 text-sm sm:col-span-2">Customer Name *<div className="flex gap-2"><select required className="h-10 min-w-0 flex-1 rounded-md border bg-white px-3" value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Select or add a customer</option>{customers.filter((customer) => customer.status === 'Active').map((customer) => <option value={customer.id} key={`${customer.source}-${customer.id}`}>{customer.displayName}</option>)}</select><Button type="button" variant="outline" onClick={() => { setAddingCustomerToDocument(true); openCustomer(); }}>New Customer</Button></div></label><label className="space-y-1 text-sm">{slug === 'estimates' ? 'Estimate #' : 'Invoice #'}<Input value={number} readOnly /></label><label className="space-y-1 text-sm">Reference #<Input value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} /></label><label className="space-y-1 text-sm">{slug === 'estimates' ? 'Estimate Date' : 'Invoice Date'}<Input type="date" required value={documentDate} onChange={(event) => setDocumentDate(event.target.value)} /></label>{slug === 'estimates' ? <label className="space-y-1 text-sm">Expiry Date<Input type="date" value={expiryDate} onChange={(event) => setExpiryDate(event.target.value)} /></label> : <><label className="space-y-1 text-sm">Terms<select className="h-10 w-full rounded-md border px-3" onChange={(event) => setTerms(event.target.value)} value={terms || paymentTerms}><option>Due on Receipt</option><option>Net 15</option><option>Net 30</option><option>Net 45</option><option>Net 60</option></select></label><label className="space-y-1 text-sm">Due Date<Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label></>}{slug === 'recurring-invoices' && <><label className="space-y-1 text-sm">Repeat<select className="h-10 w-full rounded-md border px-3" value={frequency} onChange={(event) => setFrequency(event.target.value)}>{['Weekly', 'Monthly', 'Quarterly', 'Yearly'].map((item) => <option key={item}>{item}</option>)}</select></label><label className="space-y-1 text-sm">Next Invoice Date<Input type="date" value={nextRunDate} onChange={(event) => setNextRunDate(event.target.value)} /></label></>}<label className="space-y-1 text-sm">Salesperson<Input value={salesperson} onChange={(event) => setSalesperson(event.target.value)} placeholder="Select or add salesperson" /></label><label className="space-y-1 text-sm sm:col-span-2">Subject<textarea className="min-h-10 w-full rounded-md border px-3 py-2" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder={`Let your customer know what this ${slug === 'estimates' ? 'Estimate' : 'Invoice'} is for`} /></label></div><section className="overflow-x-auto rounded-lg border"><div className="flex items-center justify-between bg-slate-50 px-4 py-3"><h3 className="font-semibold">Item Table</h3><Button type="button" variant="ghost" onClick={() => { const names = window.prompt('Enter item names, one per line'); if (names) setItems((current) => [...current.filter((item) => item.itemName.trim()), ...names.split(/\r?\n/).map((name) => ({ ...blankItem(accounts.find((account) => account.type === 'Income')?.code || '4000'), itemName: name.trim() })).filter((item) => item.itemName)]); }}><Copy className="mr-2 h-4 w-4" />Add Items in Bulk</Button></div><table className="w-full min-w-[900px] text-sm"><thead className="bg-white text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Item Details</th><th className="p-3">Quantity</th><th className="p-3">Rate (QAR)</th><th className="p-3">Discount</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{items.map((item, index) => <tr key={index} className="border-t"><td className="min-w-72 p-2"><Input placeholder="Type or click to select an item" value={item.itemName} onChange={(event) => updateItem(index, 'itemName', event.target.value)} /><Input className="mt-2" placeholder="Description" value={item.description} onChange={(event) => updateItem(index, 'description', event.target.value)} /></td><td className="w-28 p-2"><Input type="number" min="0.01" step="0.01" value={item.quantity} onChange={(event) => updateItem(index, 'quantity', event.target.value)} /></td><td className="w-36 p-2"><Input type="number" min="0" step="0.01" value={item.rate} onChange={(event) => updateItem(index, 'rate', event.target.value)} /></td><td className="w-32 p-2"><div className="flex items-center gap-1"><Input type="number" min="0" max="100" step="0.01" value={item.discountPercent} onChange={(event) => updateItem(index, 'discountPercent', event.target.value)} /><span>%</span></div></td><td className="p-3 text-right font-semibold">{money(itemAmount(item))}</td></tr>)}</tbody></table><div className="flex flex-wrap items-center gap-2 p-3"><Button type="button" variant="outline" onClick={() => setItems((current) => [...current, blankItem(accounts.find((account) => account.type === 'Income')?.code || '4000')])}><Plus className="mr-1 h-4 w-4" />Add New Row</Button></div></section><div className="grid gap-5 lg:grid-cols-2"><label className="space-y-1 text-sm">Customer Notes<textarea className="min-h-24 w-full rounded-md border p-3" value={customerNotes} onChange={(event) => setCustomerNotes(event.target.value)} placeholder="Looking forward for your business." /></label><div className="space-y-2 rounded-lg bg-slate-50 p-4"><div className="flex justify-between text-sm"><span>Sub Total</span><span>{money(total)}</span></div><div className="flex justify-between border-t pt-3 text-lg font-bold"><span>Total (QAR)</span><span>{money(total)}</span></div></div></div>{slug !== 'estimates' && <label className="block space-y-1 text-sm">Terms &amp; Conditions<textarea className="min-h-24 w-full rounded-md border p-3" value={terms} onChange={(event) => setTerms(event.target.value)} placeholder="Enter the terms and conditions of your business" /></label>}{slug !== 'estimates' && <label className="block space-y-2 rounded-md border border-dashed p-4 text-sm">Attach files to this invoice<input type="file" multiple onChange={(event) => setDocumentFiles(Array.from(event.target.files || []))} />{documentFiles.length > 0 && <span className="block text-muted-foreground">{documentFiles.map((file) => file.name).join(', ')}</span>}<span className="block text-xs text-muted-foreground">Up to 10 files, 10 MB each.</span></label>}</div>{error && <p role="alert" className="mx-6 mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex flex-wrap items-center justify-between gap-3 border-t bg-slate-50 p-4"><div className="flex gap-2"><Button type="submit" variant="outline" disabled={saving}>Save as Draft</Button><Button type="button" disabled={saving} onClick={() => void saveDocument('Sent')}>{saving ? 'Saving…' : slug === 'estimates' ? 'Save and Send' : slug === 'recurring-invoices' ? 'Save Template' : 'Save and Send'}</Button><Button type="button" variant="ghost" onClick={() => setEditor(false)}>Cancel</Button></div><span className="text-sm font-semibold">Total Amount: {money(total)}</span></div></form></div>}

    {editor && slug === 'payments-received' && <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-3 md:p-6"><form onSubmit={(event) => void savePayment(event, false)} className="mx-auto my-3 flex min-h-[90vh] w-full max-w-6xl flex-col rounded-xl bg-white shadow-xl"><div className="flex items-center justify-between border-b px-6 py-4"><h2 className="text-xl font-semibold">Record Payment</h2><button type="button" className="text-2xl text-slate-400" onClick={() => setEditor(false)}>×</button></div><div className="flex-1 space-y-5 overflow-y-auto p-5 md:p-7"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><label className="space-y-1 text-sm">Customer Name *<select required className="h-10 w-full rounded-md border bg-white px-3" value={customerId} onChange={(event) => { setCustomerId(event.target.value); setAllocations({}); setReceivedFullAmount(false); }}><option value="">Select customer</option>{customers.map((customer) => <option value={customer.id} key={`${customer.source}-${customer.id}`}>{customer.displayName}</option>)}</select></label><label className="space-y-1 text-sm">Amount Received *<Input required type="number" min="0.01" step="0.01" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></label><label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={receivedFullAmount} onChange={(event) => handleFullPayment(event.target.checked)} />Received full amount</label><label className="space-y-1 text-sm">Bank Charges (if any)<Input type="number" min="0" step="0.01" value={bankCharges} onChange={(event) => setBankCharges(event.target.value)} /></label><label className="space-y-1 text-sm">Payment Date *<Input type="date" required value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} /></label><label className="space-y-1 text-sm">Payment #<Input readOnly value={paymentNumber} /></label><label className="space-y-1 text-sm">Payment Mode<select className="h-10 w-full rounded-md border px-3" value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}>{['Cash', 'Bank Transfer', 'Cheque', 'Credit Card', 'Other'].map((mode) => <option key={mode}>{mode}</option>)}</select></label><label className="space-y-1 text-sm">Deposit To<select className="h-10 w-full rounded-md border px-3" value={depositAccountId} onChange={(event) => setDepositAccountId(event.target.value)}><option value="">Cash and Bank (1000)</option>{banks.map((bank, index) => <option key={String(bank.id || index)} value={String(bank.accountId)}>{String(bank.name)} · {String(bank.accountCode)}</option>)}</select></label><label className="space-y-1 text-sm">Reference #<Input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /></label></div><section className="overflow-x-auto rounded-lg border"><div className="flex items-center justify-between px-4 py-3"><h3 className="font-semibold">Unpaid Invoices</h3><button type="button" className="text-sm text-blue-600" onClick={() => setAllocations({})}>Clear Applied Amount</button></div><table className="w-full min-w-[850px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Date</th><th className="p-3">Invoice Number</th><th className="p-3">Invoice Amount</th><th className="p-3">Amount Due</th><th className="p-3">Payment Received On</th><th className="p-3">Payment</th></tr></thead><tbody>{openInvoices.map((invoice) => <tr key={invoice.id} className="border-t"><td className="p-3">{invoice.date}</td><td className="p-3 font-mono">{invoice.number}<div className="text-xs text-muted-foreground">Due date: {invoice.dueDate || '—'}</div></td><td className="p-3">{money(invoice.amount)}</td><td className="p-3">{money(invoice.openBalance)}</td><td className="p-3">{paymentDate}</td><td className="w-48 p-3"><Input type="number" min="0" max={invoice.openBalance} step="0.01" value={allocations[invoice.id] || ''} onChange={(event) => allocatePayment(invoice.id, event.target.value)} placeholder="0.00" /></td></tr>)}{customerId && !openInvoices.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No unpaid invoices for this customer.</td></tr>}{!customerId && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">Select a customer to display unpaid invoices.</td></tr>}</tbody></table><div className="flex justify-end border-t p-3 text-sm">Applied to invoices: <strong className="ml-2">{money(allocationTotal)}</strong></div></section><div className="grid gap-5 lg:grid-cols-2"><label className="space-y-1 text-sm">Notes (Internal use. Not visible to customer)<textarea className="min-h-24 w-full rounded-md border p-3" value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} /></label><div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm"><SummaryRow label="Amount Received" value={money(Number(paymentAmount) || 0)} /><SummaryRow label="Amount used for Payments" value={money(allocationTotal)} /><SummaryRow label="Amount Refunded" value={money(0)} /><SummaryRow label="Amount in Excess / Unused Credit" value={money(Math.max(0, (Number(paymentAmount) || 0) - allocationTotal))} /></div></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sendThankYou} onChange={(event) => setSendThankYou(event.target.checked)} />Send a thank-you note for this payment (record preference only)</label><label className="block space-y-2 rounded-md border border-dashed p-4 text-sm">Attachments<input type="file" multiple onChange={(event) => setPaymentFiles(Array.from(event.target.files || []))} />{paymentFiles.length > 0 && <span className="block text-muted-foreground">{paymentFiles.map((file) => file.name).join(', ')}</span>}<span className="block text-xs text-muted-foreground">Up to 5 files, 5 MB each.</span></label>{error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}</div><div className="flex flex-wrap justify-end gap-2 border-t bg-slate-50 p-4"><Button type="button" variant="outline" disabled={saving} onClick={(event) => void savePayment(event as unknown as FormEvent, true)}>Save as Draft</Button><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save as Paid'}</Button><Button type="button" variant="ghost" onClick={() => setEditor(false)}>Cancel</Button></div></form></div>}
  </main>;
}

function SummaryRow({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4"><span className="text-slate-600">{label}</span><span className="font-medium tabular-nums">{value}</span></div>; }
