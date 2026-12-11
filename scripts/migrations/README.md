# Relationship migration preparation

These artifacts support the Phase 02 relationship remediation. `relationship-preflight.mjs` reads a local, sanitized JSON snapshot and reports aggregate counts only. `001-backfill-relationship-references.mjs` is an idempotent, emulator-only backfill for unambiguous customer-source fields and reciprocal invoice/order links. It defaults to dry-run and refuses to run unless the Firestore emulator host and project ID exactly match the isolated `demo-auditx` target.

## Snapshot preflight

Provide a local JSON file with this shape:

```json
{
  "documents": [
    { "path": "CRM_Clients/client-id", "data": { "status": "Active" } },
    { "path": "CRM_Engagements/engagement-id", "data": { "clientId": "client-id" } },
    { "path": "CRM_Engagements/engagement-id/work/tasks", "data": { "items": {}, "states": {} } }
  ]
}
```

Document paths must include collection and document ID; nested documents use their full Firestore path. The preflight uses IDs in memory but reports counts only, never document IDs, names, emails, amounts, or field contents. Do not commit snapshots or reports that contain sensitive data. This tool has not been run against a real or exported database.

```sh
node scripts/migrations/relationship-preflight.mjs --input /path/to/sanitized-snapshot.json
```

Add `--output /path/to/report.json` to save the aggregate report. The input is read-only.

## Emulator migration workflow

Install Java 21+ and Firebase CLI. The migration test uses the isolated `demo-auditx` project ID and Firestore emulator port `9288`, separate from the application emulator; migration scripts reject hosted Firebase targets.

```sh
npm run test:migrations
```

The test seeds synthetic customers, transactions, invoices, and orders; verifies dry-run counts; applies the backfill; verifies idempotence and that ambiguous, dangling, and conflicting references remain untouched; then deletes its synthetic fixtures. It does not inspect or modify a hosted database.

To plan or apply against other emulator fixtures, start the local emulator with `firebase emulators:exec` and run `npm run migration:relationships:plan` or `npm run migration:relationships:apply` inside its command. `--apply` requires `GCLOUD_PROJECT=demo-auditx` and a loopback Firestore emulator host; hosted targets are rejected.

## Relationship migration sequence

| ID | Scope | Preparation / status |
|---|---|---|
| 001 | Customer source and legacy invoice/order links | Implemented and emulator-tested. Adds a typed source only when `customerId` exists in exactly one customer collection; repairs only a missing reciprocal invoice/order field when the linked document exists and the relationship is unambiguous. |
| 002 | Supplier identity | Requires an explicit vendor-ID crosswalk; display names are not used to infer identity. |
| 003 | Employee/Auth UID and team membership | Requires an approved account/employee and roster mapping. |
| 004 | Task assignees, teams, and dependencies | Dangling references need an explicit remediation per item; the migration does not remove or reassign work. |
| 005 | Client retention | Prefer archive for clients with history; no automatic deletion or restore is attempted. |
| 006 | Journal source typing | Existing `sourceType` plus `sourceId` need reviewed source mappings before any field backfill. |

The tested migration is for the emulator only, not a production rollout. Any production migration requires an approved ID crosswalk where needed, a backup/export checkpoint, a read-only plan against an approved development dataset, and a tested rollback procedure. No hosted database was accessed for Phase 02.
