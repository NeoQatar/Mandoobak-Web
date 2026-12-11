'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { DashboardSwitcher } from '@/components/dashboard-switcher';
import Link from 'next/link';
import {
  Activity, ArrowRight, ArrowUpRight, CalendarClock, Check, ChevronRight,
  CircleAlert, Clock3, FileCheck2, Layers3, RefreshCw, ShieldCheck, Users2,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { AnimatedNumber } from '@/components/ui/animated-number';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CRMAccess } from '@/app/crm/crm-ui';
import { crmList, CRMClient, CRMEngagement, CRMRecord } from '@/lib/auditx-crm';
import { addSixMonthAuditDemo } from '@/lib/task-samples';

type ActivityItem = CRMRecord & { action?: string; entityType?: string; details?: string; createdAt?: { toDate?: () => Date } | string };

const stages = ['Planning', 'In Progress', 'Review', 'Final Sign-off', 'Closed', 'On Hold'] as const;
const stageColors: Record<string, string> = {
  Planning: 'var(--brand-line)',
  'In Progress': 'var(--brand-accent)',
  Review: 'var(--brand-chart-alt)',
  'Final Sign-off': 'var(--brand-strong)',
  Closed: '#7ba99d',
  'On Hold': '#d0a24e',
};

function localDay(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function activityDate(value: ActivityItem['createdAt']) {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value.toDate?.();
  return date && !Number.isNaN(date.getTime())
    ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
    : '';
}

function DashboardContent() {
  const [clients, setClients] = useState<Array<CRMClient & { id: string }>>([]);
  const [engagements, setEngagements] = useState<Array<CRMEngagement & { id: string }>>([]);
  const [activity, setActivity] = useState<Array<ActivityItem & { id: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleMessage, setSampleMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [clientRows, engagementRows, activityRows] = await Promise.all([
        crmList<CRMClient>('CRM_Clients'),
        crmList<CRMEngagement>('CRM_Engagements'),
        crmList<ActivityItem>('CRM_Activity'),
      ]);
      setClients(clientRows);
      setEngagements(engagementRows);
      setActivity(activityRows.slice(0, 6));
    } catch (error) {
      console.error('Unable to load CRM dashboard', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const today = localDay();
  const activeEngagements = engagements.filter((row) => !['Closed', 'On Hold'].includes(row.status));
  const overdue = activeEngagements.filter((row) => row.completionTarget && row.completionTarget < today);
  const dueSoon = activeEngagements.filter((row) => row.completionTarget && row.completionTarget >= today && row.completionTarget <= localDay(new Date(Date.now() + 7 * 86400000)));
  const kycGaps = clients.filter((client) => (client.kycDocuments || []).some((item) => item.mandatory && item.status !== 'Valid'));
  const staffingGaps = activeEngagements.filter((item) => !item.teamManager && !item.teamMembers?.length);

  const chartData = useMemo(() => stages.map((status) => ({ status, count: engagements.filter((row) => row.status === status).length })), [engagements]);
  const upcoming = useMemo(() => activeEngagements
    .filter((item) => item.completionTarget)
    .sort((a, b) => a.completionTarget.localeCompare(b.completionTarget))
    .slice(0, 5), [activeEngagements]);

  const signals = [
    ...(overdue.length ? [{ level: 'high', title: `${overdue.length} engagement${overdue.length === 1 ? '' : 's'} past completion target`, detail: 'Review the close plan and agree a new milestone with the engagement lead.', href: '/crm/engagements', label: 'Review deadlines' }] : []),
    ...(kycGaps.length ? [{ level: 'medium', title: `${kycGaps.length} client${kycGaps.length === 1 ? '' : 's'} with KYC gaps`, detail: 'Mandatory documents are missing or not marked valid in the client file.', href: '/crm/clients', label: 'Review KYC' }] : []),
    ...(staffingGaps.length ? [{ level: 'medium', title: `${staffingGaps.length} active engagement${staffingGaps.length === 1 ? '' : 's'} without team allocation`, detail: 'Assign a manager or team members to make ownership clear.', href: '/crm/engagements', label: 'Assign teams' }] : []),
    ...(dueSoon.length ? [{ level: 'low', title: `${dueSoon.length} milestone${dueSoon.length === 1 ? '' : 's'} due this week`, detail: 'Check blockers early and keep the completion plan current.', href: '/crm/engagements', label: 'View milestones' }] : []),
  ].slice(0, 4);

  const now = new Date();
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';

  return <main className="min-h-[calc(100vh-3.5rem)] auditx-dashboard nad-glass-dashboard mx-auto max-w-[1500px] space-y-5 bg-background p-4 md:p-7">
    <DashboardSwitcher current="crm" />
    <div className="dashboard-banner nad-dashboard-hero flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5 md:p-6">
      <div>
        <p className="mb-1 text-sm font-medium text-[var(--brand-accent)]">{greeting}</p>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-foreground">Audit overview</h1>
        <p className="mt-1 text-sm text-slate-500">Engagement progress, deadlines, and work that needs attention.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={sampleBusy} className="min-h-11 rounded-xl border-slate-200 bg-white text-slate-700" onClick={async () => { setSampleBusy(true); setSampleMessage(''); try { const loaded = await addSixMonthAuditDemo(); setSampleMessage(loaded ? 'Six months of fictional audit examples added.' : 'Six-month sample is already loaded.'); await load(); } catch (cause) { setSampleMessage(cause instanceof Error ? cause.message : 'Could not load sample data.'); } finally { setSampleBusy(false); } }}>{sampleBusy ? 'Loading sample…' : 'Load 6-month sample'}</Button>
        <Button variant="outline" className="min-h-11 rounded-xl border-slate-200 bg-white text-slate-700" onClick={() => void load()}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button>
        <Button asChild variant="outline" className="min-h-11 rounded-xl border-slate-200 bg-white text-slate-700"><Link href="/crm/clients">Open clients</Link></Button>
        <Button asChild className="min-h-11 rounded-xl bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"><Link href="/crm/engagements">New engagement <ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
      </div>
    </div>
    {sampleMessage && <p role="status" className="rounded-lg border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900">{sampleMessage} <Link className="ml-2 font-semibold underline" href="/crm/task-dashboard">View task history</Link></p>}

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard label="Active engagements" value={loading || loadError ? '—' : activeEngagements.length} detail={loadError ? 'Records unavailable' : `${engagements.length} total in portfolio`} icon={Layers3} tone="blue" href="/crm/engagements" />
      <MetricCard label="Clients onboarded" value={loading || loadError ? '—' : clients.length} detail={loadError ? 'Records unavailable' : `${clients.filter((row) => row.status === 'Active').length} active entities`} icon={Users2} tone="cyan" href="/crm/clients" />
      <MetricCard label="Deadlines at risk" value={loading || loadError ? '—' : overdue.length + dueSoon.length} detail={loadError ? 'Records unavailable' : `${overdue.length} overdue · ${dueSoon.length} due this week`} icon={CalendarClock} tone={overdue.length ? 'amber' : 'blue'} href="/crm/engagements" />
      <MetricCard label="Awaiting review" value={loading || loadError ? '—' : engagements.filter((row) => row.status === 'Review').length} detail={loadError ? 'Records unavailable' : 'Engagements in the review stage'} icon={FileCheck2} tone="cyan" href="/crm/engagements" />
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
      <Card className="nad-glass-card overflow-hidden rounded-2xl border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,49,85,0.04)]">
        <CardContent className="p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div><div className="flex items-center gap-2"><div className="rounded-lg bg-rose-50 p-2 text-rose-700"><CircleAlert className="h-4 w-4" /></div><h2 className="font-semibold text-foreground">Needs attention</h2></div><p className="ml-11 mt-1 text-xs text-slate-500">Rule-based checks from current CRM records</p></div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold tracking-wide text-slate-600">{loading ? 'CHECKING' : loadError ? 'UNAVAILABLE' : `${signals.length} OPEN`}</span>
          </div>
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'Overdue', value: overdue.length, tone: 'text-rose-700 bg-rose-50 border-rose-100' },
              { label: 'Due this week', value: dueSoon.length, tone: 'text-amber-800 bg-amber-50 border-amber-100' },
              { label: 'KYC gaps', value: kycGaps.length, tone: 'text-slate-700 bg-slate-50 border-slate-200' },
              { label: 'Unassigned', value: staffingGaps.length, tone: 'text-slate-700 bg-slate-50 border-slate-200' },
            ].map((item) => <div key={item.label} className={`rounded-xl border px-3 py-2 ${item.tone}`}><p className="text-[11px] font-medium">{item.label}</p><p className="mt-0.5 text-lg font-semibold tabular-nums">{loading || loadError ? '—' : item.value}</p></div>)}
          </div>
          {loading ? <div className="h-[180px] animate-pulse rounded-xl bg-slate-50" /> : loadError ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-semibold text-amber-900">Audit records couldn’t be loaded</p><p className="mt-1 text-xs text-amber-800">Check your connection, then retry.</p><Button variant="outline" size="sm" className="mt-3 min-h-11 bg-white" onClick={() => void load()}>Retry</Button></div> : signals.length ? <div className="space-y-2.5">
            {signals.map((signal) => <div key={signal.title} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-white p-3"><div className="flex min-w-0 items-start gap-2.5"><SignalIcon level={signal.level} /><div className="min-w-0"><p className="text-sm font-semibold leading-snug text-slate-700">{signal.title}</p><p className="mt-1 text-xs leading-relaxed text-slate-500">{signal.detail}</p></div></div><Link href={signal.href} className="inline-flex min-h-11 shrink-0 items-center text-xs font-semibold text-[var(--brand-accent)]">{signal.label}<ArrowUpRight className="ml-1 h-3.5 w-3.5" /></Link></div>)}
          </div> : !clients.length && !engagements.length ? <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-7 text-center"><p className="text-sm font-medium text-slate-700">Add your first client or engagement</p><p className="mt-1 text-xs text-slate-500">Priority checks will appear here as your audit records are added.</p></div> : <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4"><div className="flex items-start gap-2.5"><div className="rounded-lg bg-white p-2 text-emerald-700"><ShieldCheck className="h-4 w-4" /></div><div><p className="text-sm font-semibold text-emerald-900">No urgent items found</p><p className="mt-1 text-xs leading-relaxed text-emerald-800">The checks shown here use current deadlines, KYC status, and team assignments. Review the source records when making decisions.</p></div></div></div>}
          <Link href="/crm/task-manager" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--brand-accent)]">Open action items <ArrowRight className="ml-1.5 h-4 w-4" /></Link>
        </CardContent>
      </Card>

      <Card className="nad-glass-card rounded-2xl border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,49,85,0.04)]">
        <CardContent className="p-5 md:p-6">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-foreground">Upcoming milestones</h2><p className="mt-1 text-xs text-slate-500">Next completion dates</p></div><CalendarClock className="h-5 w-5 text-[var(--brand-accent)]" /></div>
          {upcoming.length ? <div className="divide-y divide-slate-100">{upcoming.map((item) => { const isLate = item.completionTarget < today; return <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div className="flex min-w-0 items-center gap-3"><div className={`rounded-lg p-2 ${isLate ? 'bg-rose-50 text-rose-600' : 'bg-accent text-[var(--brand-accent)]'}`}><Clock3 className="h-4 w-4" /></div><div className="min-w-0"><p className="truncate text-sm font-medium text-slate-700">{item.clientName || 'Client not assigned'}</p><p className="mt-0.5 truncate text-xs text-slate-500">{item.code} · {item.type}</p></div></div><div className="flex items-center gap-3"><span className={`text-xs font-medium ${isLate ? 'text-rose-600' : 'text-slate-600'}`}>{isLate ? `Overdue · ${item.completionTarget}` : item.completionTarget}</span><Link href={item.id ? `/crm/engagements/${encodeURIComponent(item.id)}` : '/crm/engagements'} aria-label={`Open ${item.code || item.clientName || 'engagement'}`} className="rounded-lg p-2 text-slate-500 hover:bg-slate-50 hover:text-[var(--brand-accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]"><ChevronRight className="h-4 w-4" /></Link></div></div>; })}</div> : <div className="rounded-xl bg-slate-50 px-4 py-8 text-center"><p className="text-sm font-medium text-slate-600">No milestones scheduled yet</p><p className="mt-1 text-xs text-slate-500">Completion dates will appear here as you create engagements.</p></div>}
          <Link href="/crm/engagements" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--brand-accent)]">Open engagement register <ArrowRight className="ml-1.5 h-4 w-4" /></Link>
        </CardContent>
      </Card>
    </div>

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
      <Card className="nad-glass-card rounded-2xl border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,49,85,0.04)]">
        <CardContent className="p-5 md:p-6">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div><div className="flex items-center gap-2"><div className="rounded-lg bg-sky-50 p-2 text-[var(--brand-accent)]"><Activity className="h-4 w-4" /></div><h2 className="font-semibold text-foreground">Engagement portfolio</h2></div><p className="ml-11 mt-1 text-xs text-slate-500">Engagements by current stage</p></div>
            <Link href="/crm/engagements" className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--brand-accent)]">All engagements <ChevronRight className="ml-1 h-4 w-4" /></Link>
          </div>
          {loading ? <div className="h-[250px] animate-pulse rounded-xl bg-slate-50" /> : loadError ? <div role="alert" className="flex h-[250px] flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-center"><p className="text-sm font-semibold text-amber-900">Portfolio unavailable</p><Button variant="outline" size="sm" className="mt-3 min-h-11 bg-white" onClick={() => void load()}>Retry</Button></div> : engagements.length ? <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} layout="vertical" margin={{ top: 4, right: 14, bottom: 4, left: 10 }} barCategoryGap={13}>
              <CartesianGrid stroke="#e9eff5" horizontal={false} />
              <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }} />
              <YAxis type="category" dataKey="status" width={102} axisLine={false} tickLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }} />
              <Tooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={{ borderRadius: 12, backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', boxShadow: '0 8px 24px rgba(15,49,85,.08)' }} />
              <Bar dataKey="count" name="Engagements" radius={[0, 7, 7, 0]} maxBarSize={22}>{chartData.map((row) => <Cell key={row.status} fill={stageColors[row.status]} />)}</Bar>
            </BarChart></ResponsiveContainer>
          </div> : <div className="flex h-[250px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center"><div className="mb-3 rounded-xl bg-white p-3 text-[var(--brand-accent)] shadow-sm"><Layers3 className="h-5 w-5" /></div><p className="font-medium text-slate-700">Your portfolio starts here</p><p className="mt-1 max-w-sm text-sm text-slate-500">Create an engagement to see workload and progress by stage.</p><Button asChild size="sm" className="mt-4 rounded-lg bg-primary hover:bg-primary/90"><Link href="/crm/engagements">Create engagement</Link></Button></div>}
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-4">{stages.map((stage) => <div key={stage} className="flex items-center gap-1.5 text-[11px] text-slate-500"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: stageColors[stage] }} />{stage}</div>)}</div>
        </CardContent>
      </Card>

      <Card className="nad-glass-card rounded-2xl border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,49,85,0.04)]">
        <CardContent className="p-5 md:p-6">
          <div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-foreground">Recent activity</h2><p className="mt-1 text-xs text-slate-500">A live audit trail of CRM changes</p></div><Activity className="h-5 w-5 text-[var(--brand-accent)]" /></div>
          {loadError ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-8 text-center"><p className="text-sm font-semibold text-amber-900">Activity couldn’t be loaded</p><Button variant="outline" size="sm" className="mt-3 min-h-11 bg-white" onClick={() => void load()}>Retry</Button></div> : activity.length ? <div className="space-y-4">{activity.map((item, index) => <div key={item.id} className="flex gap-3"><div className="flex flex-col items-center"><span className="mt-1 grid h-7 w-7 place-items-center rounded-full bg-accent text-[var(--brand-accent)]"><Activity className="h-3.5 w-3.5" /></span>{index < activity.length - 1 && <span className="mt-1 h-full w-px bg-slate-100" />}</div><div className="min-w-0 flex-1 pb-2"><p className="text-sm font-medium text-slate-700">{item.action || 'Updated'} <span className="font-normal text-slate-500">{item.entityType || 'record'}</span></p><p className="mt-0.5 truncate text-xs text-slate-500">{item.details || String(item.entityId || '')}</p><p className="mt-1 text-[10px] text-slate-500">{activityDate(item.createdAt)}</p></div></div>)}</div> : <div className="rounded-xl bg-slate-50 px-4 py-8 text-center"><p className="text-sm font-medium text-slate-600">Your activity feed is ready</p><p className="mt-1 text-xs text-slate-500">Client and engagement changes will be recorded here.</p></div>}
          <Link href="/activity-logs" className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--brand-accent)]">View audit trail <ArrowRight className="ml-1.5 h-4 w-4" /></Link>
        </CardContent>
      </Card>
    </div>
  </main>;
}

function MetricCard({ label, value, detail, icon: Icon, tone, href }: { label: string; value: number | string; detail: string; icon: typeof Layers3; tone: 'blue' | 'cyan' | 'amber'; href: string }) {
  const style = tone === 'cyan' ? 'bg-[var(--brand-soft)] text-[var(--brand-accent)]' : tone === 'amber' ? 'bg-amber-50 text-amber-600' : 'bg-accent text-accent-foreground';
  return <Link href={href} className="group block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-accent)]"><Card className="nad-glass-card nad-glass-metric h-full rounded-2xl border-slate-200/80 bg-white shadow-[0_6px_22px_rgba(15,49,85,0.035)] transition hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-[0_12px_30px_rgba(15,49,85,0.08)]"><CardContent className="p-4 md:p-5"><div className="flex items-start justify-between"><div className={`rounded-xl p-2.5 ${style}`}><Icon className="h-4 w-4" /></div><ArrowUpRight className="h-4 w-4 text-slate-400 transition group-hover:text-[var(--brand-accent)]" /></div><p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1 text-[26px] font-bold tabular-nums tracking-tight text-foreground">{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></CardContent></Card></Link>;
}

function SignalIcon({ level }: { level: string }) {
  const style = level === 'high' ? 'bg-rose-50 text-rose-600' : level === 'medium' ? 'bg-amber-50 text-amber-600' : 'bg-accent text-[var(--brand-accent)]';
  return <div className={`rounded-lg p-2 ${style}`}>{level === 'high' ? <CircleAlert className="h-4 w-4" /> : level === 'medium' ? <FileCheck2 className="h-4 w-4" /> : <Check className="h-4 w-4" />}</div>;
}

export default function CRMOverviewPage() { return <CRMAccess adminOnly><DashboardContent /></CRMAccess>; }
