'use client';
import { Toaster } from '@/components/ui/toaster';
import { SidebarProvider, Sidebar, SidebarInset, useSidebar } from '@/components/ui/sidebar';
import AppSidebar from '@/components/app-sidebar';
import AppHeader from '@/components/app-header';
import { LanguageProvider, useLanguage } from '@/context/language-context';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { ThemeProvider, useTheme } from '@/context/theme-context';

function AppContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, loading, authError, logout } = useAuth();
  
  const isAuthPage =
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname === '/forgot-password';

  useEffect(() => {
    if (loading) return;
    if (!currentUser && !isAuthPage) router.replace('/login');
    if (currentUser && isAuthPage) router.replace('/dashboard');
  }, [currentUser, loading, isAuthPage, router]);

  if (authError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f7fb] p-5">
        <section role="alert" className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <p className="text-sm font-semibold text-amber-700">Account verification issue</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">NAD AuditX can’t verify your account</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">{authError}</p>
          {process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true' && <>
            <p className="mt-3 text-sm text-slate-600">From the project folder, start the local services with:</p>
            <code className="mt-2 block overflow-x-auto rounded-lg bg-slate-50 p-3 text-sm text-slate-800">firebase emulators:start --only auth,firestore,storage --config firebase.local.json --project demo-auditx</code>
          </>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => window.location.reload()} className="inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800">Retry</button>
            <button type="button" onClick={() => void logout()} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Sign out</button>
          </div>
        </section>
      </main>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-10 w-10 animate-spin" />
      </div>
    );
  }
  
  if (!currentUser && !isAuthPage) {
    return (
         <div className="flex items-center justify-center min-h-screen">
            <Loader2 className="h-10 w-10 animate-spin" />
        </div>
    );
  }

  if (currentUser && isAuthPage) {
    return (
         <div className="flex items-center justify-center min-h-screen">
            <Loader2 className="h-10 w-10 animate-spin" />
        </div>
    );
  }
  
  if (isAuthPage) {
    return <>{children}</>;
  }




  return (
    <SidebarProvider
      defaultOpen={false}
      collapseOnMedium={false}
      className="nad-glass-shell"
      style={{ '--sidebar-width-icon': '4.9rem', '--sidebar-width': '18rem' } as CSSProperties}
    >
      <Workspace>{children}</Workspace>
    </SidebarProvider>
  );
}

function Workspace({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { direction } = useLanguage();
  const { open, setOpen, isMobile } = useSidebar();
  const { settings: { expandOnHover, autoCollapse }, updateSettings } = useTheme();
  const closeTimer = useRef<number | undefined>(undefined);
  const rail = useRef<HTMLDivElement>(null);
  const wasPinned = useRef(false);

  useEffect(() => {
    const pinned = !autoCollapse && !isMobile;
    if (pinned && !wasPinned.current) setOpen(true);
    wasPinned.current = pinned;
  }, [autoCollapse, isMobile, setOpen]);

  function cancelClose() {
    window.clearTimeout(closeTimer.current);
  }

  useEffect(() => () => window.clearTimeout(closeTimer.current), [autoCollapse]);

  function expand() {
    cancelClose();
    if (!isMobile && !open) setOpen(true);
  }

  function collapse() {
    cancelClose();
    if (!isMobile && open) setOpen(false);
  }

  function toggleSidebarPin() {
    cancelClose();
    updateSettings({ autoCollapse: !autoCollapse });
  }

  function collapseOnWorkspace() {
    if (autoCollapse) collapse();
  }

  return (
    <>
      <Sidebar
        ref={rail}
        collapsible="icon"
        side={direction === 'rtl' ? 'right' : 'left'}
        className="nad-glass-rail"
        onPointerEnter={(event) => { if (expandOnHover && (event.pointerType === 'mouse' || event.pointerType === 'pen')) expand(); }}
        onPointerLeave={(event) => {
          if (!autoCollapse || !open || (event.pointerType !== 'mouse' && event.pointerType !== 'pen')) return;
          cancelClose();
          closeTimer.current = window.setTimeout(() => {
            if (rail.current?.contains(document.activeElement) && document.activeElement?.matches(':focus-visible')) return;
            setOpen(false);
          }, 140);
        }}
        onPointerDownCapture={expand}
        onFocusCapture={(event) => { if (event.target.matches(':focus-visible')) expand(); }}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(':hover')) collapseOnWorkspace(); }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            const menu = event.target instanceof HTMLElement ? event.target.closest('[data-sidebar="menu-item"]') : null;
            menu?.querySelector<HTMLElement>('[data-sidebar="menu-button"]')?.focus();
            collapse();
            event.stopPropagation();
          }
        }}
      >
        <AppSidebar onNavigate={collapseOnWorkspace} pinned={!autoCollapse} onTogglePin={toggleSidebarPin} />
      </Sidebar>
      <SidebarInset className="nad-glass-workspace">
        <AppHeader />
        <ScrollArea className="h-[calc(100dvh-3.5rem)]" onPointerDownCapture={collapseOnWorkspace} onFocusCapture={collapseOnWorkspace}>
          <main key={pathname} className="nad-route-enter">{children}</main>
        </ScrollArea>
      </SidebarInset>
    </>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  return <LanguageProvider><ThemeProvider><AuthProvider>
    <AppContent>{children}</AppContent>
    <Toaster />
  </AuthProvider></ThemeProvider></LanguageProvider>;
}
