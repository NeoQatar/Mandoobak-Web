# Core audit workflow relationship comparison

**Reference:** User-provided core audit workflow diagram (`IMG_8091.jpg`).  
**Compared against:** Source-derived `firestore-schema.json`, `EXISTING_ERD.md`, application write paths, and `firestore.rules`.  
**Live database:** Not inspected. Firebase CLI authentication is still pending. No live database tables, collections, records, or rules were changed.

**Implementation update:** App-side workflow changes have been made in the Development working copy: milestones and relationship IDs are stored on the existing embedded work items; Manager Review is now an explicit engagement state and rule gate before partner sign-off. These source changes are not yet validated against or deployed to Firebase. The relational SQL schema remains untouched.

## Proposed logical relationships from the diagram

```mermaid
erDiagram
    CLIENT ||--o{ ENGAGEMENT : has
    ENGAGEMENT ||--o{ AUDIT_PROGRAM : contains
    AUDIT_PROGRAM ||--o{ AUDIT_PROCEDURE : defines
    ENGAGEMENT ||--o{ MILESTONE : schedules
    MILESTONE ||--o{ EMPLOYEE_TASK : groups
    AUDIT_PROCEDURE ||--o{ EMPLOYEE_TASK : is_worked_by
    AUDIT_PROCEDURE ||--o{ WORKING_PAPER : supported_by
    EMPLOYEE_TASK ||--o{ AUDIT_FINDING : may_raise
    ENGAGEMENT ||--o{ MANAGER_REVIEW : reviewed_in
    MANAGER_REVIEW ||--o{ PARTNER_SIGNOFF : must_precede
```

Implementation notes for this logical model:

- `employee_tasks.procedureId` should be optional when a task is administrative; audit execution tasks should link to an `audit_procedure`.
- A `working_paper` should identify its engagement and procedure; findings should identify their engagement and originating task, with optional procedure/working-paper references.
- A manager review is an explicit, recorded approval of the engagement's in-scope procedures, working papers, and findings. Partner sign-off must reference that approved review.
- If repeated manager reviews or partner sign-offs are allowed, retain each review/sign-off as an immutable record and identify the current accepted review; do not overwrite history.

## Current model comparison

| Diagram relationship or stage | Current repository implementation | Match |
|---|---|---|
| Client → Audit Engagement | `CRM_Engagements.clientId` points by convention to `CRM_Clients`; `clientName` is a snapshot. No database foreign key. | Partial |
| Engagement → Audit Program | Engagement stores `templateName` and a `procedurePlan` map copied from a template. `CRM_Templates` is a reusable setup template, not a program record owned by the engagement. | Partial |
| Audit Program → Audit Procedures | Procedures are keys in `CRM_Engagements/{id}/work/procedures`; `procedurePlan` contributes titles. They are nested in an engagement list, not child records of a program. | Partial |
| Engagement → Milestones | Engagement has its three target dates plus an editable `milestones` map with title, due date, and status. Still embedded rather than standalone milestone records. | Partial |
| Milestones → Employee Tasks | Task items can store `milestoneId`; application validation and Firestore rules verify it against the same engagement's milestones. | Partial |
| Audit Procedures ↔ Employee Tasks | Task items can store `procedureId`; application validation and Firestore rules verify the procedure belongs to the same engagement. | Partial |
| Audit Procedures → Working Papers | Workpaper/document items can store `procedureId`, validated against the engagement's procedure list. Attachments remain chunked under the engagement. | Partial |
| Employee Tasks → Audit Findings | Finding items can store `taskId`, validated against the same engagement's task list. | Partial |
| Working Papers + Findings → Manager Review | Engagement root now records reviewer UID/name, decision, notes, timestamp, and event ID. Approval is blocked until procedures, reports, queries, findings, and tasks meet completion gates; this is an embedded decision, not an immutable review collection. | Partial |
| Manager Review → Partner Sign-off | UI, client workflow function, and Firestore rules require an approved manager review and `Final Sign-off` status before partner close. | Implemented in source; deployment/runtime validation pending |
| Partner Sign-off record | `signedAt` and `signedBy` are stored on the engagement root; rule checks enforce allowed final sign-off permission and completion conditions. | Partial |

## Findings

The Firestore implementation now captures those cross-work links as IDs in engagement-scoped work items and records an engagement-level manager review. These remain embedded maps rather than normalized relational rows, and a single `managerReview` field is overwritten when a review is resubmitted, so immutable review history is still a gap. Runtime rule compilation and live behavior must be verified before deployment.

The proposal is relational and the application currently uses Firestore. The repository has no SQL Connect service/schema or connector, and the live SQL Connect/Cloud SQL catalog has not been queried. Therefore this is a mapping against the source-controlled implementation only; do not create, rename, or remove database tables until the live catalog is verified and the source-to-target mapping is approved.

## Change sequence after live inspection

1. Read the live database/service metadata and table/column/foreign-key catalog without reading client records.
2. Compare each target relationship above to existing PostgreSQL tables and constraints; record same-name/different-purpose tables and legacy equivalents.
3. Resolve stable ID mappings from current Firestore engagement/client/employee/task records only after an approved data-migration plan.
4. Add missing constraints and explicit manager-review/sign-off gates using additive migrations; preserve existing table names and data until a separately approved deprecation plan.
5. Validate the migration on a development copy and test that partner sign-off is impossible before manager review approval.
