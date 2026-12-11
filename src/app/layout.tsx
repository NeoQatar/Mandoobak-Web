import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import AppShell from '@/components/app-shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'NAD AuditX',
  applicationName: 'NAD AuditX',
  description: 'Audit engagements, client records, and accounting in one workspace.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: { url: '/brand/nad-auditx.svg', type: 'image/svg+xml' },
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" suppressHydrationWarning>
    <body><AppShell>{children}</AppShell></body>
  </html>;
}
