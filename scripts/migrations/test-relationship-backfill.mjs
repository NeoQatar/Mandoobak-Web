import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { assertEmulatorOnly, runRelationshipBackfill } from './001-backfill-relationship-references.mjs';

assertEmulatorOnly();
const projectId = 'demo-auditx';
const prefix = `migration-test-${randomUUID().slice(0, 12)}-`;
const app = initializeApp({ projectId }, 'relationship-backfill-test');
const db = getFirestore(app);
const created = [];

async function put(collection, id, data) {
  const ref = db.collection(collection).doc(id);
  await ref.set(data);
  created.push(ref);
  return ref;
}

async function main() {
  const crmOnly = `${prefix}client-crm`;
  const erpOnly = `${prefix}client-erp`;
  const shared = `${prefix}client-shared`;
  await put('CRM_Clients', crmOnly, { legalName: 'Synthetic CRM client' });
  await put('ERP_Customers', erpOnly, { displayName: 'Synthetic ERP customer' });
  await put('CRM_Clients', shared, { legalName: 'Synthetic ambiguous client' });
  await put('ERP_Customers', shared, { displayName: 'Synthetic ambiguous customer' });

  await put('ERP_Transactions', `${prefix}tx-crm`, { customerId: crmOnly, moduleSlug: 'invoices' });
  await put('ERP_Transactions', `${prefix}tx-erp`, { customerId: erpOnly, moduleSlug: 'invoices' });
  await put('ERP_Transactions', `${prefix}tx-ambiguous`, { customerId: shared, moduleSlug: 'invoices' });
  await put('ERP_Transactions', `${prefix}tx-missing`, { customerId: `${prefix}absent`, moduleSlug: 'invoices' });

  await put('orders', `${prefix}order-a`, { orderId: `${prefix}order-a` });
  await put('invoices', `${prefix}invoice-a`, { orderId: `${prefix}order-a` });
  await put('orders', `${prefix}order-b`, { invoiceId: `${prefix}invoice-b` });
  await put('invoices', `${prefix}invoice-b`, {});
  await put('invoices', `${prefix}invoice-orphan`, { orderId: `${prefix}missing-order` });
  await put('orders', `${prefix}order-conflict`, { invoiceId: `${prefix}invoice-other` });
  await put('invoices', `${prefix}invoice-other`, { orderId: `${prefix}different-order` });

  const plan = await runRelationshipBackfill(db, { prefix });
  assert.equal(plan.mode, 'dry-run');
  assert.equal(plan.customerSourceFieldsAdded, 2);
  assert.equal(plan.ambiguousCustomerReferences, 1);
  assert.equal(plan.missingCustomerReferences, 1);
  assert.equal(plan.invoiceOrderFieldsAdded, 2);
  assert.equal(plan.unresolvedInvoiceOrderReferences, 2);
  assert.equal(plan.conflictingReferences, 1);
  assert.equal(plan.documentsUpdated, 0);

  const applied = await runRelationshipBackfill(db, { apply: true, prefix });
  assert.equal(applied.documentsUpdated, 4);
  assert.equal((await db.collection('ERP_Transactions').doc(`${prefix}tx-crm`).get()).data().customerSourceCollection, 'CRM_Clients');
  assert.equal((await db.collection('ERP_Transactions').doc(`${prefix}tx-erp`).get()).data().customerSourceCollection, 'ERP_Customers');
  assert.equal((await db.collection('ERP_Transactions').doc(`${prefix}tx-ambiguous`).get()).data().customerSourceCollection, undefined);
  assert.equal((await db.collection('orders').doc(`${prefix}order-a`).get()).data().invoiceId, `${prefix}invoice-a`);
  assert.equal((await db.collection('invoices').doc(`${prefix}invoice-b`).get()).data().orderId, `${prefix}order-b`);

  const rerun = await runRelationshipBackfill(db, { apply: true, prefix });
  assert.equal(rerun.documentsUpdated, 0, 'migration must be idempotent');
  assert.equal(rerun.ambiguousCustomerReferences, 1, 'ambiguous links must remain untouched');

  console.log('PASS emulator relationship migration: deterministic links backfilled, ambiguous/dangling/conflicting links preserved, rerun idempotent');
}

try {
  await main();
} finally {
  for (let offset = 0; offset < created.length; offset += 400) {
    const batch = db.batch();
    for (const ref of created.slice(offset, offset + 400)) batch.delete(ref);
    await batch.commit();
  }
  await app.delete();
}
