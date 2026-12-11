import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROJECT_ID = 'demo-auditx';
const EMULATOR_HOST = '127.0.0.1';

export function assertEmulatorOnly(env = process.env) {
  const [host, port, extra] = (env.FIRESTORE_EMULATOR_HOST || '').split(':');
  if (host !== EMULATOR_HOST || !/^\d{1,5}$/.test(port || '') || Number(port) < 1 || Number(port) > 65535 || extra || env.GCLOUD_PROJECT !== PROJECT_ID) {
    throw new Error(`Refusing to run outside a local ${PROJECT_ID} Firestore emulator on ${EMULATOR_HOST}.`);
  }
}

function parseArgs(argv) {
  const options = { apply: false, prefix: '' };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--only-prefix') {
      if (!argv[index + 1]) throw new Error('--only-prefix requires a document ID prefix.');
      options.prefix = argv[++index];
    } else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

const hasPrefix = (snapshot, prefix) => !prefix || snapshot.id.startsWith(prefix);

export async function runRelationshipBackfill(db, { apply = false, prefix = '' } = {}) {
  const [crmClients, erpCustomers, transactions, invoices, orders] = await Promise.all([
    db.collection('CRM_Clients').get(),
    db.collection('ERP_Customers').get(),
    db.collection('ERP_Transactions').get(),
    db.collection('invoices').get(),
    db.collection('orders').get(),
  ]);

  const crmClientIds = new Set(crmClients.docs.map((doc) => doc.id));
  const erpCustomerIds = new Set(erpCustomers.docs.map((doc) => doc.id));
  const invoiceById = new Map(invoices.docs.map((doc) => [doc.id, doc]));
  const orderById = new Map(orders.docs.map((doc) => [doc.id, doc]));
  const writes = new Map();
  const report = {
    reportType: 'nad-auditx-relationship-backfill',
    mode: apply ? 'apply' : 'dry-run',
    target: PROJECT_ID,
    documentPrefix: prefix || '(all emulator documents)',
    customerSourceFieldsAdded: 0,
    ambiguousCustomerReferences: 0,
    missingCustomerReferences: 0,
    invoiceOrderFieldsAdded: 0,
    unresolvedInvoiceOrderReferences: 0,
    conflictingReferences: 0,
    documentsToUpdate: 0,
    documentsUpdated: 0,
  };

  for (const transaction of transactions.docs) {
    if (!hasPrefix(transaction, prefix)) continue;
    const data = transaction.data();
    const customerId = typeof data.customerId === 'string' ? data.customerId : '';
    if (!customerId) continue;

    const inCrm = crmClientIds.has(customerId);
    const inErp = erpCustomerIds.has(customerId);
    if (data.customerSourceCollection) {
      const sourceExists = data.customerSourceCollection === 'CRM_Clients' ? inCrm
        : data.customerSourceCollection === 'ERP_Customers' ? inErp : false;
      if (!sourceExists) report.conflictingReferences += 1;
      continue;
    }
    if (inCrm && inErp) {
      report.ambiguousCustomerReferences += 1;
      continue;
    }
    if (!inCrm && !inErp) {
      report.missingCustomerReferences += 1;
      continue;
    }

    const customerSourceCollection = inCrm ? 'CRM_Clients' : 'ERP_Customers';
    writes.set(transaction.ref.path, {
      ref: transaction.ref,
      data: { customerSourceCollection },
    });
    report.customerSourceFieldsAdded += 1;
  }

  const invoiceOrderCounts = new Map();
  for (const invoice of invoices.docs) {
    if (!hasPrefix(invoice, prefix)) continue;
    const orderId = invoice.data().orderId;
    if (typeof orderId === 'string' && orderId) {
      invoiceOrderCounts.set(orderId, (invoiceOrderCounts.get(orderId) || 0) + 1);
    }
  }
  const conflictedOrderIds = new Set([...invoiceOrderCounts].filter(([, count]) => count > 1).map(([id]) => id));

  for (const invoice of invoices.docs) {
    if (!hasPrefix(invoice, prefix)) continue;
    const orderId = invoice.data().orderId;
    if (typeof orderId !== 'string' || !orderId) continue;
    const order = orderById.get(orderId);
    if (!order) {
      report.unresolvedInvoiceOrderReferences += 1;
      continue;
    }
    if (conflictedOrderIds.has(orderId)) {
      report.conflictingReferences += 1;
      continue;
    }
    const reverseId = order.data().invoiceId;
    if (reverseId && reverseId !== invoice.id) {
      report.conflictingReferences += 1;
      continue;
    }
    if (!reverseId) {
      const pending = writes.get(order.ref.path) || { ref: order.ref, data: {} };
      pending.data.invoiceId = invoice.id;
      writes.set(order.ref.path, pending);
      report.invoiceOrderFieldsAdded += 1;
    }
  }

  for (const order of orders.docs) {
    if (!hasPrefix(order, prefix)) continue;
    const invoiceId = order.data().invoiceId;
    if (typeof invoiceId !== 'string' || !invoiceId) continue;
    const invoice = invoiceById.get(invoiceId);
    if (!invoice) {
      report.unresolvedInvoiceOrderReferences += 1;
      continue;
    }
    const invoiceOrderId = invoice.data().orderId;
    if (invoiceOrderId && invoiceOrderId !== order.id) {
      report.conflictingReferences += 1;
      continue;
    }
    if (!invoiceOrderId) {
      const pending = writes.get(invoice.ref.path) || { ref: invoice.ref, data: {} };
      pending.data.orderId = order.id;
      writes.set(invoice.ref.path, pending);
      report.invoiceOrderFieldsAdded += 1;
    }
  }

  report.documentsToUpdate = writes.size;
  if (apply) {
    const entries = [...writes.values()];
    for (let offset = 0; offset < entries.length; offset += 400) {
      const batch = db.batch();
      for (const entry of entries.slice(offset, offset + 400)) batch.update(entry.ref, entry.data);
      await batch.commit();
    }
    report.documentsUpdated = entries.length;
  }
  return report;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: FIRESTORE_EMULATOR_HOST=127.0.0.1:<port> GCLOUD_PROJECT=demo-auditx node scripts/migrations/001-backfill-relationship-references.mjs [--only-prefix <prefix>] [--apply]');
    return;
  }
  assertEmulatorOnly();
  const app = initializeApp({ projectId: PROJECT_ID }, 'relationship-backfill');
  try {
    const report = await runRelationshipBackfill(getFirestore(app), options);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await app.delete();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`Migration stopped: ${error instanceof Error ? error.message : 'unexpected error'}`);
    process.exitCode = 1;
  });
}
