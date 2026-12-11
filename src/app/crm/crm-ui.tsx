'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { watchEngagementPermissions, type EngagementPermission } from '@/lib/crm-engagement-access';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, ShieldAlert } from 'lucide-react';

export function useEngagementAccess(enabled = true) {
  const { currentUser, dbUser, loading } = useAuth();
  const isAdmin = dbUser?.type === 'admin';
  const uid = enabled && !loading && !isAdmin && dbUser && dbUser.status !== 'Inactive' && dbUser.status !== 'Suspended' ? currentUser?.uid : undefined;
  const [result, setResult] = useState<{ uid: string; permissions: EngagementPermission[] }>();
  const legacy = dbUser?.crmPermissions;

  useEffect(() => {
    if (!uid) return;
    return watchEngagementPermissions(uid, legacy, (permissions) => setResult({ uid, permissions }));
  }, [uid, legacy]);

  const permissions = uid && result?.uid === uid ? result.permissions : [];
  return {
    isAdmin, permissions,
    loading: loading || Boolean(uid && result?.uid !== uid),
    canView: isAdmin || permissions.includes('view_engagements'),
    canManage: isAdmin || (permissions.includes('view_engagements') && permissions.includes('manage_engagements')),
    canSignOff: isAdmin || permissions.includes('final_signoff'),
  };
}

export function CRMAccess({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const { isAdmin, canView, loading } = useEngagementAccess(!adminOnly);
  if (loading) return <div className="flex min-h-48 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (adminOnly ? !isAdmin : !canView) return <div className="flex min-h-48 flex-col items-center justify-center gap-2 text-center"><ShieldAlert className="h-8 w-8 text-muted-foreground" /><h1 className="text-lg font-semibold">CRM access required</h1><p className="text-sm text-muted-foreground">Your account is inactive or does not have the permission required for this page.</p></div>;
  return <>{children}</>;
}

export function CRMHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-2xl font-bold tracking-tight">{title}</h1>{description && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>}</div>{action}</div>;
}

export function CRMStat({ label, value, help }: { label: string; value: string | number; help?: string }) {
  return <Card className="rounded-2xl border-slate-200/80 bg-white shadow-[0_6px_22px_rgba(15,49,85,0.035)]"><CardContent className="p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-2 text-2xl font-semibold text-[#163655]">{value}</p>{help && <p className="mt-1 text-xs text-muted-foreground">{help}</p>}</CardContent></Card>;
}

export function CRMInput({ label, value, onChange, type = 'text', placeholder, required, disabled }: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}{required ? ' *' : ''}</Label><Input id={id} type={type} value={value} placeholder={placeholder} required={required} disabled={disabled} onChange={(event) => onChange(event.target.value)} /></div>;
}

export function CRMSelect({ label, value, options, onChange, required }: {
  label: string;
  value: string;
  options: Array<string | { value: string; label: string }>;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const id = useId();
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}{required ? ' *' : ''}</Label><select id={id} className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={value} onChange={(event) => onChange(event.target.value)} required={required}>{options.map((option) => { const item = typeof option === 'string' ? { value: option, label: option } : option; return <option key={item.value} value={item.value}>{item.label}</option>; })}</select></div>;
}

export function CRMEmpty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="rounded-lg border border-dashed p-8 text-center"><h2 className="font-medium">{title}</h2>{description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}{action && <div className="mt-4">{action}</div>}</div>;
}

export function CRMToolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-3">{children}</div>;
}

export function CRMButton({ children, ...props }: React.ComponentProps<typeof Button>) {
  return <Button {...props}>{children}</Button>;
}
