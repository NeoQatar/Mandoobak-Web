import {
  Bytes,
  addDoc,
  collection,
  type Transaction,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

export type CRMContact = {
  name: string;
  role: string;
  email: string;
  phone: string;
  isPrimary?: boolean;
};

export type ClientKYCDocument = {
  documentId: string;
  name: string;
  issuingAuthority: string;
  mandatory: boolean;
  expiryRequired: boolean;
  expiryMonths?: number;
  referenceNumber: string;
  expiresOn: string;
  fileName: string;
  fileUrl: string;
  attachmentId?: string;
  parts?: number;
  status: 'Missing' | 'Valid' | 'Expired' | 'Expiring Soon';
};

export type CRMClient = {
  id?: string;
  code: string;
  legalName: string;
  registeredAddress: string;
  legalStructure: string;
  industry: string;
  crNumber: string;
  tin: string;
  fiscalYearEnd: string;
  status: 'Active' | 'Inactive' | 'Suspended';
  followUpStatus: 'Not Due' | 'Follow-Up Due' | 'Proposal Sent' | 'Re-appointed';
  leadPartner: string;
  engagementManager: string;
  contacts: CRMContact[];
  kycDocuments: ClientKYCDocument[];
  createdAt?: unknown;
  updatedAt?: unknown;
};

export type PlanningFile = {
  title: string;
  category: string;
  fileName: string;
  fileUrl: string;
  addedAt: string;
};

export type EngagementMilestone = {
  title: string;
  dueDate: string;
  status: 'Planned' | 'In Progress' | 'Complete';
};

export type ManagerReview = {
  status: 'Approved' | 'Needs Changes';
  reviewerUid: string;
  reviewerName: string;
  eventId: string;
  reviewedAt?: unknown;
  notes: string;
};

export type CRMEngagement = {
  id?: string;
  archived?: boolean;
  code: string;
  clientId: string;
  clientName: string;
  type: string;
  templateName: string;
  assuranceFramework: string;
  financialImportEnabled?: boolean;
  regulatoryAuthority?: string;
  reportType?: string;
  jurisdiction?: string;
  templateVersion?: string;
  templateId?: string;
  procedurePlan?: Record<string,string>;
  milestones?: Record<string, EngagementMilestone>;
  managerReview?: ManagerReview;
  scopeDescription?: string;
  practiceGuidanceNotes?: string;
  financialYear: number;
  periodStart: string;
  periodEnd: string;
  materiality: number;
  teamId: string;
  teamName: string;
  teamManager: string;
  teamMembers: string[];
  planningTarget: string;
  executionTarget: string;
  completionTarget: string;
  status: 'Planning' | 'In Progress' | 'Review' | 'Final Sign-off' | 'Closed' | 'On Hold';
  documents: PlanningFile[];
  createdAt?: unknown;
  updatedAt?: unknown;
};

export type CRMRecord = { id?: string; [key: string]: unknown };

export const defaultKYCDocuments = [
  { id: 'cr', name: 'Commercial Registration (CR)', authority: 'Ministry of Commerce and Industry (MOCI)', mandatory: false, expiryRequired: true, expiryMonths: 12 },
  { id: 'establishment', name: 'Establishment ID / Computer Card', authority: 'Ministry of Interior (MOI)', mandatory: true, expiryRequired: true, expiryMonths: 12 },
  { id: 'tax', name: 'Qatar Tax Authority (GTA) Tax Card & TIN', authority: 'General Tax Authority (GTA - Dhareeba)', mandatory: true, expiryRequired: true, expiryMonths: 24 },
  { id: 'aoa', name: 'Articles of Association (AOA) & Commercial Contract', authority: 'Ministry of Justice / MOCI', mandatory: true, expiryRequired: false },
  { id: 'ubo', name: 'Passport & QID of Ultimate Beneficial Owners (UBO > 10%)', authority: 'Qatar Central Bank / AML Law No. 20 of 2019', mandatory: true, expiryRequired: true, expiryMonths: 36 },
  { id: 'signatory', name: 'Authorized Signatory Qatar ID (QID) Front & Back', authority: 'Ministry of Interior (MOI)', mandatory: true, expiryRequired: true, expiryMonths: 12 },
];

export const defaultSequences = [
  { id: 'client', label: 'Client / Company Entity ID', prefix: 'CLT', includeYear: false, separator: '-', suffix: '', width: 4, resetPolicy: 'Never' },
  { id: 'engagement', label: 'Engagement Unique Code', prefix: 'ENG', includeYear: true, separator: '-', suffix: '', width: 4, resetPolicy: 'Yearly' },
  { id: 'working-paper', label: 'Working Paper Reference', prefix: 'WP', includeYear: true, separator: '-', suffix: '', width: 4, resetPolicy: 'Yearly' },
  { id: 'finding', label: 'Audit Finding & Observation ID', prefix: 'FND', includeYear: true, separator: '-', suffix: '', width: 3, resetPolicy: 'Yearly' },
  { id: 'pbc', label: 'Client PBC Document Request', prefix: 'PBC', includeYear: true, separator: '-', suffix: '', width: 4, resetPolicy: 'Yearly' },
  { id: 'report', label: 'Statutory Report & Engagement Letter', prefix: 'REP', includeYear: true, separator: '-', suffix: '', width: 4, resetPolicy: 'Yearly' },
  { id: 'invoice', label: 'Billing Fee Note & Tax Invoice', prefix: 'INV', includeYear: true, separator: '/', suffix: '/QA', width: 4, resetPolicy: 'Yearly' },
];

export const defaultRoles = [
  { id: 'firm-admin', name: 'Engagement Administrator', description: 'Manages audit engagements, manager review, and final sign-off.', permissions: ['manage_engagements', 'view_engagements', 'team_allocation', 'edit_findings', 'import_trial_balance', 'edit_workpapers', 'complete_procedures', 'review_procedures', 'clear_review_notes', 'approve_procedures', 'manager_review', 'eqcr', 'export_reports', 'final_signoff'] },
  { id: 'preparer', name: 'Preparer', permissions: ['view_engagements', 'edit_findings', 'import_trial_balance', 'edit_workpapers', 'complete_procedures'] },
  { id: 'reviewer', name: 'Reviewer', permissions: ['view_engagements', 'team_allocation', 'edit_findings', 'import_trial_balance', 'edit_workpapers', 'complete_procedures', 'review_procedures', 'clear_review_notes', 'manager_review', 'export_reports'] },
  { id: 'approver', name: 'Approver', permissions: ['view_engagements', 'edit_findings', 'import_trial_balance', 'edit_workpapers', 'complete_procedures', 'review_procedures', 'clear_review_notes', 'approve_procedures', 'manager_review', 'export_reports', 'final_signoff'] },
  { id: 'quality-controller', name: 'Quality Controller', permissions: ['view_engagements', 'edit_findings', 'review_procedures', 'clear_review_notes', 'manager_review', 'eqcr', 'export_reports'] },
  { id: 'guest', name: 'Guest', permissions: ['view_engagements'] },
];

export function watchCRM<T extends CRMRecord>(
  name: 'CRM_Clients' | 'CRM_Engagements',
  receive: (rows: Array<T & { id: string }>) => void,
  failed: (error: Error) => void,
) {
  return onSnapshot(collection(db, name), snapshot => {
    receive(snapshot.docs.map(row => ({ ...row.data(), id: row.id } as T & { id: string })));
  }, failed);
}

export async function crmList<T extends CRMRecord>(collectionName: string): Promise<Array<T & { id: string }>> {
  const snapshot = await getDocs(collection(db, collectionName));
  return snapshot.docs.map((record) => ({ ...record.data(), id: record.id }) as T & { id: string });
}

export async function crmGet<T extends CRMRecord>(collectionName: string, id: string): Promise<(T & { id: string }) | null> {
  const snapshot = await getDoc(doc(db, collectionName, id));
  return snapshot.exists() ? ({ ...snapshot.data(), id: snapshot.id } as T & { id: string }) : null;
}

export async function crmSave<T extends CRMRecord>(collectionName: string, record: T, activity = 'updated'): Promise<string> {
  const { id, ...data } = record;
  const reference = id ? doc(db, collectionName, id) : doc(collection(db, collectionName));
  // Settings forms can contain a counter read before another user allocated a code.
  if (collectionName === 'CRM_Sequences') {
    delete data.counter;
    delete data.counterPeriod;
  }
  await runTransaction(db, async transaction => {
    const code = collectionName === 'CRM_Clients' && !id && !data.code
      ? await allocateCode(transaction, 'client') : undefined;
    transaction.set(reference, {
      ...data, ...(code ? { code } : {}), updatedAt: serverTimestamp(),
      ...(id ? {} : { createdAt: serverTimestamp() }),
    }, { merge: true });
    transaction.set(doc(collection(db, 'CRM_Activity')), activityData(collectionName, reference.id, activity));
  });
  return reference.id;
}

export function documentStatus(item: ClientKYCDocument): ClientKYCDocument['status'] {
  if ((!item.attachmentId && !item.fileUrl) || (item.expiryRequired && !item.expiresOn)) return 'Missing';
  if (!item.expiresOn) return 'Valid';
  const days = Math.round((new Date(item.expiresOn + 'T00:00:00').getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return days < 0 ? 'Expired' : days <= 30 ? 'Expiring Soon' : 'Valid';
}

function filePart(clientId: string, attachmentId: string, index: number) {
  return doc(db, 'CRM_Clients', clientId, 'kycFiles', attachmentId, 'parts', String(index));
}

function deleteParts(tx: Transaction, clientId: string, item: ClientKYCDocument) {
  if (!item.attachmentId) return;
  for (let i = 0; i < (item.parts || 0); i++) tx.delete(filePart(clientId, item.attachmentId, i));
}

export async function saveClient(client: CRMClient, uploads: Record<string, File | null>) {
  const {id, ...data} = client;
  const ref = id ? doc(db, 'CRM_Clients', id) : doc(collection(db, 'CRM_Clients'));
  const files = Object.values(uploads).filter((file): file is File => !!file);
  if (files.some(file => file.size > 4 * 1024 ** 2) || files.reduce((sum,file) => sum + file.size, 0) > 6 * 1024 ** 2)
    throw Error('Choose files up to 4 MB each and 6 MB per save.');
  const chunks: {key: string; index: number; bytes: Bytes}[] = [];
  const documents = await Promise.all(data.kycDocuments.map(async item => {
    const file = uploads[item.documentId];
    let next = {...item};
    if (file) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const key = doc(collection(ref, 'kycFiles')).id;
      const chunkSize = 384 * 1024;
      const parts = Math.max(1, Math.ceil(bytes.length / chunkSize));
      for (let index = 0; index < parts; index++) chunks.push({key, index, bytes: Bytes.fromUint8Array(bytes.subarray(index * chunkSize, (index + 1) * chunkSize))});
      next = {...next, fileName: file.name, fileUrl: '', attachmentId: key, parts};
    } else if (file === null) {
      delete next.attachmentId;
      delete next.parts;
      next.fileName = next.fileUrl = '';
    }
    return {...next, status: documentStatus(next)};
  }));
  await runTransaction(db, async tx => {
    const prior = id ? await tx.get(ref) : null;
    if (id && (!prior?.exists() || JSON.stringify(prior.data().updatedAt) !== JSON.stringify(data.updatedAt)))
      throw Error('This client changed. Reopen the record before saving.');
    const code = id ? data.code : await allocateCode(tx, 'client');
    for (const old of (prior?.data()?.kycDocuments || [])) {
      if (old.attachmentId && !documents.some(item => item.attachmentId === old.attachmentId)) deleteParts(tx, ref.id, old);
    }
    for (const part of chunks) tx.set(filePart(ref.id, part.key, part.index), {bytes: part.bytes});
    tx.set(ref, {...data, code, kycDocuments: documents, updatedAt: serverTimestamp(), ...(id ? {} : {createdAt: serverTimestamp()})}, {merge:true});
    tx.set(doc(collection(db,'CRM_Activity')), activityData('CRM_Clients',ref.id,'client saved'));
  });
  return ref.id;
}

export async function readClientAttachment(clientId: string, item: ClientKYCDocument) {
  if (!item.attachmentId || !item.parts) throw Error('No attachment available.');
  const key = item.attachmentId;
  const parts = await Promise.all(Array.from({length:item.parts}, (_, i) => getDoc(filePart(clientId, key, i))));
  return new Blob(parts.map(part => {
    if (!part.exists()) throw Error('Attachment is incomplete.');
    return new Uint8Array((part.data().bytes as Bytes).toUint8Array()).buffer;
  }), {type:'application/octet-stream'});
}

export async function crmDelete(collectionName: string, id: string): Promise<void> {
  if (collectionName === 'CRM_KYCTemplates' && defaultKYCDocuments.some(item => item.id === id)) {
    await crmSave(collectionName, { id, active: false, archived: true }, 'KYC template archived');
    return;
  }
  if (collectionName === 'CRM_Clients') {
    const ref = doc(db, collectionName, id);
    await runTransaction(db, async tx => {
      const record = await tx.get(ref);
      for (const item of record.data()?.kycDocuments || []) deleteParts(tx, id, item);
      tx.delete(ref);
      tx.set(doc(collection(db, 'CRM_Activity')), activityData(collectionName, id, 'deleted'));
    });
    return;
  }
  const batch = writeBatch(db);
  batch.delete(doc(db, collectionName, id));
  batch.set(doc(collection(db, 'CRM_Activity')), activityData(collectionName, id, 'deleted'));
  await batch.commit();
}

function activityData(entityType: string, entityId: string, action: string, details = '') {
  const user = auth.currentUser;
  return {
    entityType,
    entityId,
    action,
    details,
    actorUid: user?.uid || '',
    actorEmail: user?.email || '',
    createdAt: serverTimestamp(),
  };
}

export async function crmAddActivity(entityType: string, entityId: string, action: string, details = ''): Promise<void> {
  await addDoc(collection(db, 'CRM_Activity'), activityData(entityType, entityId, action, details));
}

export async function saveEngagement(record: CRMEngagement | { id: string; status: CRMEngagement['status'] }) {
  const { id, ...data } = record;
  const reference = id ? doc(db, 'CRM_Engagements', id) : doc(collection(db, 'CRM_Engagements'));
  const log = doc(collection(db, 'CRM_Activity'));
  await runTransaction(db, async transaction => {
    if (id) {
      if ('clientId' in data) transaction.update(reference, { ...data, updatedAt: serverTimestamp() });
      else transaction.update(reference, { status: data.status, updatedAt: serverTimestamp() });
    } else {
      if (!('clientId' in data)) throw new Error('Missing engagement details.');
      const error = engagementError(data);
      if (error) throw new Error(error);
      const code = await allocateCode(transaction, 'engagement');
      transaction.set(reference, { ...data, code, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    transaction.set(log, activityData('CRM_Engagements', reference.id, id ? ('clientId' in data ? 'engagement updated' : 'engagement status changed') : 'engagement created'));
  });
  return reference.id;
}

export function engagementError(record: CRMEngagement) {
  if (!record.clientId || !record.periodStart || !record.periodEnd || !record.completionTarget)
    return 'Choose a client, reporting period and completion target.';
  if (record.periodEnd < record.periodStart) return 'The reporting period ends before it starts.';
  const targets = [record.planningTarget, record.executionTarget, record.completionTarget].filter(Boolean);
  if (targets.some((date, index) => index > 0 && date < targets[index - 1]))
    return 'Planning, execution and completion dates must be in order.';
  if (!Number.isFinite(record.materiality) || record.materiality < 0) return 'Enter a non-negative planning materiality.';
  return '';
}

export async function crmNextCode(sequenceId: string): Promise<string> {
  return runTransaction(db, transaction => allocateCode(transaction, sequenceId));
}

async function allocateCode(transaction: Transaction, sequenceId: string) {
  const defaults = defaultSequences.find((sequence) => sequence.id === sequenceId) || defaultSequences[0];
  const sequenceRef = doc(db, 'CRM_Sequences', sequenceId);
  const auditRef = doc(collection(db, 'CRM_SequenceHistory'));
    const snapshot = await transaction.get(sequenceRef);
    const sequence: Record<string, unknown> = { ...defaults, ...(snapshot.exists() ? snapshot.data() : {}) };
    const { counter, periodKey, code } = nextSequenceValue(sequence);
    const changes = { counter, counterPeriod: periodKey, updatedAt: serverTimestamp() };
    if (snapshot.exists()) transaction.update(sequenceRef, changes);
    else transaction.set(sequenceRef, { ...sequence, ...changes });
    transaction.set(auditRef, {
      sequenceId,
      code,
      actorUid: auth.currentUser?.uid || '',
      createdAt: serverTimestamp(),
      status: 'Allocated & Unique',
    });
    return code;
}

export function nextSequenceValue(sequence: Record<string, unknown>) {
    const now = new Date();
    const qatarDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const [year, month] = qatarDate.split('-');
    const resetPolicy = String(sequence.resetPolicy || 'Never');
    const periodKey = resetPolicy === 'Yearly'
      ? String(year)
      : resetPolicy === 'Monthly'
        ? `${year}-${month}`
        : '';
    const previousPeriod = String(sequence.counterPeriod || '');
    const counter = periodKey && previousPeriod !== periodKey ? 1 : Number(sequence.counter || 0) + 1;
    const numeric = String(counter).padStart(Number(sequence.width) || 4, '0');
    const yearPart = resetPolicy === 'Monthly' ? `${year}${month}${String(sequence.separator || '-')}` : sequence.includeYear || resetPolicy === 'Yearly' ? `${year}${String(sequence.separator || '-')}` : '';
    const code = `${String(sequence.prefix || 'ID')}${String(sequence.separator || '-')}${yearPart}${numeric}${String(sequence.suffix || '')}`;
    return { counter, periodKey, code };

}

export function kycTemplates(records: CRMRecord[]) {
  const all = new Map<string, CRMRecord>(defaultKYCDocuments.map(row => [row.id, { ...row, active: true, description: '' }]));
  for (const row of records) if (row.id) all.set(row.id, { ...all.get(row.id), ...row });
  return Array.from(all.values()).filter(row => !row.archived) as (CRMRecord & { id: string })[];
}
