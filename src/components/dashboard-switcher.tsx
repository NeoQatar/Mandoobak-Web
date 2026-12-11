'use client';

import Link from 'next/link';
import { BookOpen, LayoutDashboard, UsersRound, Landmark, ListChecks } from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { cn } from '@/lib/utils';

const dashboards = [
  { id: 'crm', title: 'CRM Dashboard', href: '/crm/dashboard', Icon: LayoutDashboard },
  { id: 'erp', title: 'ERP Dashboard', href: '/erp/dashboard', Icon: BookOpen },
  { id: 'hrm', title: 'HRM Dashboard', href: '/hrm/dashboard', Icon: UsersRound },
  { id: 'banking', title: 'Banking Dashboard', href: '/erp/banking/banking-overview', Icon: Landmark },
  { id: 'tasks', title: 'Task Manager', href: '/crm/task-dashboard', Icon: ListChecks },
] as const;

export function DashboardSwitcher({ current }: { current: 'crm' | 'erp' | 'hrm' | 'banking' | 'tasks' }) {
  const { dbUser } = useAuth();
  if (dbUser?.type !== 'admin') return null;

  return (
    <nav aria-label="Switch dashboard" className="inline-flex flex-wrap gap-1 rounded-xl border bg-muted/50 p-1">
      {dashboards.map(({ id, title, href, Icon }) => (
        <Link
          key={id}
          href={href}
          aria-current={current === id ? 'page' : undefined}
          className={cn('inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors',
            current === id ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:bg-card hover:text-foreground')}
        >
          <Icon className="size-4" aria-hidden="true" />
          {title}
        </Link>
      ))}
    </nav>
  );
}
