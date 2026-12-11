export type ERPMenuItem = {
  label: string;
  slug: string;
  href?: string;
};

export type ERPMenuSection = {
  label: string;
  slug: string;
  items: ERPMenuItem[];
};

export const erpNavigation: ERPMenuSection[] = [
  {
    label: 'NAD AuditX – CRM',
    slug: 'auditx-crm',
    items: [
      { label: 'Clients', slug: 'clients', href: '/crm/clients' },
      { label: 'Engagements', slug: 'engagements', href: '/crm/engagements' },
      { label: 'Task Manager', slug: 'task-manager', href: '/crm/task-manager' },
      { label: 'Settings', slug: 'settings', href: '/crm/settings' },
    ],
  },
  {
    label: 'Sales',
    slug: 'sales',
    items: [
      { label: 'Customers', slug: 'customers' },
      { label: 'Estimates', slug: 'estimates' },
      { label: 'Retainer Invoices', slug: 'retainer-invoices' },
      { label: 'Invoices', slug: 'invoices' },
      { label: 'Recurring Invoices', slug: 'recurring-invoices' },
      { label: 'Payments Received', slug: 'payments-received' },
      { label: 'Credit Notes', slug: 'credit-notes' },
    ],
  },
  {
    label: 'Purchases',
    slug: 'purchases',
    items: [
      { label: 'Vendors', slug: 'vendors', href: '/vendors' },
      { label: 'Expenses', slug: 'expenses' },
      { label: 'Recurring Expenses', slug: 'recurring-expenses' },
      { label: 'Bills', slug: 'bills' },
      { label: 'Recurring Bills', slug: 'recurring-bills' },
      { label: 'Payments Made', slug: 'payments-made' },
      { label: 'Vendor Credits', slug: 'vendor-credits' },
    ],
  },
  {
    label: 'Banking',
    slug: 'banking',
    items: [
      { label: 'Banking Overview', slug: 'banking-overview' },
      { label: 'Add Bank Account or Card', slug: 'add-bank-account' },
      { label: 'Manage Transaction Rules', slug: 'transaction-rules' },
      { label: 'Import Statement', slug: 'import-statement' },
      { label: 'Preferences', slug: 'banking-preferences' },
    ],
  },
  {
    label: 'Accountant',
    slug: 'accountant',
    items: [
      { label: 'Manual Journals', slug: 'manual-journals' },
      { label: 'Bulk Update', slug: 'bulk-update' },
      { label: 'Currency Adjustments', slug: 'currency-adjustments' },
      { label: 'Chart of Accounts', slug: 'chart-of-accounts' },
      { label: 'Transaction Locking', slug: 'transaction-locking' },
    ],
  },
  {
    label: 'Human Resources HR',
    slug: 'human-resources',
    items: [
      { label: 'User Roles & Permissions', slug: 'employees-roles-permissions' },
      { label: 'WPS', slug: 'wps' },
      { label: 'Documents', slug: 'documents' },
      { label: 'Assets', slug: 'assets' },
    ],
  },
  {
    label: 'Reports and Analysis',
    slug: 'reports-and-analysis',
    items: [
      { label: 'Financial Reports', slug: 'financial-reports' },
      { label: 'Sales Reports', slug: 'sales-reports' },
      { label: 'Bank Reports', slug: 'bank-reports' },
      { label: 'Inventory Reports', slug: 'inventory-reports' },
      { label: 'General Reports', slug: 'general-reports' },
      { label: 'Custom Reports', slug: 'custom-reports' },
    ],
  },
  {
    label: 'Settings',
    slug: 'settings',
    items: [
      { label: 'Account Settings', slug: 'account-settings', href: '/settings/account' },
      { label: 'Print Settings', slug: 'print-settings' },
      { label: 'Document Templates', slug: 'document-templates' },
      { label: 'App Settings', slug: 'app-settings' },
      { label: 'Activity Logs', slug: 'activity-logs', href: '/activity-logs' },
      { label: 'Notifications', slug: 'notifications' },
      { label: 'Theme Settings', slug: 'theme-settings', href: '/settings/theme' },
      { label: 'My Account', slug: 'my-account', href: '/my-account' },
    ],
  },
];
