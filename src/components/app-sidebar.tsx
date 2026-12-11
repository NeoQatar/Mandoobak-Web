
'use client';
import {
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarContent,
  SidebarGroup,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  BarChart,
  FileText,
  Database,
  Package,
  Presentation,
  Users,
  Building2,
  Shield,
  Wallet,
  ChevronDown,
  Settings2,
  Pin,
} from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { NADAuditXMark, NADAuditxLogo } from '@/components/icons/nad-auditx-logo';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/language-context';
import { useAuth } from '@/context/auth-context';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem } from '@/components/ui/sidebar';
import { useEngagementAccess } from '@/app/crm/crm-ui';
import { erpNavigation } from '@/lib/erp-navigation';

const translations = {
  en: {
    dashboard: 'Dashboard',
    pinSidebar: 'Pin sidebar',
    unpinSidebar: 'Unpin sidebar',
  },
  ar: {
    dashboard: 'لوحة التحكم',
    pinSidebar: 'تثبيت الشريط الجانبي',
    unpinSidebar: 'إلغاء تثبيت الشريط الجانبي',
  },
};


export default function AppSidebar({ onNavigate, pinned, onTogglePin }: {
  onNavigate?: () => void;
  pinned: boolean;
  onTogglePin: () => void;
}) {
  const pathname = usePathname();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const { language } = useLanguage();
  const { dbUser } = useAuth();
  const t = translations[language];
  const isAdmin = dbUser?.type === 'admin';
  const { canView } = useEngagementAccess();
  const sections = isAdmin ? erpNavigation : erpNavigation.flatMap((section) => {
    if (section.slug === 'auditx-crm' && canView) {
      return [{ ...section, items: section.items.filter((item) => ['engagements','task-manager'].includes(item.slug)) }];
    }
    if (section.slug === 'settings') {
      return [{ ...section, items: section.items.filter((item) => ['theme-settings', 'my-account'].includes(item.slug)) }];
    }
    return [];
  });

  const handleLinkClick = () => {
    onNavigate?.();
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  return (
    <>
      <SidebarHeader className="nad-brand-rail h-14 flex-row items-center justify-center border-b px-3">
        <Link href="/dashboard" aria-label="NAD AuditX dashboard" onClick={handleLinkClick}
          className="flex min-w-0 flex-1 items-center rounded-md px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          {state === 'collapsed' && !isMobile
            ? <NADAuditXMark className="size-7" />
            : <NADAuditxLogo className="h-8 text-[20px] text-sidebar-foreground" />}
        </Link>
        {state === 'expanded' && !isMobile && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-pressed:bg-sidebar-accent aria-pressed:text-sidebar-accent-foreground"
            aria-label={t.pinSidebar}
            title={pinned ? t.unpinSidebar : t.pinSidebar}
            aria-pressed={pinned}
            onClick={onTogglePin}
          >
            <Pin aria-hidden="true" className={pinned ? 'size-4 fill-current' : 'size-4 rotate-45 rtl:-rotate-45'} />
          </Button>
        )}
      </SidebarHeader>
      <ScrollArea className="min-h-0 flex-1">
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  isActive={['/', '/dashboard', '/crm/dashboard', '/erp/dashboard'].includes(pathname)}
                  tooltip={t.dashboard}
                  aria-label={t.dashboard}
                  className="text-[15px]"
                >
                  <Link href={isAdmin ? '/crm/dashboard' : '/dashboard'} onClick={handleLinkClick}>
                    <BarChart />
                    <span>{t.dashboard}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {sections.map((section) => {
                const SectionIcon = section.slug === 'auditx-crm'
                    ? Users
                    : section.slug === 'sales'
                      ? FileText
                      : section.slug === 'purchases'
                        ? Package
                        : section.slug === 'banking'
                          ? Wallet
                          : section.slug === 'accountant'
                            ? Database
                            : section.slug === 'human-resources'
                              ? Building2
                              : section.slug === 'reports-and-analysis'
                                ? Presentation
                            : section.slug === 'settings'
                              ? Settings2
                              : Shield;
                const sectionIsActive = section.items.some((item) =>
                  item.href ? pathname === item.href || pathname.startsWith(`${item.href}/`) : pathname.startsWith(`/erp/${section.slug}/${item.slug}`)
                );

                return (
                  <SidebarMenuItem key={section.slug}>
                    <Collapsible defaultOpen={sectionIsActive} className="group/collapsible w-full">
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton
                          className="text-[15px]"
                          tooltip={section.label}
                          aria-label={section.label}
                          isActive={sectionIsActive}
                        >
                          <SectionIcon />
                          <span>{section.label}</span>
                          <ChevronDown className="ml-auto transition-transform group-data-[state=open]/collapsible:rotate-180" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {section.items.map((item) => {
                            const href = item.href || `/erp/${section.slug}/${item.slug}`;
                            return (
                              <SidebarMenuSubItem key={item.slug}>
                                <SidebarMenuSubButton
                                  asChild
                                  className="text-[14px]"
                                  isActive={pathname === href || pathname.startsWith(`${href}/`)}
                                >
                                  <Link href={href} onClick={handleLinkClick}>
                                    <span>{item.label}</span>
                                  </Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            );
                          })}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </Collapsible>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
      </ScrollArea>
    </>
  );
}
