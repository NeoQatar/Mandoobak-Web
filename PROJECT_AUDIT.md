# NAD AuditX Technical Audit

**Audit type:** Read-only repository review  
**Audit date:** 10 December 2026 (Asia/Qatar)  
**Scope:** Checked-in web application source, Firebase client setup and rules, Firestore indexes/configuration, dependency manifests, route structure, sample-data flows, and test scripts. No application code, dependencies, database records, or files other than this report were changed.

## Executive summary

This repository is a Next.js web dashboard backed primarily by the Firebase client SDK and Firestore. NAD AuditX CRM, task management, accounting workspaces, and older business-management screens share the same application and Firebase project. The repository contains no mobile application source, no application-owned REST API routes, no Firestore migration framework, and no automated browser/UI test suite.

The most material risks are: several legacy Firebase operations are exported as Next.js Server Actions while using the browser Firebase SDK, so they do not carry the signed-in browser's Firebase identity; audit-file document metadata can be mistaken for an uploaded document; HRM and task-history reports use sample-only records; and deleting a client leaves engagement references behind. No Critical finding was confirmed from static repository inspection. Production configuration, live Firebase data/rules, external service behavior, and deployed runtime behavior were not available for verification.

## Severity summary

| Severity | Count | Meaning |
|---|---:|---|
| Critical | 0 | No confirmed issue meeting this threshold in the inspected repository. |
| High | 1 | Affects security boundaries or the reliability of important existing workflows. |
| Medium | 5 | Material workflow, data-integrity, or operational gaps. |
| Low | 3 | Maintainability, documentation, or coverage limitations. |

## Findings

### High

#### H-01 — Firebase client SDK is used inside Next.js Server Actions without a server identity bridge

- **Affected files:** `src/lib/firebaseService/storage.ts:1-31`, `src/lib/firebaseService/forms.ts:1-20,34-157`, `src/lib/invoices.ts:1-22`, `src/lib/vendor-payments.ts:1-16`, `src/lib/firebase.ts:31-48`, `storage.rules:13-14`, `firestore.rules:262-263`.
- **Current status:** These modules declare `'use server'` but import the Firebase browser SDK and the shared client `db`/`storage` instances. Next.js invokes the exported functions on the server; the Firebase Auth state established in the user's browser is not automatically transferred to those SDK instances. The checked-in Firestore/Storage rules require an active admin for these legacy collections and storage writes.
- **Evidence and impact:** Form create/update/read, invoice reads/writes, vendor payment operations, and file uploads/deletes are implemented as Server Actions but do not verify a Firebase ID token or initialize an authenticated server identity. Under the checked-in rules, these requests are expected to be unauthenticated and denied; if rules are loosened to make them work, the actions have no application-level authorization checks of their own. `uploadFile` also accepts a caller-provided storage path, so it must not be treated as a trusted privileged server operation.
- **Recommended correction:** Choose one consistent boundary: call the Firebase client SDK from authenticated client code and retain strict Firestore/Storage rules, or replace these actions with a server API that verifies the Firebase ID token, checks role/ownership and validates every input before using a server credential. Add explicit tests for both allowed and denied users before changing rules.

### Medium

#### M-01 — Engagement “Documents” setup entries are metadata, not uploaded files

- **Affected files:** `src/app/crm/engagements/page.tsx:119,150`, `src/lib/auditx-crm.ts:60-66`, `src/app/crm/engagements/[id]/page.tsx:127-130`.
- **Current status:** The setup wizard adds title/category entries with empty `fileName` and `fileUrl`; the page copy describes these as planning references. The engagement detail page renders those references alongside actual evidence documents, which are stored separately by `engagement-workspace.ts`.
- **Evidence and impact:** Users can see a document entry without an associated file. This is not a secure document-upload workflow and can cause staff to treat a reference as evidence that a file is present.
- **Recommended correction:** Make the state explicit in the data model and UI (for example, “reference only” versus “file attached”), or implement a protected upload/download lifecycle with engagement-level authorization, file-type/size checks, retention/deletion behavior, and audit events. Avoid presenting an empty reference as uploaded evidence.

#### M-02 — HRM and task-history dashboards report sample-only task history

- **Affected files:** `src/app/hrm/dashboard/page.tsx:14-18`, `src/app/crm/task-dashboard/page.tsx:18,25-27`, `src/lib/task-samples.ts:86-96`.
- **Current status:** Both dashboards read `CRM_DemoTaskHistory`. The importer writes fictional historical snapshots there. Actual current task work is stored under `CRM_Engagements/{engagementId}/work/tasks`.
- **Evidence and impact:** The charts and “Recent history”/HRM task counts do not reflect live task creation, assignment, status changes, or completion. Without sample data the dashboards are empty; after sample data is loaded, they show the demo snapshots rather than the current task records.
- **Recommended correction:** Derive current work views from engagement task records and record durable task-change events for history. Label synthetic history as demo-only and keep it separate from operational metrics.

#### M-03 — Client deletion can leave dangling engagement and accounting references

- **Affected files:** `src/app/crm/clients/page.tsx:56-57,76`, `src/lib/auditx-crm.ts:237-250`, `src/lib/auditx-crm.ts:68-100`, `src/lib/task-samples.ts:115-121`.
- **Current status:** Client deletion removes the client document and its KYC chunks. Engagements and ERP transactions store client IDs and copied client names; the delete path does not search for or block dependent records.
- **Evidence and impact:** An engagement can continue to point at a deleted client, and financial records may retain an orphaned customer ID. Firestore does not enforce relational foreign keys or automatically cascade subcollections.
- **Recommended correction:** Prefer archive/deactivate for referenced clients. If hard delete is required, check all dependent engagement and ERP records transactionally or through a controlled backend workflow; define how historical audit and accounting records retain a client snapshot.

#### M-04 — Six-month demo loading can become partially complete and then refuse recovery

- **Affected files:** `src/lib/task-samples.ts:18-58,63-125,126-140`.
- **Current status:** The loader commits the sample portfolio and marker before later engagement status updates, ledger-related data steps, and procedure/document work are all complete. A later exception can leave partial demo state while the marker makes subsequent runs skip or report that data is already loaded.
- **Evidence and impact:** The repeated-load guard prevents duplicates, but it is not a resumable import protocol. A transient failure can leave a dashboard with incomplete or inconsistent sample relationships that cannot be repaired by retrying the same button.
- **Recommended correction:** Track import state by version and phase, make each phase idempotent, and mark the fixture complete only after required phases succeed. Add a safe recovery/reset workflow restricted to the demo project.

#### M-05 — The legacy business-management application and the audit product share one schema and rule surface

- **Affected files:** `firestore.rules:85-127,232-264`, `src/lib/auditx-crm.ts:132-169`, `src/lib/erp-ledger.ts`, `src/lib/invoices.ts`, `src/lib/orders.ts`, `src/lib/vendors.ts`.
- **Current status:** Existing collections for users, services, orders, invoices, and vendors coexist with CRM and ERP collections. CRM-specific rules are explicit; many other collections fall through to the broad admin-only catch-all.
- **Evidence and impact:** This makes least-privilege behavior hard to reason about across features and means a new collection silently inherits admin-only behavior. It also couples audit-workflow authorization to legacy admin identity and complicates independent deployment, test fixtures, and data-retention policies.
- **Recommended correction:** Document collection ownership and data classification, define explicit per-collection rules (including intended admin-only collections), and consider separating the audit product's Firebase project or at least its rule/test suites before production use.

### Low

#### L-01 — No mobile application source is present in this repository

- **Affected files:** Repository structure; `README.md:20`.
- **Current status:** The checked-in application is a Next.js web app. No iOS, Android, React Native, Flutter, or other mobile project tree was found.
- **Evidence and impact:** Mobile-specific workflows, native storage permissions, offline behavior, and mobile authentication cannot be audited or changed from this checkout.
- **Recommended correction:** Identify and audit the mobile repository separately; document shared API/schema contracts between web and mobile.

#### L-02 — No automated test command or browser-level suite is configured

- **Affected files:** `package.json:5-14`, `scripts/check-local.cjs`, `scripts/check-routes.cjs`.
- **Current status:** `package.json` has build, lint, and typecheck scripts but no `test` script. The repository includes a substantial emulator-based integration script and a route smoke script, but neither is wired into package scripts; the route script assumes a running server on port 3006.
- **Evidence and impact:** Static coverage does not demonstrate that the main UI flows work in a browser, at mobile widths, or for distinct roles. The local check script covers important Firestore authorization and ledger cases, but depends on manually configured emulator state.
- **Recommended correction:** Add documented, repeatable CI commands and browser tests for login, client/engagement CRUD, role restrictions, task assignment/dependencies, document lifecycle, and ERP posting. Keep emulator tests isolated from configured projects.

#### L-03 — Repository has duplicate root-level and `src/` application trees

- **Affected files:** Root `app/`, `apps/`, `components/`, `lib/`, `invoices/`, `orders/`, `vendors/`, `services-list/`; corresponding `src/app/`, `src/components/`, and `src/lib/` paths.
- **Current status:** The active Next.js configuration and TypeScript alias point to the `src/` implementation, while many similarly named root paths remain in the checkout.
- **Evidence and impact:** A future contributor can edit a stale duplicate and see no change in the running app, or update one copy but not the other. The duplicates also obscure which implementation is authoritative.
- **Recommended correction:** Confirm which root copies are required for compatibility, then document or remove obsolete duplicates in a separately approved cleanup. Do not delete files as part of this audit.

## Architecture and implementation inventory

- **Frontend:** Next.js 15.5.9, React 18, TypeScript, Tailwind CSS, Radix-based UI components, and Recharts. Primary routes are in `src/app`; NAD AuditX areas include `/crm`, `/erp`, and `/hrm`.
- **Backend/API:** No `src/app/api` route tree or dedicated backend service was found. Most feature logic executes in the browser through Firebase's client SDK; some older functions are marked as Server Actions, covered by H-01.
- **Persistence:** Firestore collections are used for CRM, ERP, HRM/demo history, and legacy application data. Firestore indexes are checked in. No schema migration tool or versioned migration directory was found; sample fixtures are data loaders, not migrations.
- **Authentication and authorization:** Firebase Authentication plus a `Users/{uid}` profile. CRM also supports role documents and engagement access records. Firestore rules provide the actual data boundary; the UI additionally hides or disables operations. Production claims, deployed rules, account setup, and sign-in configuration were not accessible in this repository audit.
- **File handling:** Audit evidence and KYC uploads are split into Firestore byte chunks; employee profile photos are base64 WebP fields. Engagement setup references do not attach files (M-01). Storage rules are admin-only except for public catalogue reads.
- **Business logic:** Audit work, procedure states, dependencies, event history, and sign-off checks are implemented in `src/lib/engagement-workspace.ts` and `firestore.rules`. ERP posting/ledger logic is primarily in `src/lib/erp-ledger.ts`. These critical invariants need emulator and role-based test coverage.
- **Dependencies:** Lockfile and manifest are present. No install or live vulnerability scan was performed; therefore this report makes no claim about current CVEs. Dependency freshness and deployed runtime compatibility remain unverified.
- **Hardcoded/demo data:** Fictional portfolio and six-month sample generators are present in `src/lib/task-samples.ts`; the sample generator is limited by configured Firebase project ID. Demo data should remain segregated from production and clearly labeled in dashboards.
- **Secrets/client data:** No live environment files were opened and no credentials or client records are reproduced here. `.env.example` and README contain configuration guidance and a disposable emulator account; treat those as local-test material, never production credentials.

## Phased remediation plan

### Phase 1 — Confirm deployment boundaries and protect existing data

1. Verify the deployed Firebase project, deployed Firestore/Storage rules, Firebase Authentication providers, and intended admin/operator roles in a controlled environment.
2. Rework the legacy Server Action/Firebase boundary in H-01. Keep existing rules strict until authenticated flows are proven.
3. Keep demo loaders restricted to an isolated demo/emulator project; validate rollback and recovery for interrupted fixture loads.

### Phase 2 — Close data integrity and document lifecycle gaps

1. Define client retention/deletion behavior and resolve dangling engagement/ERP references (M-03).
2. Implement explicit attachment state and a least-privilege evidence workflow for engagement and KYC documents (M-01).
3. Version and make sample imports resumable/idempotent (M-04).

### Phase 3 — Make reporting reflect operational data

1. Replace sample-only HRM/task-history metrics with current task records and durable real activity history (M-02).
2. Define reconciled data relationships for clients, engagements, employees, teams, invoices, and journals; validate references in domain services or a trusted backend.
3. Separate or explicitly document legacy versus NAD AuditX collection ownership and authorization (M-05).

### Phase 4 — Establish repeatable QA and repository ownership

1. Turn the existing emulator script into a documented test command and add role-based browser tests for primary flows (L-02).
2. Add CI checks for typecheck, lint, build, Firestore rules, and key workflow tests.
3. Document authoritative source directories; plan any duplicate-file cleanup separately (L-03). Audit the mobile app repository separately (L-01).

## Audit limitations

This was a static, read-only repository audit. I did not install packages, execute the application, run tests, connect to Firebase, inspect production records, or verify deployed hosting/rules. The integration script was inspected but not executed. Findings that depend on a live deployment, provider configuration, or client-specific data must be confirmed in an isolated authorized environment before remediation.

**Implementation status:** No remediation has been applied. The report is ready for review; implementation should wait for your approval.
