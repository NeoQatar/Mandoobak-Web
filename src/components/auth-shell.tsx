import type { ReactNode } from 'react';
import { NADAuditXMark, NADAuditxLogo } from '@/components/icons/nad-auditx-logo';

export function AuthShell({ children }: { children: ReactNode }) {
  return <main className="nad-auth">
    <aside className="nad-auth-panel" aria-hidden="true">
      <div className="nad-auth-panel-content">
        <NADAuditxLogo className="h-10 text-[25px]" />
        <div className="nad-orbit">
          <span className="nad-orbit-path nad-orbit-path-outer" />
          <span className="nad-orbit-path nad-orbit-path-inner" />
          <span className="nad-orbit-center"><NADAuditXMark className="size-32" /></span>
        </div>
        <div>
          <p className="text-[clamp(2.5rem,4.4vw,5rem)] font-semibold leading-[.99] tracking-[-.065em]">
            Audit and<br />accounting.
          </p>
          <p className="mt-4 text-base text-sky-100/75">Manage engagements, client records, and your books in one workspace.</p>
        </div>
      </div>
    </aside>
    <section className="nad-auth-main">
      <div className="nad-auth-card">
        <NADAuditxLogo className="mb-8 h-10 text-[25px] text-foreground" />
        {children}
      </div>
    </section>
  </main>;
}
