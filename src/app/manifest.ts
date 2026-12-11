import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'NAD AuditX',
    short_name: 'NAD AuditX',
    description: 'Audit engagements, client records, and accounting in one workspace.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f5f8fc',
    theme_color: '#0c243c',
    icons: [{ src: '/brand/nad-auditx.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
