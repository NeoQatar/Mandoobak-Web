
'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, Users, Files, Settings } from 'lucide-react';
import { useTheme } from '@/context/theme-context';
import { useEngagementAccess } from '@/app/crm/crm-ui';
import { Bell, Search, ChevronDown, X, LogOut } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { useIsMobile } from '@/hooks/use-mobile';
import LanguageSwitcher from './language-switcher';
import { useLanguage } from '@/context/language-context';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from '@/context/auth-context';

const translations = {
  en: {
    search: 'Search clients, engagements...',
    logOut: 'Log Out',
    session: 'Session'
  },
  ar: {
    search: 'البحث عن عميل أو مهمة...',
    logOut: 'تسجيل خروج',
    session: 'الجلسة'
  },
};

export default function AppHeader() {
  const { theme } = useTheme();
  const pathname = usePathname();
  const access = useEngagementAccess(theme === 'assurance');
  const links = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, visible: true },
    { href: '/crm/clients', label: 'Clients', icon: Users, visible: access.isAdmin },
    { href: '/crm/engagements', label: 'Engagements', icon: Files, visible: access.canView },
    { href: '/crm/task-manager', label: 'Task Manager', icon: Files, visible: access.canView },
    { href: '/settings/theme', label: 'Settings', icon: Settings, visible: true },
  ];
  const isMobile = useIsMobile();
  const [showSearch, setShowSearch] = useState(false);
  const { language } = useLanguage();
  const t = translations[language];
  const { dbUser, logout } = useAuth();

  if (isMobile && showSearch) {
    return (
      <header className="nad-app-header sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border bg-card px-4 text-foreground">
        <div className="flex items-center w-full">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
            <Input
              placeholder={t.search}
              className="h-9 rounded-lg border-border bg-muted pl-10 shadow-none focus-visible:bg-card"
              autoFocus
            />
          </div>
          <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowSearch(false)}
            >
              <X className="h-6 w-6" />
          </Button>
        </div>
      </header>
    );
  }

  return (
    <header className="nad-app-header sticky top-0 z-10 flex h-14 items-center justify-between border-b border-border bg-card px-4 text-foreground">
      <div className="flex items-center gap-4">
        <SidebarTrigger />
        <div className={theme === 'assurance' ? 'hidden' : 'relative w-full max-w-sm hidden md:block'}>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
          <Input
            placeholder={t.search}
            className="h-9 rounded-lg border-border bg-muted pl-10 shadow-none focus-visible:bg-card"
          />
        </div>
      </div>

      {theme === 'assurance' && <nav aria-label="Quick navigation" className="hidden items-center gap-2 sm:flex">{links.filter(link=>link.visible).map(({href,label,icon:Icon})=><Link key={href} href={href} aria-current={pathname.startsWith(href)?'page':undefined} className="assurance-link"><Icon size={14}/>{label}</Link>)}</nav>}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => setShowSearch(true)}
        >
          <Search className="h-6 w-6" />
        </Button>
        <LanguageSwitcher />
        <Button variant="ghost" size="icon">
          <Bell className="h-6 w-6" />
        </Button>
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <div className="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1 transition hover:bg-accent">
                    <Avatar className="h-8 w-8 ring-2 ring-accent">
                        <AvatarImage src={dbUser?.profileImageUrl} />
                    <AvatarFallback>{dbUser?.name?.charAt(0) || 'N'}</AvatarFallback>
                    </Avatar>
                    <div className="hidden min-w-20 sm:block"><p className="text-xs font-semibold leading-4 text-foreground">{dbUser?.name || 'Firm user'}</p><p className="text-[10px] leading-4 text-muted-foreground">{dbUser?.type === 'admin' ? 'Firm Admin' : dbUser?.type || 'Member'}</p></div>
                    <ChevronDown className="h-4 w-4" />
                </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t.session}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout}>
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>{t.logOut}</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
