# Proposed database architecture comparison

**Scope:** Compare the proposed business domains with the NAD AuditX data model present in this repository. This is a source-derived comparison of `firestore-schema.json`, `EXISTING_ERD.md`, application access paths, and Firestore rules. It is not a live export from a hosted database.

**Change boundary:** No database, collections, records, or rules were modified. Do not create, rename, or remove collections based on this document until the deployed database schema has been inspected and the mapping approved.

## Live database comparison status

The repository is configured for Cloud Firestore in Firebase project `mandoobak-web-test`; it contains no SQL Connect service configuration, GraphQL schema, connector definitions, or SQL migrations. The Firebase CLI database metadata request could not authenticate, and no SQL Connect/Cloud SQL catalog was queried. Therefore, this document compares against the source-controlled Firestore model only; it does **not** establish the live Cloud SQL table set or prove whether SQL Connect is already provisioned in Firebase. The table proposal must not be applied until that live catalog has been inspected.

The supplied Firebase SQL Connect reference describes a PostgreSQL-backed service whose database schema, SQL Connect GraphQL schema, and client connectors are separate layers. Accordingly, the proposed domain list is a logical model, not yet a deployable `schema.gql` file.

## Summary

The project currently uses Cloud Firestore, not a relational database. Several proposed entities already exist as collections, but many are represented as embedded arrays/maps or polymorphic transaction records rather than separate tables. Several proposed domains have no current collection. A literal table-for-collection conversion would therefore change both the storage model and application contracts.

| Proposed domain | Present repository model | Coverage | Main gap / decision before migration |
|---|---|---|---|
| Identity & Access | `Users`; Firebase Authentication identities; `CRM_Roles`; `CRM_EngagementAccess` | Partial | No distinct employee master or normalized role/permission/user-role join entities. `CRM_TaskPeople` is a separate task roster without an Auth UID link. Decide whether `users` and `employees` are separate principals/profiles and define stable UID mappings. |
| CRM & Client Management | `CRM_Clients`; `contacts[]` and `kycDocuments[]` embedded; KYC file chunks under client subcollections; `CRM_Templates` | Partial | No standalone `client_contacts`, `client_documents`, or `service_agreements` collections. Decide whether embedded contact/KYC data must be independently queried/versioned; templates are not signed agreements. |
| Audit & Assurance | `CRM_Engagements`; work-list subcollections; `procedurePlan` map; engagement events; attachment chunks | Partial | Procedures/findings/reviews are map entries in section documents, not independent records. Partner sign-off is `signedAt`/`signedBy` on the engagement; no separate `partner_signoffs` collection. `audit_programs`, `working_papers`, and `audit_reviews` are not standalone collections. |
| Task Management | Tasks are items in `CRM_Engagements/{id}/work/tasks`; assignee, dependency, and team are string fields; engagement target dates; `CRM_DemoTaskHistory` | Partial | No standalone `tasks`, `task_assignees`, `task_dependencies`, `milestones`, `task_comments`, or `timesheets`. Live items are embedded maps, so independent task queries and referential checks are limited. Demo history is synthetic reporting, not operational timesheets. |
| Document Management | Embedded client KYC metadata; engagement document work items; attachment bytes stored in Firestore chunks; legacy service/order document subcollections | Partial | No shared document registry, version history, or document ACL collection. Define canonical ownership, storage, version retention, and authorization before consolidating these different document types. |
| ERP & Finance | `ERP_Accounts`, `ERP_BankAccounts`, `ERP_Journals`, `ERP_Transactions`, sequences and period controls | Partial | `ERP_Transactions` is polymorphic and covers invoices, payments, expenses, purchase documents, and related records; journal lines are embedded. `payments`, `expenses`, and `purchase_orders` are not separate collections. Define transaction types, ledger posting invariants, and migration crosswalks before normalization. |
| AI & Compliance | Genkit setup in application source; CRM KYC templates and engagement findings | Mostly absent | No persisted `ai_analysis`, `compliance_checks`, `risk_assessments`, or `ai_review_records` collections are present in the schema inventory. Do not assume generated AI outputs are audit evidence until provenance, review status, retention, and access rules are designed. |
| System Administration | `CRM_Settings`, `CRM_Activity`, `CRM_SequenceHistory`, legacy `activityLogs`; Firebase security rules | Partial | No general notification collection or `system_settings` table with a single defined schema. `CRM_Activity` and legacy logs have separate models and access patterns. Decide the authoritative audit-log source and retention policy. |

## Existing structures that need special treatment

### Identity is split across Auth and Firestore

Firebase Authentication stores credentials and UID identity. `Users/{uid}` stores profile/status/type data. Engagement permissions use `CRM_EngagementAccess/{uid}` and `CRM_Roles/{roleId}`; legacy permissions can also be embedded on a user profile. `CRM_TaskPeople` represents task roster people but is not linked by an enforced UID. The proposed `users`, `employees`, `roles`, `permissions`, `user_roles`, and `role_permissions` should be treated as target logical entities until a UID and role crosswalk is defined.

### Engagement work is a nested aggregate

`CRM_Engagements/{engagementId}/work/{section}` holds `items` and `states` maps. This makes the engagement the write/security boundary, but means procedures, documents, queries, findings, tasks, and reports cannot be migrated by simply renaming section names. Each proposed normalized entity needs an immutable source key and an approved mapping back to its parent engagement.

### ERP uses typed behavior over a shared transaction collection

`ERP_Transactions.module` and `moduleSlug` distinguish business forms in one collection. `ERP_Journals.lines[]` stores line values inline, while `sourceId` can identify different source collections depending on `sourceType`. Before splitting into invoices, payments, expenses, or purchase orders, specify which fields are common, which are type-specific, whether IDs are preserved, and how journal links and historical display snapshots survive.

## Recommended target-model guardrails

1. Keep this proposed list as a logical domain model; do not treat it as an approved physical schema.
2. First obtain a schema-only inventory from the intended development database: collection/subcollection paths, indexes, rules, and field-shape counts. Do not export record values or client data.
3. Map every current collection and nested document to a target entity, including explicit `sourceCollection`, `sourceDocumentId`, and migration status for legacy records.
4. Resolve identity keys and polymorphic references before splitting collections: Auth UID, employee/person ID, client/customer ID, vendor ID, transaction type, journal source type, and document owner.
5. Design authorization and lifecycle semantics with each entity. In particular, decide sign-off immutability, audit-log append-only behavior, document version retention, soft deletion, and task dependency integrity.
6. Only after the inventory and mapping are reviewed should a target schema, migration plan, or backfill be proposed. Use an isolated development database and rollback plan before any hosted write.

## Verification limits

- The repository inventory states that `firestore-schema.json` was inferred from source, types, rules, and indexes; it contains no live database records.
- This document does not assert that the hosted database has exactly these collections or fields.
- No schema DDL, migration, collection creation/rename/deletion, or database write was performed.
