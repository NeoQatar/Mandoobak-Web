'use client';

import ERPDashboard from '@/components/erp/erp-dashboard';
import { useAuth } from '@/context/auth-context';

export default function ERPDashboardPage() {
  const { dbUser, loading } = useAuth();
  if (loading) return null;
  if (dbUser?.type !== 'admin') {
    return <h1 className="p-6 text-lg font-semibold">ERP access required</h1>;
  }
  return <ERPDashboard />;
}
