'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { assignEngagementRole, getEngagementRoleAssignment, listEngagementRoles } from '@/lib/crm-engagement-access';
import type { User } from '@/lib/types';

export function EngagementRoleDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const [roles, setRoles] = useState<Awaited<ReturnType<typeof listEngagementRoles>>>();
  const [choice, setChoice] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void Promise.all([listEngagementRoles(), getEngagementRoleAssignment(user.userid)]).then(([available, assignment]) => {
      if (!current) return;
      setRoles(available);
      setChoice(assignment === undefined && user.crmPermissions?.length ? 'legacy' : assignment ?? '');
    }).catch(() => {
      if (current) setLoadError('Could not load the engagement roles or the current assignment.');
    });
    return () => { current = false; };
  }, [user.userid, user.crmPermissions]);

  async function save() {
    if (busy || !roles || choice === 'legacy') return;
    setBusy(true);
    setSaveError('');
    try {
      await assignEngagementRole(user.userid, choice || null);
      onClose();
    } catch {
      setSaveError('Could not save the engagement role. Check your access and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Audit engagement role for {user.name}</DialogTitle>
          <DialogDescription>Assign access to the CRM audit engagement workspace.</DialogDescription>
        </DialogHeader>
        <label className="block space-y-1 text-sm font-medium">
          <span>Audit engagement role</span>
          <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={choice}
            disabled={!roles || busy} onChange={(event) => setChoice(event.target.value)}>
            <option value="">No engagement role</option>
            {choice === 'legacy' && <option value="legacy">Existing engagement permissions</option>}
            {choice && choice !== 'legacy' && roles && !roles.some((role) => role.id === choice) && <option value={choice} disabled>Unavailable role</option>}
            {roles?.map((role) => <option value={role.id} key={role.id}>{role.name}</option>)}
          </select>
        </label>
        {(loadError || saveError) && <p role="alert" className="text-sm text-destructive">{loadError || saveError}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={() => void save()} disabled={!roles || busy || choice === 'legacy' || Boolean(choice && !roles.some((role) => role.id === choice))}>
            {busy ? 'Saving…' : 'Save role'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
