import { Bytes, collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import type { CRMEngagement, EngagementMilestone } from './auditx-crm';

export const sections = ['procedures', 'documents', 'queries', 'findings', 'tasks', 'reports'] as const;
export type Section = typeof sections[number];
export type WorkItem = { title: string; notes: string; owner: string; due: string; shared: boolean; priority?: 'High' | 'Medium' | 'Low'; personId?: string; teamId?: string; dependency?: string; milestoneId?: string; procedureId?: string; taskId?: string; hours?: number; startDate?: string; createdDay?: string; finishedDay?: string; time?: string; filename?: string; parts?: number };
export type WorkList = { items: Record<string, WorkItem>; states: Record<string, string> };
export type AuditEvent = { id: string; action: string; actor: string; taskKey?: string; changes?: Record<string,{before:string;after:string}>; at?: { toDate(): Date } };
export type FileRecord = CRMEngagement & { signedBy?: string; signedAt?: { toDate(): Date } };
export const baseline = [
  ['acceptance', 'Document acceptance and independence'],
  ['scope', 'Confirm the engagement scope and reporting criteria'],
  ['planning', 'Assess risk and document planning materiality'],
  ['evidence', 'Perform planned tests and record supporting evidence'],
  ['exceptions', 'Evaluate exceptions and resolve review notes'],
  ['completion', 'Complete the final review and reporting checklist'],
] as const;
export function blankItem(title = ''): WorkItem {
  return { title, notes: '', owner: '', due: '', shared: false };
}
export function initialList(section: Section, plan: Record<string,string> = {}): WorkList {
  const steps = [...baseline, ...Object.entries(plan)];
  return section === 'procedures' ? {
    items: Object.fromEntries(steps.map(([id, title]) => [id, blankItem(title)])),
    states: Object.fromEntries(steps.map(([id]) => [id, 'Open'])),
  } : { items: {}, states: {} };
}
export const permissions = {
  procedures: 'complete_procedures', documents: 'edit_workpapers', queries: 'clear_review_notes',
  findings: 'edit_findings', tasks: 'manage_engagements', reports: 'export_reports',
} as const;
export function nextState(section: Section, state: string) {
  if (section === 'procedures') return ({ Open: 'Completed', Completed: 'Reviewed', Reviewed: 'Approved' } as Record<string,string>)[state];
  if (section === 'tasks') return ({Open:'In Progress','In Progress':'In Review','In Review':'Resolved',Resolved:'Open'} as Record<string,string>)[state];
  if (section === 'reports') return state === 'Draft' ? 'Issued' : undefined;
  if (section === 'documents') return undefined;
  return state === 'Open' ? 'Resolved' : 'Open';
}
export function statePermission(section: Section, state: string) {
  if (section === 'procedures' && state === 'Completed') return 'review_procedures';
  if (section === 'procedures' && state === 'Reviewed') return 'approve_procedures';
  return permissions[section];
}
const root = (id: string) => doc(db, 'CRM_Engagements', id);
const work = (id: string, section: Section) => doc(root(id), 'work', section);
const log = (id: string) => doc(collection(root(id), 'events'));
function identity() {
  const user = auth.currentUser;
  if (!user) throw Error('Sign in to access the file.');
  return { actor: user.email || user.uid, uid: user.uid, at: serverTimestamp() };
}
export function watchFile(id: string, receive: (file: FileRecord | null) => void, fail: (error: Error) => void) {
  return onSnapshot(root(id), snap => receive(snap.exists() ? snap.data() as FileRecord : null), fail);
}
export function watchList(id: string, section: Section, receive: (list: WorkList) => void, fail: (error: Error) => void) {
  let version = 0;
  const stop = onSnapshot(work(id, section), snap => {
    const current = ++version;
    if (snap.exists()) receive(snap.data() as WorkList);
    else if (section !== 'procedures') receive(initialList(section));
    else void getDoc(root(id)).then(parent=>{
      if (version === current) receive(initialList(section,parent.data()?.procedurePlan));
    }).catch(fail);
  }, fail);
  return () => { version++; stop(); };
}
export function watchEvents(id: string, receive: (events: AuditEvent[]) => void, fail: (error: Error) => void) {
  return onSnapshot(query(collection(root(id), 'events'), orderBy('at','desc')), snap => receive(snap.docs.map(d => ({ ...d.data(), id: d.id } as AuditEvent))), fail);
}
export function newItemId(id: string) { return doc(collection(root(id),'work')).id; }
export async function recordAccess(id: string, action: string) {
  await runTransaction(db, async tx => { tx.set(log(id), { ...identity(), action }); });
}
export async function saveMilestone(id: string, key: string, value: EngagementMilestone | null) {
  const event = log(id);
  await runTransaction(db, async tx => {
    const parent = await tx.get(root(id));
    if (!parent.exists() || parent.data().signedAt || parent.data().status === 'Closed' || parent.data().managerReview?.status === 'Approved') throw Error('Return the manager review before changing milestones.');
    const milestones = { ...(parent.data().milestones || {}) } as Record<string, EngagementMilestone>;
    const tasksSnap = value === null ? await tx.get(work(id, 'tasks')) : null;
    if (value === null && tasksSnap?.exists() && Object.values((tasksSnap.data() as WorkList).items).some(task => task.milestoneId === key)) throw Error('Reassign tasks linked to this milestone before deleting it.');
    if (value) {
      if (!value.title.trim() || !value.dueDate) throw Error('Enter a milestone title and due date.');
      milestones[key] = { ...value, title: value.title.trim() };
    } else delete milestones[key];
    tx.update(root(id), { milestones, updatedAt: serverTimestamp() });
    tx.set(event, { ...identity(), action: value ? `Milestone · ${value.title} · Saved` : `Milestone · ${key} · Deleted` });
  });
}
function workCompletionBlockers(lists: Record<Section, WorkList>) {
  const reasons: string[] = [];
  if (!Object.keys(lists.procedures.states).length || Object.values(lists.procedures.states).some(state => state !== 'Approved')) reasons.push('Approve every audit procedure');
  for (const section of ['queries', 'findings', 'tasks'] as const) {
    if (Object.values(lists[section].states).some(state => state !== 'Resolved')) reasons.push(`Resolve all ${section}`);
  }
  return reasons;
}
export function managerReviewBlockers(lists: Record<Section, WorkList>) {
  return workCompletionBlockers(lists);
}
export async function submitManagerReview(id: string, status: 'Approved' | 'Needs Changes', notes: string) {
  if (status === 'Needs Changes' && !notes.trim()) throw Error('Explain the changes required before returning the engagement.');
  const event = log(id);
  await runTransaction(db, async tx => {
    const parent = await tx.get(root(id));
    if (!parent.exists() || parent.data().signedAt || parent.data().status === 'Closed') throw Error('This engagement is closed.');
    if (status === 'Approved') {
      const rows = await Promise.all(sections.map(async section => {
        const snap = await tx.get(work(id, section));
        return [section, snap.exists() ? snap.data() : initialList(section, parent.data().procedurePlan)];
      }));
      const pending = workCompletionBlockers(Object.fromEntries(rows) as Record<Section, WorkList>);
      if (pending.length) throw Error(pending.join('. '));
    }
    const actor = identity();
    tx.update(root(id), {
      managerReview: { status, reviewerUid: actor.uid, reviewerName: actor.actor, eventId: event.id, reviewedAt: serverTimestamp(), notes: notes.trim().slice(0, 4000) },
      status: status === 'Approved' ? 'Final Sign-off' : 'In Progress',
      updatedAt: serverTimestamp(),
    });
    tx.set(event, { ...actor, action: `Manager review · ${status}` });
  });
}
export async function updateWork(id: string, section: Section, key: string, item: WorkItem, expected: string | null, advance: boolean, file?: File, original?: WorkItem) {
  if (!item.title.trim()) throw Error('Enter a title.');
  if (file && file.size > 4 * 1024 * 1024) throw Error('Choose a file of 4 MB or less.');
  const bytes = file ? new Uint8Array(await file.arrayBuffer()) : undefined;
  const partSize = 384 * 1024;
  const entry: WorkItem = { ...item, title: item.title.trim(), ...(file && bytes ? { filename: file.name, parts: Math.max(1, Math.ceil(bytes.length / partSize)) } : {}) };
  const event = log(id);
  await runTransaction(db, async tx => {
    const parent = await tx.get(root(id));
    if (!parent.exists() || parent.data().signedAt || parent.data().status === 'Closed') throw Error('This engagement is closed.');
    if (parent.data().managerReview?.status === 'Approved') throw Error('Return the manager review before changing engagement work.');
    const ref = work(id,section);
    const snap = await tx.get(ref);
    const list = snap.exists() ? snap.data() as WorkList : initialList(section,parent.data().procedurePlan);
    let procedureList: WorkList | undefined;
    let taskList: WorkList | undefined;
    if (['tasks','documents','findings'].includes(section)) {
      const procedureSnap = await tx.get(work(id, 'procedures'));
      procedureList = procedureSnap.exists() ? procedureSnap.data() as WorkList : initialList('procedures', parent.data().procedurePlan);
    }
    if (section === 'findings') {
      const taskSnap = await tx.get(work(id, 'tasks'));
      taskList = taskSnap.exists() ? taskSnap.data() as WorkList : initialList('tasks');
    }
    const current = list.states[key] ?? null;
    if (current !== expected) throw Error('This record changed. Refresh and try again.');
    if (original && Object.keys(original).some(k => original[k as keyof WorkItem] !== list.items[key]?.[k as keyof WorkItem])) throw Error('Another user edited this record. Reopen it to load the latest version.');
    const state = advance && current ? nextState(section,current) : current || (section === 'reports' ? 'Draft' : 'Open');
    if (!state) throw Error('This workflow is complete.');
    let savedItem = advance ? list.items[key] : entry;
    const changes: Record<string,{before:string;after:string}> = {};
    if (!advance && section === 'tasks') {
      if (savedItem.milestoneId && !parent.data().milestones?.[savedItem.milestoneId]) throw Error('Choose a milestone from this engagement.');
      if (savedItem.procedureId && !procedureList?.items[savedItem.procedureId]) throw Error('Choose an audit procedure from this engagement.');
    }
    if (!advance && section === 'documents' && savedItem.procedureId && !procedureList?.items[savedItem.procedureId]) throw Error('Choose an audit procedure from this engagement.');
    if (!advance && section === 'findings') {
      if (savedItem.taskId && !taskList?.items[savedItem.taskId]) throw Error('Choose an employee task from this engagement.');
      if (savedItem.procedureId && !procedureList?.items[savedItem.procedureId]) throw Error('Choose an audit procedure from this engagement.');
    }
    if (section === 'tasks') {
      const seen = new Set([key]);
      let predecessor = savedItem.dependency;
      while (predecessor) {
        if (seen.has(predecessor) || !list.items[predecessor]) throw Error('Choose a dependency without a cycle in the same engagement.');
        seen.add(predecessor);
        predecessor = list.items[predecessor].dependency;
      }
      if (state !== 'Open' && savedItem.dependency && list.states[savedItem.dependency] !== 'Resolved') throw Error('Complete the dependency first.');
      if (current === 'Resolved' && state === 'Open' && Object.entries(list.items).some(([id,row])=>row.dependency===key && list.states[id]!=='Open')) throw Error('Reopen dependent tasks first.');
      if (current === 'Resolved' && !advance) throw Error('Reopen the completed task before editing.');
      const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qatar'}).format(new Date());
      savedItem = {...savedItem,createdDay:list.items[key]?.createdDay || day,finishedDay:state==='Resolved'?day:''};
      for (const field of ['title','notes','owner','due','startDate','time','teamId','personId','dependency','milestoneId','procedureId','priority','hours'] as const) {
        const before = String(list.items[key]?.[field] ?? ''), after = String(savedItem[field] ?? '');
        if (before !== after) changes[field] = {before,after};
      }
      if (state !== current) changes.status = {before:current || '',after:state};
    }
    tx.set(ref, { items: { ...list.items, [key]: savedItem }, states: { ...list.states, [key]: state }, key, event: event.id });
    if (bytes) for (let index = 0; index < (entry.parts || 0); index++) {
      tx.set(doc(root(id),'attachments',key,'parts',String(index)), { index, data: Bytes.fromUint8Array(bytes.slice(index * partSize,(index+1)*partSize)) });
    }
    tx.set(event, { ...identity(), ...(section === 'tasks' ? {taskKey:key,changes}:{}), action: section + ' · ' + savedItem.title + ' · ' + (advance ? state : current ? 'Edited' : 'Added') });
  });
}
export async function deleteWork(id: string, section: Section, key: string, expected: string) {
  const event = log(id);
  await runTransaction(db, async tx => {
    const parent = await tx.get(root(id));
    if (!parent.exists() || parent.data().signedAt || parent.data().status === 'Closed') throw Error('This engagement is closed.');
    if (parent.data().managerReview?.status === 'Approved') throw Error('Return the manager review before changing engagement work.');
    const ref = work(id, section);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw Error('This record no longer exists.');
    const list = snap.data() as WorkList;
    if (list.states[key] !== expected || !list.items[key]) throw Error('This record changed. Refresh and try again.');
    const linkedLists = await Promise.all((section === 'tasks' ? ['findings'] : section === 'procedures' ? ['tasks','documents','findings'] : []).map(async name => {
      const linked = await tx.get(work(id, name as Section));
      return linked.exists() ? linked.data() as WorkList : initialList(name as Section);
    }));
    if (section === 'tasks' && Object.values(linkedLists[0]?.items || {}).some(item => item.taskId === key)) throw Error('Remove or reassign findings linked to this task first.');
    if (section === 'procedures' && (linkedLists[0] && Object.values(linkedLists[0].items).some(item => item.procedureId === key)
      || linkedLists[1] && Object.values(linkedLists[1].items).some(item => item.procedureId === key)
      || linkedLists[2] && Object.values(linkedLists[2].items).some(item => item.procedureId === key))) throw Error('Reassign related tasks, working papers, and findings before deleting this procedure.');
    if (Object.entries(list.items).some(([otherKey, item]) => otherKey !== key && item.dependency === key)) throw Error('Reassign or remove tasks that depend on this task first.');
    const items = { ...list.items };
    const states = { ...list.states };
    delete items[key];
    delete states[key];
    tx.set(ref, { ...list, items, states, key: '', event: event.id });
    tx.set(event, { ...identity(), taskKey: key, changes: { status: { before: expected, after: 'Deleted' } }, action: section + ' · ' + list.items[key].title + ' · Deleted' });
  });
}
export async function downloadEvidence(id: string, key: string, item: WorkItem) {
  const snap = await getDocs(query(collection(root(id),'attachments',key,'parts'),orderBy('index')));
  if (!item.parts || snap.size !== item.parts) throw Error('The file is incomplete.');
  const blob = new Blob(snap.docs.map(row => (row.data().data as Bytes).toUint8Array().slice().buffer));
  await recordAccess(id,'Downloaded · '+item.title);
  downloadBlob(blob,item.filename || item.title);
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
export async function assignTeam(id: string, team: { id: string; name: string; manager: string; members: string[] }) {
  await runTransaction(db, async tx => {
    const snap = await tx.get(root(id));
    if (!snap.exists() || snap.data().signedAt || snap.data().status === 'Closed') throw Error('This engagement is closed.');
    if (snap.data().managerReview?.status === 'Approved') throw Error('Return the manager review before changing the assigned team.');
    tx.update(root(id), { teamId: team.id, teamName: team.name, teamManager: team.manager, teamMembers: team.members, updatedAt: serverTimestamp() });
    tx.set(log(id), { ...identity(), action: 'Assigned team · '+team.name });
  });
}
export function blockers(lists: Record<Section,WorkList>) {
  const reasons = workCompletionBlockers(lists);
  if (!Object.values(lists.reports.states).includes('Issued')) reasons.push('Issue a report or deliverable');
  return reasons;
}
export async function signOff(id: string) {
  await runTransaction(db, async tx => {
    const file = await tx.get(root(id));
    if (!file.exists() || file.data().status === 'Closed') throw Error('The file is already closed.');
    if (file.data().status !== 'Final Sign-off' || file.data().managerReview?.status !== 'Approved') throw Error('An approved manager review is required before partner sign-off.');
    const rows = await Promise.all(sections.map(async section => {
      const snap = await tx.get(work(id,section));
      return [section, snap.exists() ? snap.data() : initialList(section)];
    }));
    const pending = blockers(Object.fromEntries(rows));
    if (pending.length) throw Error(pending.join('. '));
    const actor = identity();
    tx.update(root(id), { status: 'Closed', signedAt: serverTimestamp(), signedBy: actor.uid, updatedAt: serverTimestamp() });
    tx.set(log(id), { ...actor, action: 'Partner sign-off · file closed' });
  });
}
