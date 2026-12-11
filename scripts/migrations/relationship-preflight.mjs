#!/usr/bin/env node

/**
 * Read-only relationship preflight for a local Firestore JSON snapshot.
 * Emits aggregate counts only; never emits document IDs or field values.
 */
import { readFile, writeFile } from 'node:fs/promises';

function args(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--help' || argv[i] === '-h') result.help = true;
    else if (argv[i] === '--input' || argv[i] === '--output') {
      const key = argv[i] === '--input' ? 'input' : 'output';
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${argv[i]}`);
      result[key] = argv[++i];
    } else throw new Error(`Unknown option: ${argv[i]}`);
  }
  return result;
}

function usage() {
  return 'Usage: node scripts/migrations/relationship-preflight.mjs --input <snapshot.json> [--output <report.json>]';
}

function normalizeDocuments(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.documents)) {
    throw new Error('Input must be JSON with a documents array. See scripts/migrations/README.md.');
  }
  return snapshot.documents.map((doc) => {
    if (!doc || typeof doc.path !== 'string' || !doc.data || typeof doc.data !== 'object') {
      throw new Error('Each document requires a Firestore path and a data object.');
    }
    const path = doc.path.replace(/^\/+|\/+$/g, '');
    const segments = path.split('/');
    if (segments.length < 2 || segments.length % 2 !== 0) throw new Error('Document path has invalid collection/document segments.');
    return { path, collection: segments.at(-2), id: segments.at(-1), parentId: segments.length >= 4 ? segments.at(-3) : undefined, data: doc.data };
  });
}

function inspect(docs) {
  const byCollection = (name) => docs.filter((doc) => doc.collection === name);
  const ids = (name) => new Set(byCollection(name).map((doc) => doc.id));
  const counts = Object.create(null);
  const add = (code, count) => { if (count > 0) counts[code] = count; };
  const clients = ids('CRM_Clients');
  const erpCustomers = ids('ERP_Customers');
  const people = ids('CRM_TaskPeople');
  const teams = ids('CRM_Teams');
  const engagements = byCollection('CRM_Engagements');
  const transactions = byCollection('ERP_Transactions');
  const invoices = byCollection('invoices');
  const orders = byCollection('orders');
  const invoiceById = new Map(invoices.map((doc) => [doc.id, doc.data]));
  const orderById = new Map(orders.map((doc) => [doc.id, doc.data]));
  const transactionIds = ids('ERP_Transactions');
  const bankAccountIds = ids('ERP_BankAccounts');

  let ambiguousCustomer = 0;
  let missingEngagementClient = 0;
  let missingTaskPerson = 0;
  let missingTaskTeam = 0;
  let missingTaskDependency = 0;
  let purchaseWithoutVendorId = 0;
  let badInvoiceOrderLink = 0;
  let missingJournalSource = 0;

  for (const client of clients) if (erpCustomers.has(client)) ambiguousCustomer += 1;
  for (const engagement of engagements) if (engagement.data.clientId && !clients.has(engagement.data.clientId)) missingEngagementClient += 1;

  for (const work of docs.filter((doc) => doc.collection === 'work' && doc.path.includes('/CRM_Engagements/') && /\/work\/tasks$/.test(doc.path))) {
    const items = work.data.items && typeof work.data.items === 'object' ? work.data.items : {};
    const keys = new Set(Object.keys(items));
    for (const item of Object.values(items)) {
      if (!item || typeof item !== 'object') continue;
      if (item.personId && !people.has(item.personId)) missingTaskPerson += 1;
      if (item.teamId && !teams.has(item.teamId)) missingTaskTeam += 1;
      if (item.dependency && !keys.has(item.dependency)) missingTaskDependency += 1;
    }
  }

  for (const transaction of transactions) {
    const module = String(transaction.data.moduleSlug || transaction.data.module || '').toLowerCase();
    const isPurchase = ['bills', 'expenses', 'vendor-credits', 'vendor-payments', 'purchases'].includes(module);
    if (isPurchase && !transaction.data.vendorId) purchaseWithoutVendorId += 1;
  }

  for (const invoice of invoices) {
    const orderId = invoice.data.orderId;
    if (orderId && !orderById.has(orderId)) badInvoiceOrderLink += 1;
    if (orderId && orderById.has(orderId) && orderById.get(orderId).invoiceId && orderById.get(orderId).invoiceId !== invoice.id) badInvoiceOrderLink += 1;
  }
  for (const order of orders) {
    if (order.data.invoiceId && !invoiceById.has(order.data.invoiceId)) badInvoiceOrderLink += 1;
  }

  for (const journal of byCollection('ERP_Journals')) {
    const type = String(journal.data.sourceType || '').toLowerCase();
    const sourceId = journal.data.sourceId;
    if (!sourceId) { missingJournalSource += 1; continue; }
    if (type === 'opening balance' && !bankAccountIds.has(sourceId)) missingJournalSource += 1;
    else if (type !== 'opening balance' && !transactionIds.has(sourceId)) missingJournalSource += 1;
  }

  add('customer_id_collision_across_masters', ambiguousCustomer);
  add('engagement_missing_client', missingEngagementClient);
  add('task_assignee_missing_person', missingTaskPerson);
  add('task_team_missing_team', missingTaskTeam);
  add('task_dependency_missing_within_engagement', missingTaskDependency);
  add('purchase_transaction_missing_vendor_id', purchaseWithoutVendorId);
  add('legacy_invoice_order_link_inconsistent', badInvoiceOrderLink);
  add('journal_source_missing_or_unresolvable', missingJournalSource);

  return {
    reportType: 'nad-auditx-relationship-preflight',
    mode: 'read-only-snapshot-analysis',
    documentCount: docs.length,
    findingCounts: counts,
    note: 'Counts only. This report contains no document IDs, names, emails, financial values, or field contents. Zero findings do not validate relationships omitted from the supplied snapshot.'
  };
}

try {
  const options = args(process.argv.slice(2));
  if (options.help) { process.stdout.write(`${usage()}\n`); process.exit(0); }
  if (!options.input) throw new Error(`--input is required. ${usage()}`);
  const snapshot = JSON.parse(await readFile(options.input, 'utf8'));
  const report = `${JSON.stringify(inspect(normalizeDocuments(snapshot)), null, 2)}\n`;
  if (options.output) await writeFile(options.output, report, { flag: 'wx', mode: 0o600 });
  else process.stdout.write(report);
} catch (error) {
  process.stderr.write(`Preflight stopped: ${error instanceof Error ? error.message : 'invalid input'}\n`);
  process.exitCode = 1;
}
