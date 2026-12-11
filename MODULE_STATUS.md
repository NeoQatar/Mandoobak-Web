# NAD AuditX Module Status Inventory

**Reviewed:** 10 December 2026  
**Scope:** Static review of the `Development` working copy. “Implemented” means the repository contains a connected UI and data path; it does not mean the feature was run or accepted in browser QA. No tests were run for this inventory.

## Status definitions

- **Implemented in code:** Main UI and persistence/business path are present. Runtime and production behavior remain unverified.
- **Partial:** Some workflow is present, but a core capability, integration, or authoritative data source is absent or represented by a placeholder/demo path.
- **Incomplete:** A required operation is explicitly unimplemented, or the menu item has no distinct domain workflow in this codebase.
- **Not present:** No source implementation exists in this repository.

## NAD AuditX modules

| Module | Status | Evidence of implementation | Known gaps / follow-up |
|---|---|---|---|
| CRM dashboard | Partial | `src/app/crm/dashboard/page.tsx` reads engagement and CRM data and offers demo loading. | Admin-gated summary; sample fixture dependence and live-data completeness should be verified. |
| Clients and KYC | Implemented in code | `src/app/crm/clients/page.tsx`; `src/lib/auditx-crm.ts` implements client CRUD, KYC status, byte-chunk upload/download, and deletion. | Admin-only UI/rules. Client hard deletion does not check engagement/accounting references. Verify upload authorization, file types, retention, and large-file behavior. |
| Engagement portfolio | Implemented in code | `src/app/crm/engagements/page.tsx`; `src/lib/auditx-crm.ts` saves and numbers engagements; list supports status, team, milestones, archive/restore, and drill-in. | Setup “Documents” currently stores title/category metadata only. Verify role-specific transitions and archival under deployed rules. |
| Engagement audit workspace | Implemented in code | `src/app/crm/engagements/[id]/page.tsx`; `src/lib/engagement-workspace.ts` models procedures, documents, queries, findings, tasks, reports, event log, dependencies, evidence chunks, and gated sign-off. | Document-reference rows are separate from uploaded evidence. No runtime acceptance, external client portal, or production rule verification. |
| Task Manager | Implemented in code | `src/app/crm/task-manager/page.tsx`; live task work lists, create/edit/status/delete, assignment, photos, dependencies, Gantt/List/Board, and engagement events. | Team editing is admin-only. HRM/history dashboards do not derive from these live work records. Role and dependency workflows need browser QA. |
| Mobile client foundation | Scaffolded, not integrated | `apps/mobile/` contains a Flutter Material app shell; `.github/workflows/ci.yml` defines formatting, analysis, and web build checks. | No Firebase sign-in, API integration, audit workflows, platform runner projects, or store configuration yet. Flutter tooling is not installed in the current development environment. |
| HRM employee directory | Partial | Task Manager People panel stores employee details and profile images in `CRM_TaskPeople`; team and engagement assignment data is available. | `/hrm/dashboard` is a read-only view; procedure counts/history come from `CRM_DemoTaskHistory`, not live tasks. No payroll, leave, onboarding, or full HR records workflow found. |
| HRM WPS, Documents, Assets | Incomplete | Menu routes are declared in `src/lib/erp-navigation.ts`; generic routes are dispatched by `src/app/erp/[...path]/page.tsx`. | No distinct WPS/payroll, HR-document, or asset register domain model/workflow was found. Confirm whether these are in scope; build as separate modules if required. |
| CRM settings and roles | Partial | `src/app/crm/settings/page.tsx` exposes firm settings, user/role, team, templates, KYC requirements, sequences, and policy settings. | README identifies idle-timeout and MFA values as saved policy data that are not connected to session/auth enforcement. Verify all settings are consumed by runtime behavior. |

## ERP and legacy business modules

| Module | Status | Evidence of implementation | Known gaps / follow-up |
|---|---|---|---|
| ERP dashboard | Implemented in code | `src/components/erp/erp-dashboard.tsx` derives sales, cash flow, income/expense, and top expense charts from ERP transactions, journals, accounts, and bank records. | Accuracy depends on complete posted ledger data and real data QA; demo data affects visual totals in demo projects. |
| Sales: customers | Implemented in code | `src/components/erp/sales-workspace.tsx` supports customer views and edit/status actions. | Combines ERP customers and CRM clients as separate sources. Reconciliation and duplicate handling need validation. |
| Sales: estimates, invoices, recurring invoices, receipts | Implemented in code | Sales workspace and `src/lib/erp-ledger.ts` implement records, numbering, posting, payment allocation, and recurring templates. | Notices say external email is not sent. Recurring templates expose manual generation; no scheduler/automatic run was found. Verify Server Action legacy invoice paths separately. |
| Sales credits and retainers | Implemented in code | `src/components/erp/sales-credits.tsx`; ledger module contains credit settlement paths. | Verify end-to-end balance/credit-note behavior against the intended accounting policy. |
| Purchases: expenses, bills, recurring bills/expenses, payments, vendor credits | Implemented in code | `src/components/erp/erp-workspace.tsx`, `src/components/erp/expense-workspace.tsx`, and `src/lib/erp-ledger.ts` support drafts, journal posting, and payments. | Recurring flows appear template/manual rather than scheduled. Vendor links in generic purchase forms use names/text in places; verify stable vendor IDs. |
| Vendor directory and vendor payments | Partial | `src/app/vendors/page.tsx`, vendor detail/invoice routes, and `src/lib/vendor-payments.ts` provide vendor and payment screens. | Legacy payment module is a Next Server Action using Firebase client SDK and has no server identity bridge (see `PROJECT_AUDIT.md`, H-01). Runtime under current Firebase rules is unverified. |
| Banking | Implemented in code | `src/components/erp/banking-workspace.tsx` and `src/lib/erp-ledger.ts` include bank/card accounts, balances, transaction views, statement import, and rules/preferences. | No bank feed/provider integration was found; statement import is user-supplied. Verify reconciliation behavior, periods, and ledger integrity. |
| Accountant: journals, chart of accounts, period locking | Implemented in code | `src/lib/erp-ledger.ts`, `chart-of-accounts.tsx`, `account-activity.tsx`, and `erp-workspace.tsx` include journal balancing, account hierarchy, and locks. | Static implementation only; audit-period policy and permission behavior need integration QA. |
| Financial and sales reports | Implemented in code | `src/components/erp/ledger-reports.tsx` derives reports from posted journals/invoices and supports CSV export. | No independent reconciliation or formal financial statement sign-off. Validate totals against controlled ledger fixtures. |
| Inventory reports | Partial | `ledger-reports.tsx` presents invoiced item quantities sold. | Code explicitly says stock on hand requires opening counts and goods receipts; no inventory ledger/stock model is present in the report path. |
| Order management | Incomplete | `src/app/orders/page.tsx` and detail pages read orders, update statuses, and delete records. | `src/lib/orders.ts:281-284` explicitly throws that `createOrder` is not implemented for the new data model. New order creation is broken/incomplete. |
| Invoices (legacy order-linked) | Partial | `src/app/invoices/page.tsx`, invoice detail route, and `src/lib/invoices.ts` contain invoice operations. | Legacy invoice functions use `'use server'` with Firebase client SDK; authentication bridge issue is covered by H-01. An invoice mapping includes a placeholder service-name value in `src/lib/invoices.ts:68`. |
| Form Builder | Partial | `src/app/apps/formbuilder/**` and `src/lib/firebaseService/forms.ts` contain form edit/view/report and response flows. | Data functions marked `'use server'` use client SDK without token validation (H-01). Verify forms and response authorization and submission behavior. |
| Content/admin CMS (services, departments, categories, news, banners, sliders, policy pages) | Implemented in code | Corresponding `src/app` pages and `src/lib` data modules provide admin CRUD screens. | Runtime access, image upload, content sanitization, and publishing workflows not browser-verified. |
| Chat and activity logs | Partial | `/chat` and `/activity-logs` screens exist and use application data. | Chat delivery/presence and activity completeness were not verified; confirm actual persistence and access restrictions. |

## Cross-module items that block a “fully working” designation

1. **Runtime QA is outstanding.** This is a code inventory, not a browser test result. Sign-in, CRUD, posting, exports, and role-specific denial paths still need controlled emulator QA.
2. **Legacy Server Actions need an authenticated identity design.** See `PROJECT_AUDIT.md`, finding H-01; modules using them may fail under current rules.
3. **Sample reporting is not production reporting.** HRM and task-history dashboard data currently comes from `CRM_DemoTaskHistory`.
4. **Mobile implementation is only a Flutter shell.** Sign-in, service/API integration, audit workflows, platform builds, and device QA remain outstanding.
5. **External integrations were not found or verified.** In particular, no email delivery, bank feed, payroll/WPS provider, or scheduled recurring-document service was confirmed.

## Phase 01 tracking

- **1-1 Backup existing project:** Complete.
- **1-2 Create GitHub Development branch:** Complete. Remote branch [`Development`](https://github.com/NeoQatar/Mandoobak-Web/tree/Development) was created from the latest remote `main` commit. The local working branch is two commits behind this remote base; uncommitted files were not pushed.
- **1-3 Identify actual technical stack:** Complete; see `TECH_STACK.md`.
- **1-4 Generate technical audit report:** Complete; see `PROJECT_AUDIT.md`.
- **1-5 Identify implemented and incomplete modules:** Complete; see this inventory.
