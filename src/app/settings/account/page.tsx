'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/auth-context';
import { updateStoredBranding } from '@/lib/branding';

export default function AccountSettingsPage() {
  const { dbUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  async function updateBranding() {
    setSaving(true);
    setFailed(false);
    setMessage('');
    try {
      const count = await updateStoredBranding();
      setMessage(count ? `Updated branding in ${count} settings documents.` : 'The checked settings documents already use the current branding.');
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : 'Could not update branding.');
    } finally {
      setSaving(false);
    }
  }

  if (dbUser?.type !== 'admin') return <p className="p-5">Account settings require administrator access.</p>;
  return <section className="space-y-4 p-5">
    <h1 className="text-2xl font-semibold">Account Settings</h1>
    <div className="max-w-xl space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-semibold">Workspace branding</h2>
      <p className="text-sm text-muted-foreground">Update the previous brand name in the firm profile and stored About, Contact, Privacy, and Terms content.</p>
      <Button disabled={saving} onClick={() => void updateBranding()}>{saving ? 'Updating…' : 'Update stored branding'}</Button>
      {message && <p role={failed ? 'alert' : 'status'}>{message}</p>}
    </div>
  </section>;
}
