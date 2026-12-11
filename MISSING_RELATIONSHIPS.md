# Existing Data Model — Missing and Weak Relationships

**Phase:** 02.3 — Identify missing relationships  
**Reviewed:** 10 December 2026  
**Method:** Static review of `firestore-schema.json`, `EXISTING_ERD.md`, Firestore rules, TypeScript types, and write/query paths. No Firestore documents were read or changed.

## Summary

Firestore does not enforce foreign keys. Some important links are checked in application transactions, but other links are duplicated as strings, names, embedded arrays, or polymorphic IDs. The gaps below are cases where a record can be orphaned, identity is ambiguous, or the relationship is difficult to validate and maintain. They are not proof that current production data is corrupt.

## Findings

### MR-01 — A sales customer ID can refer to two different customer collections

- **Severity:** High
- **Entities:** `ERP_Customers`, `CRM_Clients`, `ERP_Transactions`
- **Evidence:** `src/components/erp/sales-workspace.tsx:111-121` loads both customer collections and maps each document ID to the same `Customer.id` property. `src/lib/erp-ledger.ts` and sales flows persist only `customerId` on transaction records.
- **Gap:** `ERP_Transactions.customerId` has no source discriminator. The same ID value is therefore not self-describing; a later reader cannot reliably know which customer collection owns it. Display-name deduplication is not a stable identity link.
- **Correction:** Select a canonical customer master, or store a typed reference such as `{ customerType, customerId }`. Define a controlled migration/merge policy before consolidating existing customer records.

### MR-02 — Vendor identity is split between authenticated users and a separate vendor collection

- **Severity:** High
- **Entities:** `Users`, `vendors`, `services`, `orders`, `vendorPayments`
- **Evidence:** Service assignment resolves `service.vendorId` against `Users` in `src/lib/services.ts:125-126`; order flows use vendor user IDs in `src/lib/orders.ts` and vendor pages. Separately, `src/lib/vendors.ts:13-27,61-84` independently creates, edits, and deletes records in `vendors`.
- **Gap:** There is no stable relationship from a `vendors` profile to its `Users` authentication account. Operational services/orders and the separate vendor directory can represent the same supplier with different document IDs or drifted attributes. Whether these are distinct concepts is undocumented.
- **Correction:** Decide whether `vendors` is a supplier master or an account/profile projection. If it is the same supplier, establish a canonical supplier ID and an explicit link to Auth UID; make all service, order, and payment references use that canonical ID. If it is a separate supplier type, rename/document the distinction.

### MR-03 — Purchase transactions identify vendors by display text, not a vendor relationship

- **Severity:** Medium
- **Entities:** `Users` / vendor master, `ERP_Transactions`
- **Evidence:** Purchase entry in `src/components/erp/erp-workspace.tsx` saves the supplier as `contact`; `src/lib/erp-ledger.ts:339-345` validates bill payment against the same `contact` string.
- **Gap:** Bills and vendor payments do not consistently store a `vendorId`. Text changes, spelling variants, or two vendors with the same name can split balances and make it hard to trace purchasing records to a supplier profile.
- **Correction:** Add a stable `vendorId` and source/type field to vendor-related ERP transactions. Keep the contact name as a historical display snapshot; resolve and validate the ID when creating or applying a payment.

### MR-04 — HR employee records are not linked to login identities

- **Severity:** Medium
- **Entities:** `Users`, `CRM_TaskPeople`, `CRM_EngagementAccess`
- **Evidence:** `CRM_TaskPeople` stores employee name/email/profile data (Firestore schema and `firestore.rules:106-114`); permissions are assigned separately by Auth UID through `CRM_EngagementAccess/{userId}` (`firestore.rules:95-103`). The employee records have no `userId` field in the allowed shape.
- **Gap:** An employee assigned to an audit task is not necessarily linked to an authenticated application account. Name/email are not a safe identity key; deactivation, permission removal, and assignment history cannot reliably follow the same person across both models.
- **Correction:** Add an optional, unique Auth UID reference from employee profiles to `Users/{uid}` after account provisioning, and define how non-login contractors are represented. Use stable employee IDs for task assignments and retain names only as display snapshots.

### MR-05 — Team membership is represented in three independently editable places

- **Severity:** Medium
- **Entities:** `CRM_Teams`, `CRM_TaskPeople`, `CRM_Engagements`
- **Evidence:** People store `teamId`; teams store `members[]`; engagements store `teamId`, `teamMembers[]`, and manager display name. The engagement wizard reconciles both team membership sources in `src/app/crm/engagements/page.tsx:105-118`; rules allow engagement team allocation but do not validate each member reference (`firestore.rules:155-160`).
- **Gap:** Membership can disagree between the employee's team, the team's member array, and the engagement's snapshot. The code also accepts a person match by ID or name in some display paths, and the manager is represented as a name rather than a stable reference.
- **Correction:** Make one team-membership source authoritative. Use stable person IDs (and, where available, Auth UIDs); treat engagement allocation as an explicit assignment snapshot with a validated roster and manager ID.

### MR-06 — Task assignments and dependencies are embedded references with incomplete integrity enforcement

- **Severity:** Medium
- **Entities:** `CRM_Engagements/{id}/work/tasks`, `CRM_TaskPeople`, `CRM_Teams`
- **Evidence:** Task items are embedded in the `items` map in `src/lib/engagement-workspace.ts:7-8,75-119`; assignee/team/dependency are string IDs. `src/app/crm/task-manager/page.tsx` prevents deleting people with visible current assignments, but this is a UI check. Firestore rules validate task state transitions and unresolved dependencies (`firestore.rules:193-203`), but do not validate that `personId` or `teamId` points to an active person/team. Initial `Open` task state does not require a dependency to exist.
- **Gap:** Direct writes or concurrent employee/team changes can leave orphaned or inactive assignees, nonexistent dependencies, or stale dependency links. The graph is harder to query and enforce while tasks are values nested in a map.
- **Correction:** Validate assignee, team, and dependency IDs in a trusted write path/rules. Prevent deactivation/deletion while references remain, or reassign them transactionally. Consider individual task documents if task volume and query needs grow.

### MR-07 — Legacy invoice/order links are duplicated and not committed atomically

- **Severity:** Medium
- **Entities:** `orders`, `invoices`
- **Evidence:** `src/lib/invoices.ts:176-200` creates an invoice and then separately updates the order's `invoiceId`; `getOrdersForInvoice` uses both the invoice's `orderId` and the reverse `orders.invoiceId` (`src/lib/invoices.ts:114-138`). `deleteOrder` removes an order without cleaning or blocking its invoice reference (`src/lib/orders.ts:337-375`).
- **Gap:** The two references can disagree if the second write fails or an order is deleted. `createOrder` is explicitly unimplemented (`src/lib/orders.ts:281-284`), leaving new relationship creation incomplete.
- **Correction:** Define the supported cardinality (one order per invoice or multiple orders per invoice). Keep one canonical link or update both sides in a Firestore transaction; prevent deletion of referenced orders or archive them with invoice snapshots.

### MR-08 — Journal source IDs are polymorphic without a typed source reference

- **Severity:** Medium
- **Entities:** `ERP_Journals`, `ERP_Transactions`, `ERP_BankAccounts`
- **Evidence:** Transaction posting writes journal `sourceId` as the transaction document ID (`src/lib/erp-ledger.ts:315-320`). Bank-account opening-balance posting uses the bank account ID for the same `sourceId` field (`src/lib/erp-ledger.ts:581-588`). The schema stores `sourceType` and `sourceId` as unrelated strings.
- **Gap:** A journal's `sourceId` can point to different collections depending on `sourceType`. The database shape has no explicit typed reference, and consumers must infer the target from a string label. Journal/account transaction writers enforce some invariants, but a root-level rule allows active admins to write these collections without schema-specific checks.
- **Correction:** Define an allowed source-type enum and corresponding target collection/type contract; validate that pair in a trusted ledger service and audit it in rules where feasible. Preserve the source document instead of deleting it after posting.

### MR-09 — Client deletion can leave engagement and accounting references behind

- **Severity:** Medium
- **Entities:** `CRM_Clients`, `CRM_Engagements`, `ERP_Transactions`
- **Evidence:** The client delete path in `src/lib/auditx-crm.ts:237-249` removes the client and its KYC chunks. Engagement records store a client reference, and ERP sales records can store a customer ID that may be the client document ID.
- **Gap:** The delete path does not check or clean linked engagements or ERP transactions. Those records can retain a client ID that no longer resolves; this also removes the master record needed to interpret historical work.
- **Correction:** Prefer archive/inactive status for clients with history. If hard deletion is required, block it while references exist or run a deliberate transactional cleanup that preserves required engagement and financial snapshots.

## Relationships with useful application-level checks already present

- Chart-of-account parent IDs are checked for existence/cycles during account save; posted ledger accounts are read and required to be active in `src/lib/erp-ledger.ts:225-232`.
- Bank account creation creates the bank record and linked ledger account in one transaction (`src/lib/erp-ledger.ts:553-579`).
- ERP payment allocations load invoice documents transactionally, validate customer ID and open balance, and update paid amounts in the same transaction (`src/lib/erp-ledger.ts:397-420`).
- Client KYC metadata stores attachment IDs and the client delete/save path removes referenced KYC chunks (`src/lib/auditx-crm.ts:183-224,237-249`).

These checks reduce risk but are service-layer conventions, not Firestore foreign-key constraints. Deployed rules and production records were not queried.

## Suggested relationship remediation order

1. Decide canonical CRM/ERP customer and vendor identities, including account/profile links (MR-01 to MR-04).
2. Add safeguards for client, person, team, and order deletion/deactivation while references remain (MR-05 to MR-07, MR-09).
3. Define typed and validated references for purchasing transactions and journal sources (MR-03, MR-08).
4. Add emulator tests for dangling IDs, duplicate/colliding IDs, mismatched source types, missing task dependencies, and concurrent deletion/update.

No schema, security rules, code, or database records were changed for this analysis.
