'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { watchList } from '@/lib/engagement-workspace';
import { useRouter } from 'next/navigation';
import { Plus, Search, RefreshCw, ArrowLeft, ArrowRight, X, Pencil, Trash2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CRMHeader, CRMInput, CRMSelect, CRMStat, useEngagementAccess } from '@/app/crm/crm-ui';
import { watchCRM, crmList, engagementError, saveEngagement, CRMClient, CRMEngagement } from '@/lib/auditx-crm';
import { engagementStageStyle } from '@/lib/engagement-status';

const workflowStatuses = ['Planning', 'In Progress', 'Review', 'Final Sign-off', 'Closed', 'On Hold'] as const;
const isFinalStatus = (status: string) => status === 'Final Sign-off' || status === 'Closed';

const fresh = (): CRMEngagement => ({ code: '', clientId: '', clientName: '', type: 'Statutory Audit', templateName: 'Statutory Audit', assuranceFramework: 'IFRS', financialYear: new Date().getFullYear() - 1, periodStart: '', periodEnd: '', materiality: 0, teamId: '', teamName: '', teamManager: '', teamMembers: [], planningTarget: '', executionTarget: '', completionTarget: '', status: 'Planning', documents: [], milestones: {} });

type EngagementPerson = { id: string; name?: string; avatarData?: string; teamId?: string; active?: boolean };
function TeamAvatars({ people }: { people: EngagementPerson[] }) {
  if (!people.length) return <span className="text-xs text-muted-foreground">Unassigned</span>;
  return <div className="flex min-w-[104px] items-center" aria-label={`${people.length} assigned ${people.length === 1 ? 'person' : 'people'}`}>
    <div className="flex items-center ps-1">
      {people.slice(0, 4).map((person, index) => <span key={person.id} title={person.name || 'Assigned auditor'} className="relative grid size-8 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-white bg-slate-100 text-[10px] font-semibold text-slate-700" style={{ marginInlineStart: index ? -9 : 0, zIndex: 5 - index }}>
        {person.avatarData ? <img src={person.avatarData} alt={person.name || 'Assigned auditor'} className="size-full object-cover" /> : (person.name || 'AU').split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase()}
      </span>)}
      {people.length > 4 && <span className="relative -ms-2 grid size-8 place-items-center rounded-full border-2 border-white bg-slate-100 text-[10px] font-semibold text-slate-600">+{people.length - 4}</span>}
    </div>
    <span className="ms-2 text-xs text-slate-500">{people.length}</span>
  </div>;
}

function EngagementsContent({ canManage, canSignOff, isAdmin, canView }: {
  canManage: boolean;
  canSignOff: boolean;
  isAdmin: boolean;
  canView: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Array<CRMEngagement & { id: string }>>([]);
  const [clients, setClients] = useState<Array<CRMClient & { id: string }>>([]);
  const [templates, setTemplates] = useState<Array<Record<string, any>>>([]);
  const [teams, setTeams] = useState<Array<Record<string, any>>>([]);
  const [people, setPeople] = useState<EngagementPerson[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All statuses');
  const [type, setType] = useState('All types');
  const [view, setView] = useState<'List' | 'Grid'>('List');
  const [showArchived, setShowArchived] = useState(false);
  const [editor, setEditor] = useState<CRMEngagement | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [documentTitle, setDocumentTitle] = useState('');
  const [documentCategory, setDocumentCategory] = useState('Planning reference');
  const load = useCallback(async () => {
    try {
      if (!canView) return;
      const [clientRows, templateRows, teamRows, peopleRows] = await Promise.all([
        canManage ? crmList<CRMClient>('CRM_Clients') : Promise.resolve([]),
        canManage ? crmList<Record<string, any>>('CRM_Templates') : Promise.resolve([]),
        crmList<Record<string, any>>('CRM_Teams'),
        crmList<EngagementPerson>('CRM_TaskPeople'),
      ]);
      setClients(clientRows);
      setTemplates(templateRows.filter((item) => item.active !== false));
      setTeams(teamRows.filter((item) => item.active !== false));
      setPeople(peopleRows.filter((person) => person.active !== false));
    } catch (error) { setLoadError('Could not load engagement setup data. Check access and refresh.'); }
  }, [canManage, canView]);
  const [loadError, setLoadError] = useState('');
  const [revision, refresh] = useState(0);
  useEffect(() => {
    setLoadError('');
    void load();
    return watchCRM<CRMEngagement>('CRM_Engagements', setRows, () => {
      setRows([]);
      setLoadError('Live updates stopped. Check access and refresh.');
    });
  }, [load, revision]);
  const [year, setYear] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [dueBefore, setDueBefore] = useState('');
  const [stats, setStats] = useState<Record<string, { approved?: number; total?: number; queries?: number }>>({});
  const ids = JSON.stringify(rows.map(row => row.id).sort());
  useEffect(() => {
    setStats({});
    const stops = (JSON.parse(ids) as string[]).flatMap(id =>
      (['procedures','queries'] as const).map(section => watchList(id,section,list => {
        const states = Object.values(list.states);
        const numbers = section === 'queries' ? { queries: states.filter(s=>s==='Open').length }
          : { approved: states.filter(s=>s==='Approved').length, total: states.length };
        setStats(previous=>({...previous,[id]:{...previous[id],...numbers}}));
      },()=>setLoadError('Could not read engagement progress. Check access and refresh.'))));
    return () => stops.forEach(stop => stop());
  },[ids,revision]);
  const shown = useMemo(() => rows.filter(item =>
    [item.code,item.clientName,item.teamManager].join(' ').toLowerCase().includes(search.toLowerCase())
    && (showArchived ? Boolean(item.archived) : !item.archived)
    && (status === 'All statuses' || item.status === status)
    && (type === 'All types' || item.type === type)
    && (!year || String(item.financialYear) === year)
    && (!teamFilter || item.teamName === teamFilter)
    && (!dueBefore || (item.completionTarget && item.completionTarget <= dueBefore))
  ), [rows,search,status,type,year,teamFilter,dueBefore,showArchived]);
  const progressLabel = (id: string) => stats[id]?.total ? stats[id].approved + ' / ' + stats[id].total : '—';
  const teamPeople = (item: CRMEngagement) => {
    const explicit = item.teamMembers || [];
    const linked = explicit.map(value => people.find(person => person.id === value || person.name === value)).filter((person): person is EngagementPerson => Boolean(person));
    const team = teams.find(row => row.id === item.teamId);
    const teamMemberIds = Array.isArray(team?.members) ? team.members.map(String) : [];
    const members = linked.length ? linked : teamMemberIds.map(id => people.find(person => person.id === id)).filter((person): person is EngagementPerson => Boolean(person));
    const fallback = members.length ? members : people.filter(person => item.teamId && person.teamId === item.teamId);
    const manager = item.teamManager && people.find(person => person.name === item.teamManager);
    return manager && !fallback.some(person => person.id === manager.id) ? [manager, ...fallback] : fallback;
  };
  const set = (key: keyof CRMEngagement, value: unknown) => setEditor((current) => current ? { ...current, [key]: value } as CRMEngagement : current);
  const selectClient = (id: string) => { const client = clients.find((item) => item.id === id); setEditor((current) => current ? { ...current, clientId: id, clientName: client?.legalName || '' } : current); };
  const selectTemplate = (id: string) => { const template = templates.find((item) => item.id === id); if (!template) return; setEditor((current) => current ? { ...current, templateId: template.id, procedurePlan: Object.fromEntries(String(template.procedureChecklist || '').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map((title,index)=>['template-'+index,title])), templateName: template.name, type: template.category || template.type || template.name, assuranceFramework: template.framework || '', financialImportEnabled: Boolean(template.financialImportEnabled), regulatoryAuthority: template.regulatoryAuthority || '', reportType: template.reportType || '', jurisdiction: template.jurisdiction || '', templateVersion: template.version || '', scopeDescription: template.scopeDescription || '', practiceGuidanceNotes: template.practiceGuidanceNotes || '' } : current); };
  const selectTeam = (id: string) => { const team = teams.find((item) => item.id === id); const memberIds = new Set<string>(Array.isArray(team?.members) ? team.members.map(String) : []); people.filter(person => person.teamId === id).forEach(person => memberIds.add(person.id)); const validMembers = [...memberIds].filter(memberId => { const member = people.find(person => person.id === memberId); return Boolean(member && member.active !== false && member.teamId === id); }); setEditor((current) => current ? { ...current, teamId: id, teamName: team?.name || '', teamManager: team?.teamManagerName || team?.teamManager || '', teamMembers: validMembers } : current); };
  const addDocument = () => { if (!documentTitle.trim() || !editor) return; setEditor({ ...editor, documents: [...editor.documents, { title: documentTitle.trim(), category: documentCategory, fileName: '', fileUrl: '', addedAt: new Date().toISOString() }] }); setDocumentTitle(''); };
  const save = async () => { if (!editor || !canManage) return; const error = engagementError(editor); if (error) { alert(error); return; } setBusy(true); try { const id = await saveEngagement(editor); setEditor(null); setStep(0); router.push(`/crm/engagements/${encodeURIComponent(id)}`); } catch (error) { console.error(error); alert('Could not save the engagement. Check your access and connection.'); } finally { setBusy(false); } };
  const updateStatus = async (item: CRMEngagement & { id: string }, value: string) => { try { await saveEngagement({ id: item.id, status: value as CRMEngagement['status'] }); } catch (error) { console.error(error); alert('Could not update the engagement.'); } };
  const start = () => { setEditor(fresh()); setStep(0); };
  const edit = (item: CRMEngagement & { id: string }) => { setEditor({...item, teamMembers:[...(item.teamMembers||[])], documents:[...(item.documents||[])]}); setStep(0); };
  const archive = async (item: CRMEngagement & { id: string }) => {
    if (item.status === 'Closed') { alert('Closed and signed engagements must remain in the audit archive.'); return; }
    const deleting = !item.archived;
    if (!window.confirm(deleting ? 'Delete this engagement from the active portfolio? You can restore it from Archived.' : 'Restore this engagement to the active portfolio?')) return;
    try { await saveEngagement({...item, archived: deleting}); } catch (error) { console.error(error); alert('Could not update this engagement. Check your access and connection.'); }
  };
  const statusControl = (item: CRMEngagement & { id: string }) => {
    const color = engagementStageStyle(item.status);
    if (item.status === 'Closed' || !canManage || (!canSignOff && isFinalStatus(item.status))) return <span className="inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold" style={color}>{item.status}</span>;
    return <select aria-label="Engagement status" className="rounded-full border px-2.5 py-1 text-xs font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-1"
      style={color} value={item.status} onChange={(event) => void updateStatus(item, event.target.value)}>
      {workflowStatuses.filter((status) => status !== 'Closed' && (canSignOff || !isFinalStatus(status))).map((status) => <option key={status}>{status}</option>)}
    </select>;
  };
  const stepNames = ['Client', 'Engagement', 'Team & timeline', 'Documents', 'Review'];

  return <main className="eng-portfolio min-h-[calc(100vh-4rem)] space-y-5 bg-[#f5f8fc] p-4 md:p-7">
    {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
    <section className="eng-panel space-y-4"><CRMHeader title={showArchived?'Archived engagements':'Engagements'} description="Manage audit engagements, assigned teams, key milestones, and planning references." action={<div className="flex gap-2">{canManage&&<Button onClick={start}><Plus className="mr-2 h-4 w-4" />Create engagement</Button>}<Button variant="outline" onClick={()=>setShowArchived(v=>!v)}>{showArchived?'Back to active':'Show archived'}</Button></div>} />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><CRMStat label="Total engagements" value={rows.length} /><CRMStat label="In execution" value={rows.filter(item=>item.status==='In Progress').length}/><CRMStat label="Overdue" value={rows.filter(item=>item.status!=='Closed' && item.completionTarget && item.completionTarget < new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qatar'}).format(new Date())).length}/><CRMStat label="Open queries" value={rows.every(row=>stats[row.id]?.queries!==undefined)?rows.reduce((n,row)=>n+(stats[row.id]?.queries || 0),0):'—'}/></div></section>
    <div className="flex flex-wrap items-center gap-2"><div className="relative min-w-56 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><input className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm" placeholder="Search engagement or client" value={search} onChange={(event) => setSearch(event.target.value)} /></div><select className="h-10 rounded-md border bg-background px-3 text-sm" value={type} onChange={(event) => setType(event.target.value)}>{['All types', ...new Set(rows.map(row=>row.type).filter(Boolean))].map((item) => <option key={item}>{item}</option>)}</select><select className="h-10 rounded-md border bg-background px-3 text-sm" value={status} onChange={(event) => setStatus(event.target.value)}>{['All statuses', 'Planning', 'In Progress', 'Review', 'Final Sign-off', 'Closed', 'On Hold'].map((item) => <option key={item}>{item}</option>)}</select><select className="h-10 rounded-md border px-2 text-sm" aria-label="Financial year" value={year} onChange={e=>setYear(e.target.value)}><option value="">Financial year</option>{[...new Set(rows.map(r=>r.financialYear))].sort((a,b)=>b-a).map(y=><option key={y}>{y}</option>)}</select><select className="h-10 rounded-md border px-2 text-sm" aria-label="Assigned team" value={teamFilter} onChange={e=>setTeamFilter(e.target.value)}><option value="">Assigned team</option>{[...new Set(rows.map(r=>r.teamName).filter(Boolean))].sort().map(t=><option key={t}>{t}</option>)}</select><label className="flex items-center gap-2 text-xs">Due by<input type="date" className="h-10 rounded-md border px-2" value={dueBefore} onChange={e=>setDueBefore(e.target.value)}/></label><Button variant="outline" onClick={() => refresh(n => n + 1)}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button><div className="flex rounded-md border p-1"><Button size="sm" variant={view === 'List' ? 'secondary' : 'ghost'} onClick={() => setView('List')}>List</Button><Button size="sm" variant={view === 'Grid' ? 'secondary' : 'ghost'} onClick={() => setView('Grid')}>Grid</Button></div></div>
    {view === 'List' ? <div className="overflow-x-auto rounded-xl border bg-white shadow-sm"><table className="w-full min-w-[1140px] text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-600"><tr>{['Engagement', 'Client', 'Type / year', 'Assigned team', 'Audit progress', 'Due date', 'Stage / status', 'Open queries', 'Actions'].map((item) => <th key={item} className="px-3 py-3 font-medium">{item}</th>)}</tr></thead><tbody>{shown.map((item) => {const href=`/crm/engagements/${encodeURIComponent(item.id)}`;const progress=stats[item.id]?.total||0;const approved=stats[item.id]?.approved||0;return <tr key={item.id} className="border-t border-slate-100 hover:bg-blue-50/40"><td className="px-3 py-3 align-middle"><Link className="font-mono text-xs font-semibold text-blue-700 hover:underline" href={href}>{item.code || 'Open engagement'}</Link><div className="mt-1 text-xs text-slate-500">Created {item.createdAt && typeof (item.createdAt as {toDate?:()=>Date}).toDate==='function' ? new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric'}).format((item.createdAt as {toDate:()=>Date}).toDate()) : 'in sample data'}</div></td><td className="px-3 py-3 align-middle"><Link className="font-semibold text-slate-900 hover:text-blue-700 hover:underline" href={href}>{item.clientName || 'Open client'}</Link><div className="mt-1 text-xs text-slate-500">{item.teamName || 'Audit client'}</div></td><td className="px-3 py-3 align-middle">{item.type}<div className="text-xs text-slate-500">FY {item.financialYear}</div></td><td className="px-3 py-3 align-middle"><div className="text-xs text-slate-600">{item.teamName || item.teamManager || 'Unassigned'}</div><div className="mt-1.5"><TeamAvatars people={teamPeople(item)} /></div></td><td className="px-3 py-3 align-middle"><div className="flex items-center justify-between gap-3"><strong className="text-xs">{progress ? `${approved}/${progress}` : '—'}</strong><span className="text-xs text-slate-500">{progress ? `${Math.round(approved/progress*100)}%` : '—'}</span></div><div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-600" style={{width:`${progress?Math.round(approved/progress*100):0}%`}}/></div></td><td className="whitespace-nowrap px-3 py-3 align-middle">{item.completionTarget || '—'}</td><td className="px-3 py-3 align-middle">{statusControl(item)}</td><td className="px-3 py-3 align-middle text-xs">{stats[item.id]?.queries ?? '—'} open</td><td className="px-3 py-3 align-middle"><div className="flex gap-1">{canManage&&!item.archived&&<Button size="icon" variant="ghost" aria-label="Edit engagement" onClick={()=>edit(item)}><Pencil className="size-4"/></Button>}{canManage&&<Button size="icon" variant="ghost" aria-label={item.archived?'Restore engagement':'Delete engagement'} title={item.archived?'Restore':'Delete'} onClick={()=>void archive(item)}>{item.archived?<RotateCcw className="size-4"/>:<Trash2 className="size-4"/>}</Button>}</div></td></tr>})}{!shown.length && <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">{canManage ? 'No engagements found. Create one to start planning.' : 'No engagements found.'}</td></tr>}</tbody></table></div> : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{shown.map((item) => {const href=`/crm/engagements/${encodeURIComponent(item.id)}`;return <article key={item.id} className="space-y-3 rounded-xl border bg-white p-4 shadow-sm"><div className="flex justify-between gap-2"><h2 className="font-semibold"><Link className="text-slate-900 hover:text-blue-700 hover:underline" href={href}>{item.clientName}</Link></h2><span className="inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold" style={engagementStageStyle(item.status)}>{item.status}</span></div><p className="text-sm"><Link className="font-mono text-blue-700 hover:underline" href={href}>{item.code}</Link> · FY {item.financialYear}</p><p className="text-sm text-muted-foreground">{item.type} · {item.completionTarget || 'No completion target'}</p><TeamAvatars people={teamPeople(item)} />{statusControl(item)}{canManage&&<div className="flex gap-2"><Button size="sm" variant="outline" onClick={()=>edit(item)}><Pencil className="me-1 size-3.5"/>Edit</Button><Button size="sm" variant="ghost" onClick={()=>void archive(item)}>{item.archived?'Restore':'Delete'}</Button></div>}</article>})}</div>}
    {editor && canManage && <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4"><div className="my-6 w-full max-w-3xl rounded-xl bg-background p-5 shadow-xl"><header className="mb-5 flex items-start justify-between"><div><h2 className="text-xl font-semibold">{editor.id ? 'Edit engagement' : 'Create engagement'}</h2><p className="text-sm text-muted-foreground">Step {step + 1} of 5 · {stepNames[step]}</p><div className="mt-3 flex gap-1">{stepNames.map((name, index) => <button key={name} onClick={() => index <= step && setStep(index)} className={`h-1.5 flex-1 rounded ${index <= step ? 'bg-primary' : 'bg-muted'}`} aria-label={`Step ${index + 1}: ${name}`} />)}</div></div><Button size="icon" variant="ghost" aria-label="Close" onClick={() => setEditor(null)}><X className="h-4 w-4" /></Button></header>
      {step === 0 && <div className="space-y-4"><CRMSelect label="Client" required value={editor.clientId} options={[{ value: '', label: 'Choose a client' }, ...clients.map((client) => ({ value: client.id, label: `${client.legalName} (${client.code})` }))]} onChange={selectClient} />{!clients.length && <p className="text-sm text-amber-700">A client record is required. {isAdmin && <a className="underline" href="/crm/clients">Open Clients</a>}</p>}{editor.clientId && <div className="rounded-md border p-3 text-sm"><p className="font-medium">KYC check</p>{(clients.find((client) => client.id === editor.clientId)?.kycDocuments || []).filter((doc) => doc.mandatory).map((doc) => <p key={doc.documentId} className="text-muted-foreground">{doc.name}: {doc.status}</p>)}</div>}</div>}
      {step === 1 && <div className="grid gap-4 sm:grid-cols-2">{templates.length > 0 && <div className="sm:col-span-2"><CRMSelect label="Engagement template" required value={templates.find((item) => item.name === editor.templateName)?.id || ''} options={[{ value: '', label: 'Choose configured template' }, ...templates.map((item) => ({ value: item.id, label: `${item.name} · ${item.framework || item.category || ''}` }))]} onChange={selectTemplate} /></div>}<CRMSelect label="Engagement type" value={editor.type} options={[...new Set(['Statutory Audit', 'Review', 'Compilation', 'Agreed-Upon Procedures', 'Tax Audit', ...templates.map((item) => item.category || item.type).filter(Boolean)])]} onChange={(v) => { set('type', v); if (!templates.length) set('templateName', v); }} /><CRMSelect label="Assurance framework" value={editor.assuranceFramework} options={[...new Set(['IFRS', 'IFRS for SMEs', 'Qatar Financial Reporting Standards', 'Other', ...templates.map((item) => item.framework).filter(Boolean)])]} onChange={(v) => set('assuranceFramework', v)} />{editor.financialImportEnabled && <div className="sm:col-span-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">Financial Import & Validate is enabled for this template.</div>}<CRMInput label="Financial year" type="number" value={editor.financialYear} onChange={(v) => set('financialYear', Number(v))} /><CRMInput label="Materiality (QAR)" type="number" value={editor.materiality} onChange={(v) => set('materiality', Number(v))} /><CRMInput label="Period start" type="date" required value={editor.periodStart} onChange={(v) => set('periodStart', v)} /><CRMInput label="Period end" type="date" required value={editor.periodEnd} onChange={(v) => set('periodEnd', v)} />{editor.regulatoryAuthority && <p className="sm:col-span-2 text-sm text-muted-foreground">Regulatory authority: {editor.regulatoryAuthority} · {editor.jurisdiction}</p>}</div>}
      {step === 2 && <div className="grid gap-4 sm:grid-cols-2">{teams.length > 0 ? <div className="sm:col-span-2"><CRMSelect label="Practice team" required value={editor.teamId} options={[{ value: '', label: 'Select configured team' }, ...teams.map((item) => ({ value: item.id, label: `${item.name}${item.code ? ` (${item.code})` : ''}` }))]} onChange={selectTeam} /></div> : <CRMInput label="Practice team" value={editor.teamName} onChange={(v) => set('teamName', v)} />}<CRMInput label="Team manager" value={editor.teamManager} onChange={(v) => set('teamManager', v)} /><CRMInput label="Team members (comma separated)" value={editor.teamMembers.join(', ')} onChange={(v) => set('teamMembers', v.split(',').map((name) => name.trim()).filter(Boolean))} /><CRMInput label="Planning target" type="date" value={editor.planningTarget} onChange={(v) => set('planningTarget', v)} /><CRMInput label="Execution target" type="date" value={editor.executionTarget} onChange={(v) => set('executionTarget', v)} /><CRMInput label="Completion target" type="date" required value={editor.completionTarget} onChange={(v) => set('completionTarget', v)} /></div>}
      {step === 3 && <div className="space-y-4"><p className="text-sm text-muted-foreground">Add planning library references. Secure file storage will be enabled after Storage rules are set up; this form records document titles/categories only.</p><div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"><CRMInput label="Document title" value={documentTitle} onChange={setDocumentTitle} /><CRMInput label="Category" value={documentCategory} onChange={setDocumentCategory} /><Button className="self-end" variant="outline" onClick={addDocument}>Add reference</Button></div>{editor.documents.map((document, index) => <div key={`${document.title}-${index}`} className="flex justify-between rounded border p-3 text-sm"><span>{document.title}</span><span className="text-muted-foreground">{document.category}</span></div>)}</div>}
      {step === 4 && <div className="space-y-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-blue-950 to-slate-900 p-5 text-white"><div><p className="text-xs font-semibold uppercase tracking-widest text-blue-200">Engagement reference</p><p className="font-mono text-2xl font-bold">Issued on creation</p></div><span className="rounded-full border border-blue-400/40 bg-blue-500/20 px-3 py-1 text-blue-100">Status: Planning Ready</span></div><div className="grid gap-3 md:grid-cols-2">{[['Client', <><p><b>Client Legal Entity:</b> {editor.clientName}</p><p><b>CR Number:</b> {clients.find((client) => client.id === editor.clientId)?.crNumber || '—'}</p><p><b>KYC Documents Attached:</b> {(clients.find((client) => client.id === editor.clientId)?.kycDocuments || []).filter((item) => item.status === 'Valid').length}</p></>], ['Engagement', <><p><b>Template:</b> {editor.templateName}</p><p><b>Assurance Framework:</b> {editor.assuranceFramework}</p><p><b>Financial Period:</b> FY {editor.financialYear} · {editor.periodStart} to {editor.periodEnd}</p><p><b>Planning Materiality:</b> QAR {editor.materiality.toLocaleString()}</p></>], ['Teams & Timeline', <><p><b>Assigned Team:</b> {editor.teamName || 'Unassigned'}</p><p><b>Team Manager:</b> {editor.teamManager || 'Unassigned'}</p><p><b>Assigned Members:</b> {editor.teamMembers.length}</p><p><b>Execution Target:</b> {editor.executionTarget || '—'}</p></>], ['Documents', <><p><b>Planning Target:</b> {editor.planningTarget || '—'}</p><p><b>Completion Target:</b> {editor.completionTarget || '—'}</p><p><b>Attached Planning Files:</b> {editor.documents.filter((item) => item.fileUrl).length}</p><p><b>Planning References:</b> {editor.documents.length}</p></>]].map(([title, body]) => <div key={String(title)} className="space-y-2 rounded-xl border bg-slate-50 p-4"><h3 className="font-semibold">{title}</h3><div className="space-y-1 text-slate-600">{body}</div></div>)}</div></div>}
      <footer className="mt-6 flex justify-between"><Button variant="outline" disabled={step === 0} onClick={() => setStep((value) => value - 1)}><ArrowLeft className="mr-2 h-4 w-4" />Back</Button>{step < 4 ? <Button disabled={step === 0 && (!editor.clientId || !clients.length)} onClick={() => setStep((value) => value + 1)}>Continue<ArrowRight className="ml-2 h-4 w-4" /></Button> : <Button disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : editor.id ? 'Save changes' : 'Create & deploy'}</Button>}</footer>
    </div></div>}
  </main>;
}
export default function EngagementsPage() {
  const { canView, canManage, canSignOff, isAdmin, loading } = useEngagementAccess();
  if (loading) return <p role="status" className="p-5 text-sm">Loading engagement access…</p>;
  if (!canView) return <p className="p-5 text-sm">Audit engagement access required.</p>;
  return <EngagementsContent canManage={canManage} canSignOff={canSignOff} isAdmin={isAdmin} canView={canView} />;
}
