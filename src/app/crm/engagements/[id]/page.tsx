'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Blocks, BookOpenCheck, CheckCheck, ClipboardList, File, FileText, Flag, FolderOpen, Globe, LockKeyhole, MessageSquare, ShieldCheck, Users, Search, ChevronRight, CheckCircle2 } from 'lucide-react';
import { useEngagementAccess } from '../../crm-ui';
import { crmList } from '@/lib/auditx-crm';
import { assignTeam, blankItem, newItemId, blockers, downloadBlob, downloadEvidence, initialList, nextState, permissions, recordAccess, saveMilestone, submitManagerReview, sections, signOff, statePermission, updateWork, watchEvents, watchFile, watchList, type AuditEvent, type FileRecord, type Section, type WorkItem, type WorkList } from '@/lib/engagement-workspace';
import { Button } from '@/components/ui/button';
import { engagementStageStyle } from '@/lib/engagement-status';
import { Input } from '@/components/ui/input';

const tabs = [
  ['overview','Overview',Blocks], ['procedures','Procedures',BookOpenCheck], ['documents','Documents',FolderOpen],
  ['queries','Queries',MessageSquare], ['findings','Findings',Flag], ['tasks','Tasks',ClipboardList],
  ['reports','Reports & Deliverables',FileText], ['activity','File Access & Activity Log',ShieldCheck],
  ['team','Team',Users], ['preview','Client Portal Preview',Globe], ['completion','Completion & Sign-Off',CheckCheck],
] as const;
type Tab = typeof tabs[number][0];
type Team = Parameters<typeof assignTeam>[1];
type Draft = { section: Section; key: string; expected: string | null; item: WorkItem; original?: WorkItem; upload?: File };
const defaults = () => Object.fromEntries(sections.map(s=>[s,initialList(s)])) as Record<Section,WorkList>;
const isSection = (tab: Tab): tab is Section => sections.some(section=>section===tab);
export default function EngagementPage() {
  const { id } = useParams<{id:string}>();
  const access = useEngagementAccess();
  if (access.loading) return <p className="p-6">Loading engagement access…</p>;
  if (!access.canView) return <p role="alert" className="p-6">Engagement viewing permission required.</p>;
  return <Workspace key={id} id={id} access={access}/>;
}
function Workspace({ id, access }: { id: string; access: ReturnType<typeof useEngagementAccess> }) {
  const [file,setFile] = useState<FileRecord | null>();
  const [lists,setLists] = useState(defaults);
  const [events,setEvents] = useState<AuditEvent[]>([]);
  const [tab,setTab] = useState<Tab>('overview');
  const [procedureSearch,setProcedureSearch] = useState('');
  const [selectedProcedure,setSelectedProcedure] = useState('');
  const [draft,setDraft] = useState<Draft>();
  const [teams,setTeams] = useState<Team[]>([]);
  const [chosen,setChosen] = useState('');
  const [error,setError] = useState('');
  const [fault,setFault] = useState('');
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const [ready,setReady] = useState<string[]>([]);
  const logged = useRef(false);
  const locked = !!file?.signedAt || file?.status === 'Closed';
  const can = (permission: string) => access.isAdmin || access.permissions.some(p=>p===permission);
  const allocate = can('team_allocation');
  useEffect(()=>{
    const fail = (e: Error) => setFault(e.message);
    const stops = [watchFile(id,setFile,fail),watchEvents(id,setEvents,fail),
      ...sections.map(s=>watchList(id,s,data=>{
        setLists(old=>({...old,[s]:data}));
        setReady(old=>old.includes(s)?old:[...old,s]);
      },fail))];
    return ()=>stops.forEach(stop=>stop());
  },[id]);
  useEffect(()=>{
    if (file && !logged.current) {
      logged.current = true;
      void recordAccess(id,'Opened engagement file').catch(e=>setError(e.message));
    }
  },[file,id]);
  useEffect(()=>{
    if (!allocate || tab !== 'team') return;
    let active = true;
    void crmList('CRM_Teams').then(rows=>{
      if (active) setTeams(rows.filter(r=>r.active!==false).map(r=>({
        id:r.id,name:String(r.name || r.id),manager:String(r.teamManagerName || r.teamManager || ''),
        members:Array.isArray(r.members)?r.members.map(String):[],
      })));
    }).catch(e=>setError(e.message));
    return ()=>{active=false;};
  },[allocate,tab]);
  async function act(fn:()=>Promise<void>) {
    setError('');setBusy(true);
    try { await fn(); } catch(e) { setError(e instanceof Error?e.message:'The change could not be saved.'); }
    finally { setBusy(false); }
  }
  const back = <Link className="inline-flex items-center gap-2 text-sm font-medium text-primary" href="/crm/engagements"><ArrowLeft size={15}/> Engagements Portfolio</Link>;
  if (fault || !file) return <main className="p-6">{back}<p role="status" className="mt-4">{fault || (file === null ? 'Engagement unavailable.' : 'Opening engagement…')}</p></main>;
  const progress = Object.values(lists.procedures.states);
  const approved = progress.filter(s=>s==='Approved').length;
  const pending = blockers(lists);
  const complete = ready.length === sections.length;
  const name = tabs.find(t=>t[0]===tab)![1];
  const procedureRows=Object.entries(lists.procedures.items).filter(([,item])=>item.title.toLowerCase().includes(procedureSearch.toLowerCase()));
  const cycles=[...new Set(Object.values(lists.procedures.items).map(item=>item.notes.match(/^Cycle: (.+)/m)?.[1]||'Audit program'))];
  const openCycle=(cycle:string)=>{
    const first=Object.entries(lists.procedures.items).find(([,item])=>(item.notes.match(/^Cycle: (.+)/m)?.[1]||'Audit program')===cycle)?.[0];
    if(first) setSelectedProcedure(first);
    setTab('procedures');
  };
  const activeProcedure=procedureRows.find(([key])=>key===selectedProcedure)||procedureRows[0];
  const action = (key:string,section:Section,item:WorkItem) => {
    const state = lists[section].states[key];
    const next = nextState(section,state);
    return <div className="flex flex-wrap items-center gap-2">
      {item.parts && <Button size="sm" variant="outline" disabled={busy} onClick={()=>void act(()=>downloadEvidence(id,key,item))}>Download</Button>}
      {section==='reports' && <Button size="sm" variant="outline" onClick={()=>downloadBlob(new Blob([[file.code,file.clientName,item.title,state,'',item.notes].join('\n')],{type:'text/plain;charset=utf-8'}),item.title+'.txt')}>Export</Button>}
      {!locked && can(permissions[section]) && !['Issued','Approved','Reviewed','Completed'].includes(state) && <Button variant="outline" size="sm" onClick={()=>setDraft({section,key,item:{...item},original:item,expected:state})}>Edit</Button>}
      {!locked && next && can(statePermission(section,state)) && <Button size="sm" disabled={busy} onClick={()=>void act(()=>updateWork(id,section,key,item,state,true))}>{({'In Progress':'Start','In Review':'Submit for review',Completed:'Complete',Reviewed:'Review',Approved:'Approve',Resolved:'Resolve',Open:'Reopen',Issued:'Issue'} as Record<string,string>)[next]}</Button>}
    </div>;
  };
  return <main className="eng-file">
    <div className="flex flex-wrap items-center justify-between gap-2">{back}<span className="text-xs text-muted-foreground">{locked?'Closed file':'Active file'}</span></div>
    <header className="eng-panel eng-identity">
      <span className="eng-monogram">{file.clientName?.slice(0,2).toUpperCase() || 'AX'}</span>
      <div className="min-w-0 flex-1"><small>{file.code} · FY {file.financialYear}</small><h1>{file.clientName}</h1><p>{file.templateName} · {file.assuranceFramework}</p></div>
      <div className="flex flex-col items-start gap-1"><small>Engagement stage</small><span className="rounded-full border px-2.5 py-1 text-xs font-semibold" style={engagementStageStyle(file.status)}>{file.status}</span></div><div><small>Assigned team</small><strong>{file.teamName || 'Unassigned'}</strong><p>{file.teamManager}</p></div>
      <div><small>Audit progress</small><strong>{approved} / {progress.length} approved</strong><progress value={approved} max={progress.length || 1}/></div>
    </header>
    <nav aria-label="Engagement sections" className="eng-tabs">{tabs.map(([key,label,Icon])=><button key={key} aria-current={tab===key?'page':undefined} onClick={()=>{setTab(key);setDraft(undefined);setError('');setConfirm(false);}}><Icon size={15}/>{label}</button>)}</nav>
    <section className="eng-panel space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2"><h2>{name}</h2>
      {isSection(tab) && can(permissions[tab]) && !locked && <Button size="sm" onClick={()=>setDraft({section:tab,key:newItemId(id),item:blankItem(),expected:null})}>{({procedures:'Add procedure',documents:'Add document',queries:'Raise query',findings:'Add finding',tasks:'Assign task',reports:'Draft deliverable'})[tab]}</Button>}</header>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {tab==='procedures' && <div className="grid min-h-[650px] gap-4 xl:grid-cols-[260px_minmax(360px,1fr)_minmax(330px,.9fr)]">
        <aside className="space-y-3 rounded-xl border bg-slate-50 p-4"><div className="flex items-center justify-between"><strong className="text-xs uppercase tracking-wide text-slate-600">Audit program</strong><span className="text-xs text-slate-500">{cycles.length} cycles</span></div>{cycles.map(cycle=>{const rows=Object.entries(lists.procedures.items).filter(([,item])=>(item.notes.match(/^Cycle: (.+)/m)?.[1]||'Audit program')===cycle);const completeCount=rows.filter(([key])=>['Completed','Reviewed','Approved'].includes(lists.procedures.states[key])).length;return <section key={cycle} className="rounded-lg border bg-white p-3"><div className="mb-2 flex items-center justify-between"><strong className="text-sm">{cycle}</strong><span className="text-xs text-slate-500">{rows.length?Math.round(completeCount/rows.length*100):0}%</span></div><div className="space-y-1">{rows.map(([key,item])=><button key={key} onClick={()=>setSelectedProcedure(key)} className={'flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs '+(activeProcedure?.[0]===key?'bg-blue-50 text-blue-800 ring-1 ring-blue-200':'hover:bg-slate-50')}><span className="rounded bg-slate-100 px-1.5 py-1 font-mono">{key}</span><span className="min-w-0 flex-1 truncate">{item.title}</span></button>)}</div></section>})}</aside>
        <section className="overflow-hidden rounded-xl border bg-white"><header className="border-b p-4"><div className="flex items-center justify-between"><div><small className="font-mono text-blue-700">{file.code}</small><h3 className="font-semibold">{file.templateName || 'Audit procedures'}</h3></div><span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{approved} / {progress.length} approved</span></div><label className="mt-3 flex items-center gap-2 rounded-md border px-3"><Search size={15} className="text-slate-400"/><input className="h-9 w-full bg-transparent text-sm outline-none" placeholder="Search procedures" value={procedureSearch} onChange={e=>setProcedureSearch(e.target.value)}/></label></header><div className="divide-y">{procedureRows.map(([key,item])=><button key={key} onClick={()=>setSelectedProcedure(key)} className={'flex w-full items-start gap-3 p-4 text-left '+(activeProcedure?.[0]===key?'bg-blue-50/80':'hover:bg-slate-50')}><span className="mt-0.5 rounded bg-slate-100 px-2 py-1 font-mono text-xs">{key}</span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><strong className="text-sm">{item.title}</strong><small className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{lists.procedures.states[key]}</small></span><small className="mt-1 block text-slate-500">{item.owner || 'Unassigned'} · Due {item.due || 'not set'} · {item.parts||0} evidence files</small></span><ChevronRight size={16} className="mt-1 shrink-0 text-slate-400"/></button>)}{!procedureRows.length&&<p className="p-5 text-sm text-slate-500">No audit procedures match your search.</p>}</div></section>
        <aside className="rounded-xl border bg-white"><header className="border-b p-4"><small className="font-mono text-blue-700">{activeProcedure?.[0]||'WORKPAPER'}</small><h3 className="mt-1 font-semibold">{activeProcedure?.[1].title||'Select a procedure'}</h3><p className="mt-1 text-xs text-slate-500">{activeProcedure?.[1].owner||'Unassigned'} · {activeProcedure?.[1].due||'No target date'}</p></header>{activeProcedure&&<div className="space-y-4 p-4"><label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Audit conclusion</label><div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><span>{['Completed','Reviewed','Approved'].includes(lists.procedures.states[activeProcedure[0]])?'Satisfactory':'Pending review'}</span><CheckCircle2 size={17}/></div><div><div className="mb-2 flex items-center justify-between"><strong className="text-sm">Required audit evidence</strong><Button size="sm" variant="outline" disabled={!can(permissions.procedures)||locked} onClick={()=>setDraft({section:'procedures',key:activeProcedure[0],item:{...activeProcedure[1]},original:activeProcedure[1],expected:lists.procedures.states[activeProcedure[0]]})}>Update workpaper</Button></div><article className="rounded-lg border p-3"><strong className="text-sm">Working paper and reviewer notes</strong><p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-600">{activeProcedure[1].notes||'No evidence notes have been recorded.'}</p><small className="mt-2 block text-slate-500">{activeProcedure[1].parts||0} attachments · {lists.procedures.states[activeProcedure[0]]}</small></article></div>{action(activeProcedure[0],'procedures',activeProcedure[1])}<Button className="w-full" variant="outline" onClick={()=>setTab('activity')}><ShieldCheck size={15} className="mr-2"/>View engagement history</Button></div>}</aside>
      </div>}
      {tab==='tasks' && <Link className="text-sm text-primary underline" href={`/crm/task-manager?engagement=${id}`}>Open Task Manager for assignments and dependencies</Link>}
      {tab==='overview' && <><section className="rounded-xl border bg-gradient-to-r from-slate-50 to-blue-50/70 p-4"><div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Engagement milestones</p><h3 className="mt-1 font-semibold">Audit cycle plan</h3></div><span className="rounded-full border bg-white px-3 py-1 text-xs">{approved} procedures approved</span></div><div className="grid gap-3 md:grid-cols-3">{[['Planning',file.planningTarget],['Fieldwork',file.executionTarget],['Completion & sign-off',file.completionTarget]].map(([label,date],index)=><article key={label} className="flex items-start gap-3 rounded-lg border bg-white p-3"><span className={'mt-0.5 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold '+(index===0?'bg-emerald-100 text-emerald-800':'bg-blue-100 text-blue-800')}>{index===0?'✓':index+1}</span><span><strong className="block text-sm">{label}</strong><small className="text-slate-500">Target · {date||'Not scheduled'}</small><span className="mt-2 block h-1.5 w-36 rounded-full bg-slate-100"><span className={'block h-full rounded-full '+(index===0?'w-full bg-emerald-500':index===1?'w-1/3 bg-blue-500':'w-1/6 bg-slate-300')}/></span></span></article>)}</div><div className="mt-4 flex items-center justify-between"><h3 className="font-semibold">Project milestones</h3>{allocate&&!locked&&<Button size="sm" variant="outline" onClick={()=>{const title=prompt('Milestone name');if(!title?.trim())return;const dueDate=prompt('Due date (YYYY-MM-DD)');if(!dueDate)return;void act(()=>saveMilestone(id,newItemId(id),{title,dueDate,status:'Planned'}));}}>Add milestone</Button>}</div><div className="mt-2 grid gap-2 md:grid-cols-2">{Object.entries(file.milestones||{}).map(([key,m])=><article key={key} className="flex flex-wrap items-center gap-2 rounded-lg border bg-white p-3"><Flag size={15} className="text-blue-700"/><strong className="flex-1">{m.title}</strong><small>{m.status} · {m.dueDate}</small>{allocate&&!locked&&<><Button size="sm" variant="outline" onClick={()=>{const title=prompt('Milestone name',m.title);if(!title?.trim())return;const dueDate=prompt('Due date (YYYY-MM-DD)',m.dueDate);if(!dueDate)return;void act(()=>saveMilestone(id,key,{...m,title,dueDate}));}}>Edit</Button><Button size="sm" variant="outline" onClick={()=>{if(window.confirm(`Delete milestone “${m.title}”?`))void act(()=>saveMilestone(id,key,null));}}>Delete</Button></>}</article>)}</div></section><section className="space-y-3"><div><p className="text-xs font-semibold uppercase tracking-wide text-blue-800">Audit program</p><h3 className="font-semibold">Cycles and procedures</h3></div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{cycles.map(cycle=>{const rows=Object.entries(lists.procedures.items).filter(([,item])=>(item.notes.match(/^Cycle: (.+)/m)?.[1]||'Audit program')===cycle);const done=rows.filter(([key])=>['Completed','Reviewed','Approved'].includes(lists.procedures.states[key])).length;return <button key={cycle} onClick={()=>openCycle(cycle)} className="rounded-xl border bg-white p-4 text-left transition hover:border-blue-300 hover:bg-blue-50/40"><span className="flex items-center justify-between gap-3"><strong>{cycle}</strong><span className="rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-800">{rows.length} procedures</span></span><span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-blue-600" style={{width:`${rows.length?Math.round(done/rows.length*100):0}%`}}/></span><span className="mt-2 block text-xs text-slate-500">{done} complete · Open cycle procedures</span></button>})}</div></section><dl className="eng-metrics">{Object.entries({'Stage':file.status,'Reporting period':[file.periodStart,file.periodEnd].filter(Boolean).join(' – '),'Materiality (QAR)':file.materiality?.toLocaleString()}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl><p>{file.scopeDescription}</p><div className="flex flex-wrap gap-2">{sections.map(s=><Button key={s} variant="outline" onClick={()=>setTab(s)}>{tabs.find(t=>t[0]===s)?.[1]} · {Object.keys(lists[s].items).length}</Button>)}</div></>}
      {isSection(tab) && tab!=='procedures' && <div className="space-y-2">
        {tab==='documents' && file.documents?.map((d,i)=><article key={i} className="eng-row"><File size={17}/><div><strong>{d.title}</strong><p>{d.category} · Planning reference</p></div></article>)}
        {Object.entries(lists[tab].items).map(([key,item])=><article className="eng-row" key={key}><div className="min-w-0 flex-1"><small>{lists[tab].states[key]}{item.shared?' · Client visible':''}</small><h3>{item.title}</h3>{item.notes && <p className="whitespace-pre-wrap">{item.notes}</p>}<small>{[item.owner,item.due,item.filename].filter(Boolean).join(' · ')}</small>{(item.milestoneId||item.procedureId||item.taskId)&&<small className="mt-1 block text-blue-700">{[item.milestoneId&&`Milestone: ${file.milestones?.[item.milestoneId]?.title||'Linked'}`,item.procedureId&&`Procedure: ${lists.procedures.items[item.procedureId]?.title||'Linked'}`,item.taskId&&`Task: ${lists.tasks.items[item.taskId]?.title||'Linked'}`].filter(Boolean).join(' · ')}</small>}</div>{action(key,tab,item)}</article>)}
        {!Object.keys(lists[tab].items).length && !(tab==='documents' && file.documents?.length) && <p className="text-sm text-muted-foreground">No records in this section yet.</p>}
      </div>}
      {tab==='activity' && events.map(e=><article key={e.id} className="eng-row"><ShieldCheck size={16}/><div><strong>{e.action}</strong><p>{e.actor} · {e.at?.toDate().toLocaleString() || 'Saving…'}</p></div></article>)}
      {tab==='team' && <><h3>{file.teamName || 'Unassigned'}</h3><p>Manager · {file.teamManager || 'Unassigned'}</p><p>Members · {(file.teamMembers || []).join(', ') || 'No members assigned'}</p>{allocate && !locked && <div className="flex flex-wrap gap-2"><select aria-label="Practice team" value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">Choose a practice team</option>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><Button disabled={!chosen || busy} onClick={()=>void act(()=>assignTeam(id,teams.find(t=>t.id===chosen)!))}>Assign team</Button></div>}</>}
      {tab==='preview' && <><p className="text-sm text-muted-foreground">Client view for {file.clientName}</p>{(['documents','queries','reports'] as Section[]).map(s=><div key={s}><h3>{tabs.find(t=>t[0]===s)?.[1]}</h3>{Object.values(lists[s].items).filter(i=>i.shared).length===0 && <p className="text-sm text-muted-foreground">Nothing shared</p>}{Object.entries(lists[s].items).filter(([,i])=>i.shared).map(([k,i])=><article className="eng-row" key={k}><div><strong>{i.title}</strong><p>{i.notes}</p></div></article>)}</div>)}</>}
      {tab==='completion' && <><p>{locked ? 'File closed'+(file.signedAt?' · '+file.signedAt.toDate().toLocaleString():'') : !complete?'Checking file…':pending.length?'Before manager review':file.managerReview?.status==='Approved'?'Manager review approved · Ready for partner sign-off':'Complete the manager review before partner sign-off'}</p><article className="rounded-lg border bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><strong>Manager Review</strong><p className="text-sm text-slate-600">{file.managerReview?.status||'Not submitted'}{file.managerReview?.reviewerName?` · ${file.managerReview.reviewerName}`:''}</p>{file.managerReview?.notes&&<p className="mt-2 text-sm">{file.managerReview.notes}</p>}</div>{can('manager_review')&&!locked&&file.managerReview?.status!=='Approved'&&<div className="flex gap-2"><Button disabled={!complete||!!pending.length||busy} onClick={()=>void act(()=>submitManagerReview(id,'Approved',prompt('Manager review notes (optional)')||''))}>Approve manager review</Button><Button variant="outline" disabled={busy} onClick={()=>void act(()=>submitManagerReview(id,'Needs Changes',prompt('Explain the changes required')||''))}>Return for changes</Button></div>}</div></article>{!locked && <ul className="list-disc pl-5">{pending.map(message=><li key={message}>{message}</li>)}</ul>}
      {!locked && access.canSignOff && <Button disabled={!complete || !!pending.length || file.managerReview?.status!=='Approved' || busy} onClick={()=>{if(confirm) void act(()=>signOff(id));else setConfirm(true);}}><LockKeyhole size={15}/>{confirm?'Confirm sign-off and lock file':'Partner sign-off'}</Button>}</>}
    </section>
    {draft && <dialog open aria-labelledby="work-editor" className="eng-dialog"><form className="eng-panel space-y-3" onSubmit={e=>{e.preventDefault();void act(async()=>{await updateWork(id,draft.section,draft.key,draft.item,draft.expected,false,draft.upload,draft.original);setDraft(undefined);});}}>
      <h2 id="work-editor">{draft.expected?'Edit':'New'} · {name}</h2>
      {(['title','notes','owner','due'] as const).map(k=><label key={k} className="block text-sm">{({title:'Title',notes:'Details / evidence',owner:'Assigned to',due:'Due date'})[k]}{k==='notes'?<textarea className="block w-full rounded-md border p-2" maxLength={12000} value={draft.item.notes} onChange={e=>setDraft({...draft,item:{...draft.item,notes:e.target.value}})}/>:<Input required={k==='title'} maxLength={180} type={k==='due'?'date':'text'} value={draft.item[k]} onChange={e=>setDraft({...draft,item:{...draft.item,[k]:e.target.value}})}/>}</label>)}
      {draft.section==='tasks' && <><label className="block text-sm">Milestone<select className="mt-1 block w-full rounded-md border p-2" value={draft.item.milestoneId||''} onChange={e=>setDraft({...draft,item:{...draft.item,milestoneId:e.target.value||undefined}})}><option value="">No milestone</option>{Object.entries(file.milestones||{}).map(([key,m])=><option key={key} value={key}>{m.title}</option>)}</select></label><label className="block text-sm">Audit procedure<select className="mt-1 block w-full rounded-md border p-2" value={draft.item.procedureId||''} onChange={e=>setDraft({...draft,item:{...draft.item,procedureId:e.target.value||undefined}})}><option value="">No procedure</option>{Object.entries(lists.procedures.items).map(([key,p])=><option key={key} value={key}>{p.title}</option>)}</select></label></>}
      {draft.section==='documents' && <label className="block text-sm">Related audit procedure<select className="mt-1 block w-full rounded-md border p-2" value={draft.item.procedureId||''} onChange={e=>setDraft({...draft,item:{...draft.item,procedureId:e.target.value||undefined}})}><option value="">No procedure</option>{Object.entries(lists.procedures.items).map(([key,p])=><option key={key} value={key}>{p.title}</option>)}</select></label>}
      {draft.section==='findings' && <><label className="block text-sm">Related employee task<select className="mt-1 block w-full rounded-md border p-2" value={draft.item.taskId||''} onChange={e=>setDraft({...draft,item:{...draft.item,taskId:e.target.value||undefined}})}><option value="">No task</option>{Object.entries(lists.tasks.items).map(([key,t])=><option key={key} value={key}>{t.title}</option>)}</select></label><label className="block text-sm">Related audit procedure<select className="mt-1 block w-full rounded-md border p-2" value={draft.item.procedureId||''} onChange={e=>setDraft({...draft,item:{...draft.item,procedureId:e.target.value||undefined}})}><option value="">No procedure</option>{Object.entries(lists.procedures.items).map(([key,p])=><option key={key} value={key}>{p.title}</option>)}</select></label></>}
      {draft.section==='documents' && !draft.expected && <label className="block text-sm">Attachment (up to 4 MB)<Input type="file" required onChange={e=>setDraft({...draft,upload:e.target.files?.[0]})}/></label>}
      {['documents','queries','reports'].includes(draft.section) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.item.shared} onChange={e=>setDraft({...draft,item:{...draft.item,shared:e.target.checked}})}/>Show in client portal preview</label>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setDraft(undefined)}>Cancel</Button><Button disabled={busy}>{busy?'Saving…':'Save'}</Button></div>
    </form></dialog>}
  </main>;
}
