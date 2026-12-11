'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { collection, getDocs } from 'firebase/firestore';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ListChecks, UsersRound, Clock3, ArrowRight } from 'lucide-react';
import { DashboardSwitcher } from '@/components/dashboard-switcher';
import { Card, CardContent } from '@/components/ui/card';
import { db } from '@/lib/firebase';

type HistoryTask = { id: string; taskTitle: string; owner: string; startDate: string; dueDate: string; hours: number; priority: string; status: string; month: string; engagementName: string; dependency?: string };
const title = (month: string) => new Intl.DateTimeFormat('en', { month: 'short', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

export default function TaskDashboard() {
  const [tasks, setTasks] = useState<HistoryTask[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { getDocs(collection(db, 'CRM_DemoTaskHistory')).then(s => setTasks(s.docs.map(d => ({ id: d.id, ...d.data() } as HistoryTask)))).catch(() => setTasks([])).finally(() => setLoading(false)); }, []);
  const months = useMemo(() => [...new Set(tasks.map(t => t.month))].sort().map(month => ({ month: title(month), Tasks: tasks.filter(t => t.month === month).length, Completed: tasks.filter(t => t.month === month && t.status === 'Resolved').length })), [tasks]);
  const people = new Set(tasks.map(t => t.owner)).size;
  const closed = tasks.filter(t => t.status === 'Resolved').length;
  const open = tasks.length - closed;
  return <main className="mx-auto max-w-[1500px] space-y-5 bg-[#f4f7fb] p-4 md:p-7"><DashboardSwitcher current="tasks"/><header className="rounded-2xl border bg-white p-6"><p className="text-sm font-medium text-blue-700">Audit delivery</p><h1 className="mt-1 text-2xl font-bold">Task manager dashboard</h1><p className="mt-1 text-sm text-slate-500">Six-month assignment history, completion, and team workload.</p></header>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Tasks tracked', tasks.length], ['Completed', closed], ['Open / in review', open], ['People assigned', people]].map(([label,value])=><Card key={label}><CardContent className="p-5"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-3xl font-bold">{loading?'—':value}</p></CardContent></Card>)}</div>
    <div className="grid gap-5 xl:grid-cols-[1.3fr_.7fr]"><Card><CardContent className="p-5"><h2 className="font-semibold">Six-month task history</h2><p className="mb-4 text-xs text-slate-500">Monthly audit procedures and resolved items</p><div className="h-72">{months.length?<ResponsiveContainer width="100%" height="100%"><BarChart data={months}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="month"/><YAxis allowDecimals={false}/><Tooltip/><Bar dataKey="Tasks" fill="#dce8f5" radius={[5,5,0,0]}/><Bar dataKey="Completed" fill="#2464d8" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer>:<div className="grid h-full place-items-center text-sm text-slate-500">{loading?'Loading sample history…':'Load the six-month sample from Audit overview to see task trends.'}</div>}</div></CardContent></Card>
    <Card><CardContent className="p-5"><div className="flex items-center gap-2"><UsersRound className="size-4 text-blue-700"/><h2 className="font-semibold">Team allocation</h2></div><div className="mt-4 divide-y">{[...new Set(tasks.map(t=>t.owner))].map(name=><div key={name} className="flex justify-between py-3 text-sm"><span>{name}</span><span className="font-medium">{tasks.filter(t=>t.owner===name).length} procedures</span></div>)}</div><Link href="/crm/task-manager" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-blue-700">Open live task manager <ArrowRight className="ml-1 size-4"/></Link></CardContent></Card></div>
    <Card><CardContent className="p-5"><div className="mb-3 flex items-center gap-2"><Clock3 className="size-4 text-blue-700"/><h2 className="font-semibold">Recent history</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="border-b text-xs uppercase text-slate-500"><tr>{['Procedure','Engagement','Owner','Due date','Dependency','Status'].map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{[...tasks].sort((a,b)=>b.dueDate.localeCompare(a.dueDate)).slice(0,12).map(t=><tr key={t.id} className="border-b last:border-0"><td className="p-3 font-medium">{t.taskTitle}</td><td className="p-3">{t.engagementName}</td><td className="p-3">{t.owner}</td><td className="p-3">{t.dueDate}</td><td className="p-3">{t.dependency?'Preceding procedure':''}</td><td className="p-3">{t.status}</td></tr>)}{!tasks.length&&!loading&&<tr><td colSpan={6} className="p-8 text-center text-slate-500">No sample history loaded.</td></tr>}</tbody></table></div></CardContent></Card>
    <div className="sr-only"><ListChecks/></div>
  </main>;
}
