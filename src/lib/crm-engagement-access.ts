import { doc, getDoc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { crmList, defaultRoles, type CRMRecord } from '@/lib/auditx-crm';

export const engagementPermissionChoices = [
  ['view_engagements', 'View Engagements', 'View assigned engagement files, schedules, and documents'],
  ['manage_engagements', 'Create & Manage Engagements', 'Create audit engagements and update their planning and workflow status'],
  ['team_allocation', 'Team Allocation', 'View team allocation queues and assign team members, sections, and hours'],
  ['edit_findings', 'Add & Edit Findings', 'Log, edit, and track audit findings and exceptions'],
  ['import_trial_balance', 'Import Trial Balance', 'Upload and map financial data within the audit engagement'],
  ['edit_workpapers', 'Edit Working Papers', 'Create and update lead schedules, grids, and test sheets'],
  ['complete_procedures', 'Complete Procedures', 'Perform audit procedures and mark them completed'],
  ['review_procedures', 'Review Procedures', 'Review completed procedures and working papers'],
  ['clear_review_notes', 'Clear Review Notes', 'Raise, track, and clear review notes and queries'],
  ['approve_procedures', 'Approve Procedures', 'Approve reviewed procedures and audit sections'],
  ['eqcr', 'Quality Check (EQCR)', 'Perform final quality control check before sign-off'],
  ['export_reports', 'Export Reports', 'Generate and export audit and factual finding reports'],
  ['final_signoff', 'Final Sign-Off & Lock', 'Authorize final engagement sign-off and lock the file'],
] as const;

export type EngagementPermission = typeof engagementPermissionChoices[number][0];
const allowed = new Set<string>(engagementPermissionChoices.map(([id]) => id));

export function engagementPermissionIds(value: unknown): EngagementPermission[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is EngagementPermission => typeof id === 'string' && allowed.has(id)))];
}

type EngagementRole = CRMRecord & { id: string; name: string; description?: string; permissions: EngagementPermission[] };

export async function listEngagementRoles(): Promise<EngagementRole[]> {
  const saved = await crmList<EngagementRole>('CRM_Roles');
  const roles = new Map<string, EngagementRole>(defaultRoles.map((role) => [role.id, { ...role, permissions: engagementPermissionIds(role.permissions) }]));
  for (const role of saved) {
    const preset = roles.get(role.id);
    const label = role.id === 'firm-admin' && role.name === 'Firm Admin' ? preset?.name ?? role.name : role.name;
    const description = role.id === 'firm-admin' && role.description === 'Manages firm profile, users, roles, templates, and all engagement permissions.'
      ? preset?.description
      : role.description;
    roles.set(role.id, { ...role, name: label, description, permissions: engagementPermissionIds(role.permissions) });
  }
  return [...roles.values()];
}

export async function getEngagementRoleAssignment(uid: string): Promise<string | null | undefined> {
  const snapshot = await getDoc(doc(db, 'CRM_EngagementAccess', uid));
  return snapshot.exists() ? snapshot.data().roleId ?? null : undefined;
}

export async function assignEngagementRole(uid: string, roleId: string | null) {
  const assignment = doc(db, 'CRM_EngagementAccess', uid);
  const role = roleId ? doc(db, 'CRM_Roles', roleId) : null;
  await runTransaction(db, async (transaction) => {
    if (role && !(await transaction.get(role)).exists()) {
      const preset = defaultRoles.find((item) => item.id === roleId);
      if (!preset) throw new Error('This engagement role is unavailable.');
      transaction.set(role, { name: preset.name, description: preset.description ?? '', permissions: engagementPermissionIds(preset.permissions), updatedAt: serverTimestamp() });
    }
    transaction.set(assignment, { roleId, updatedAt: serverTimestamp() });
  });
}

export function watchEngagementPermissions(uid: string, legacy: unknown, update: (permissions: EngagementPermission[]) => void) {
  let stopRole: (() => void) | undefined;
  const stopAssignment = onSnapshot(doc(db, 'CRM_EngagementAccess', uid), (snapshot) => {
    stopRole?.();
    const roleId = snapshot.data()?.roleId;
    if (!snapshot.exists()) {
      update(engagementPermissionIds(legacy));
    } else if (typeof roleId === 'string' && roleId && !roleId.includes('/')) {
      stopRole = onSnapshot(doc(db, 'CRM_Roles', roleId), (role) => update(engagementPermissionIds(role.data()?.permissions)), () => update([]));
    } else {
      update([]);
    }
  }, () => update([]));

  return () => {
    stopAssignment();
    stopRole?.();
  };
}
