'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CRMAccess, CRMButton, CRMHeader, CRMInput, CRMSelect, CRMStat } from '@/app/crm/crm-ui';
import { watchCRM, kycTemplates, crmDelete, crmList, saveClient, readClientAttachment, documentStatus, CRMClient, defaultKYCDocuments } from '@/lib/auditx-crm';

const blankClient = (master: Array<Record<string, any>> = defaultKYCDocuments): CRMClient => ({ code: '', legalName: '', registeredAddress: '', legalStructure: 'W.L.L.', industry: '', crNumber: '', tin: '', fiscalYearEnd: '', status: 'Active', followUpStatus: 'Not Due', leadPartner: '', engagementManager: '', contacts: [], kycDocuments: master.filter((item) => item.active !== false).map((item) => ({ documentId: item.id, name: item.name, issuingAuthority: item.authority, mandatory: item.mandatory, expiryRequired: item.expiryRequired, ...(item.expiryMonths != null ? {expiryMonths: item.expiryMonths} : {}), referenceNumber: '', expiresOn: '', fileName: '', fileUrl: '', status: 'Missing' })) });

function ClientsContent() {
  const [rows, setRows] = useState<Array<CRMClient & { id: string }>>([]);
  const [kycMaster, setKycMaster] = useState<Array<Record<string, any>>>(defaultKYCDocuments);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All');
  const [editor, setEditor] = useState<CRMClient | null>(null);
  const [uploads, setUploads] = useState<Record<string, File | null>>({});
  const open = (client: CRMClient) => {
    setUploads({});
    setEditor({...client, contacts: client.contacts || [], kycDocuments: [
      ...blankClient(kycMaster).kycDocuments.map(template => ({...template, ...client.kycDocuments?.find(item => item.documentId === template.documentId)})),
      ...(client.kycDocuments || []).filter(item => !kycMaster.some(template => template.active !== false && template.id === item.documentId))
    ]});
  };
  const download = async (item: CRMClient['kycDocuments'][number]) => {
    if (!editor?.id) return;
    try {
      const url = URL.createObjectURL(await readClientAttachment(editor.id, item));
      const link = document.createElement('a');
      link.href = url;
      link.download = item.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { alert('Could not download the attachment. Check your access and try again.'); }
  };
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setKycMaster(kycTemplates(await crmList('CRM_KYCTemplates'))); }
    catch { setLoadError('Could not read KYC settings. Check access and refresh.'); }
  }, []);
  const [loadError, setLoadError] = useState('');
  const [revision, refresh] = useState(0);
  useEffect(() => {
    setLoadError('');
    void load();
    return watchCRM<CRMClient>('CRM_Clients', setRows, () => {
      setRows([]);
      setLoadError('Live updates stopped. Check access and refresh.');
    });
  }, [load, revision]);
  const filtered = useMemo(() => rows.filter((client) => {
    const text = `${client.legalName} ${client.code} ${client.crNumber} ${client.tin}`.toLowerCase();
    const kycMissing = (client.kycDocuments || []).some((item) => item.mandatory && item.status !== 'Valid');
    return text.includes(query.toLowerCase()) && (filter === 'All' || (filter === 'Active' && client.status === 'Active') || (filter === 'KYC Missing' && kycMissing) || (filter === 'Next FY Follow-Up' && client.followUpStatus === 'Follow-Up Due'));
  }), [rows, query, filter]);
  const save = async (event: React.FormEvent) => { event.preventDefault(); if (!editor) return; setBusy(true); try { await saveClient(editor, uploads); setEditor(null); } catch (error) { console.error(error); alert(error instanceof Error ? error.message : 'Could not save the client.'); } finally { setBusy(false); } };
  const remove = async (id: string) => { if (!window.confirm('Delete this client record?')) return; try { await crmDelete('CRM_Clients', id); } catch (error) { console.error(error); alert('Could not delete this client.'); } };
  const update = (key: keyof CRMClient, value: string) => setEditor((current) => current ? { ...current, [key]: value } as CRMClient : current);
  const updatePrimaryContact = (field: 'name' | 'role' | 'email' | 'phone', value: string) => setEditor((current) => {
    if (!current) return current;
    const contacts = [...current.contacts];
    contacts[0] = { ...(contacts[0] || { name: '', role: 'Primary contact', email: '', phone: '' }), [field]: value, isPrimary: true };
    return { ...current, contacts };
  });
  const kycUpdate = (index: number, field: string, value: string) => setEditor((current) => current ? { ...current, kycDocuments: current.kycDocuments.map((document, i) => {
    if (i !== index) return document;
    const updated = { ...document, [field]: value };
    return { ...updated, status: documentStatus(updated) };
  }) } : current);

  return <main className="min-h-[calc(100vh-4rem)] space-y-5 bg-[#f5f8fc] p-4 md:p-7">
    {loadError && <p role="alert" className="text-sm text-red-700">{loadError}</p>}
    <CRMHeader title="Clients" description="Client master records, contacts, KYC status, and next financial year follow-up." action={<Button onClick={() => open(blankClient(kycMaster))}><Plus className="mr-2 h-4 w-4" />Register client</Button>} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><CRMStat label="Registered clients" value={rows.length} /><CRMStat label="Active entities" value={rows.filter((item) => item.status === 'Active').length} /><CRMStat label="KYC incomplete" value={rows.filter((item) => (item.kycDocuments || []).some((document) => document.mandatory && document.status !== 'Valid')).length} /><CRMStat label="Follow-up due" value={rows.filter((item) => item.followUpStatus === 'Follow-Up Due').length} /></div>
    <div className="flex flex-wrap gap-2"><div className="relative min-w-56 flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><input className="h-10 w-full rounded-md border bg-background pl-9 pr-3 text-sm" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search client, code, CR or TIN" /></div><select className="h-10 rounded-md border bg-background px-3 text-sm" value={filter} onChange={(event) => setFilter(event.target.value)}>{['All', 'Active', 'KYC Missing', 'Next FY Follow-Up'].map((item) => <option key={item}>{item}</option>)}</select><Button variant="outline" onClick={() => refresh(n => n + 1)}><RefreshCw className="mr-2 h-4 w-4" />Refresh</Button></div>
    <div className="overflow-x-auto rounded-lg border"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-muted/50"><tr>{['Client / Entity', 'CR / TIN', 'KYC', 'Engagement lead', 'Follow-up', 'Status', ''].map((item) => <th key={item} className="px-3 py-3 font-medium">{item}</th>)}</tr></thead><tbody>{filtered.map((client) => { const missing = (client.kycDocuments || []).filter((item) => item.mandatory && item.status !== 'Valid').length; return <tr key={client.id} className="border-t"><td className="px-3 py-3"><div className="font-medium">{client.legalName}</div><div className="text-xs text-muted-foreground">{client.code} · {client.legalStructure} · {client.industry}</div></td><td className="px-3 py-3">{client.crNumber || '—'}<div className="text-xs text-muted-foreground">{client.tin || '—'}</div></td><td className="px-3 py-3">{missing ? `${missing} missing` : 'Complete'}</td><td className="px-3 py-3">{client.engagementManager || client.leadPartner || 'Unassigned'}</td><td className="px-3 py-3">{client.followUpStatus}</td><td className="px-3 py-3">{client.status}</td><td className="px-3 py-3"><div className="flex gap-1"><Button size="icon" variant="ghost" aria-label="Edit client" onClick={() => open(client)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" aria-label="Delete client" onClick={() => void remove(client.id)}><Trash2 className="h-4 w-4" /></Button></div></td></tr>; })}{!filtered.length && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">No clients match this view. Register a client to begin onboarding.</td></tr>}</tbody></table></div>
    {editor && <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4"><form onSubmit={save} className="my-8 w-full max-w-4xl space-y-5 rounded-xl bg-background p-5 shadow-xl"><div className="flex justify-between"><div><h2 className="text-xl font-semibold">{editor.id ? 'Edit client' : 'Register new client'}</h2><p className="text-sm text-muted-foreground">You can register now and complete KYC later.</p></div><Button type="button" variant="ghost" onClick={() => setEditor(null)}>Close</Button></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><CRMInput label="Legal name" required value={editor.legalName} onChange={(v) => update('legalName', v)} /><CRMSelect label="Legal structure" value={editor.legalStructure} options={['W.L.L.', 'Q.P.S.C.', 'QFC entity', 'Foreign branch', 'Holding company']} onChange={(v) => update('legalStructure', v)} /><CRMInput label="Industry" value={editor.industry} onChange={(v) => update('industry', v)} /><CRMInput label="Registered office" value={editor.registeredAddress} onChange={(v) => update('registeredAddress', v)} /><CRMInput label="CR / QFC number" value={editor.crNumber} onChange={(v) => update('crNumber', v)} /><CRMInput label="GTA TIN" value={editor.tin} onChange={(v) => update('tin', v)} /><CRMInput label="Fiscal year end" type="date" value={editor.fiscalYearEnd} onChange={(v) => update('fiscalYearEnd', v)} /><CRMInput label="Lead partner" value={editor.leadPartner} onChange={(v) => update('leadPartner', v)} /><CRMInput label="Engagement manager" value={editor.engagementManager} onChange={(v) => update('engagementManager', v)} /><CRMSelect label="Status" value={editor.status} options={['Active', 'Inactive', 'Suspended']} onChange={(v) => update('status', v)} /><CRMSelect label="Next FY follow-up" value={editor.followUpStatus} options={['Not Due', 'Follow-Up Due', 'Proposal Sent', 'Re-appointed']} onChange={(v) => update('followUpStatus', v)} /></div><section className="space-y-2"><h3 className="font-medium">Primary client contact</h3><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><CRMInput label="Name" value={editor.contacts[0]?.name || ''} onChange={(v) => updatePrimaryContact('name', v)} /><CRMInput label="Role" value={editor.contacts[0]?.role || ''} onChange={(v) => updatePrimaryContact('role', v)} /><CRMInput label="Email" type="email" value={editor.contacts[0]?.email || ''} onChange={(v) => updatePrimaryContact('email', v)} /><CRMInput label="Phone" value={editor.contacts[0]?.phone || ''} onChange={(v) => updatePrimaryContact('phone', v)} /></div></section><section className="space-y-2"><h3 className="font-medium">KYC documents</h3>{editor.kycDocuments.map((document, index) => <div key={document.documentId} className="grid gap-2 rounded-md border p-3 sm:grid-cols-4"><div className="sm:col-span-2"><p className="text-sm font-medium">{document.name}</p><p className="text-xs text-muted-foreground">{document.issuingAuthority}{document.mandatory ? ' · Required for complete KYC' : ''}</p></div><CRMInput label="Reference number" value={document.referenceNumber} onChange={(v) => kycUpdate(index, 'referenceNumber', v)} /><CRMInput label="Expiry date" type="date" value={document.expiresOn} onChange={(v) => kycUpdate(index, 'expiresOn', v)} />
      <div className="sm:col-span-4 space-y-1">
        <label className="block text-sm">Upload attachment (optional)
          <input className="block w-full text-sm" type="file" aria-label={'Upload attachment for ' + document.name}
            onChange={event => { const file = event.target.files?.[0]; if (file) setUploads(old => ({...old, [document.documentId]:file})); event.target.value = ''; }} />
        </label>
        {(uploads[document.documentId]?.name || (uploads[document.documentId] === undefined && document.fileName)) && <div className="flex items-center gap-2 text-sm">
          <span>{uploads[document.documentId]?.name || document.fileName}</span>
          {uploads[document.documentId] === undefined && (document.attachmentId ? <button type="button" onClick={() => void download(document)}>Download</button> : /^https:\/\//i.test(document.fileUrl) && <a href={document.fileUrl} target="_blank" rel="noreferrer">Download</a>)}
          <button type="button" onClick={() => setUploads(old => ({...old, [document.documentId]:null}))}>Remove attachment</button>
        </div>}
      </div></div>)}</section><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setEditor(null)}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save client'}</Button></div></form></div>}
  </main>;
}
export default function ClientsPage() { return <CRMAccess adminOnly><ClientsContent /></CRMAccess>; }
