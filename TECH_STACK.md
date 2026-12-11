# NAD AuditX — Actual Technical Stack

**Reviewed:** 10 December 2026  
**Source:** Repository manifests, configuration, and source tree in this project copy. This documents what is present; it does not certify a deployed environment.

## Summary

NAD AuditX is a **Next.js web application** using React and TypeScript, with a separate Flutter mobile client foundation under `apps/mobile`. The mobile foundation is not connected to authentication or operational data. The web application uses Firebase Authentication and the Firebase client SDK for Firestore and Storage. Firebase App Hosting configuration is present. There is no standalone API service, relational database, or data-changing migration framework in this repository.

## Technologies found

| Area | Actual implementation |
|---|---|
| Language | TypeScript, with JavaScript configuration and helper scripts |
| Web framework | Next.js `15.5.9`, App Router (`src/app`) |
| UI runtime | React / React DOM `18.3.x` |
| Styling | Tailwind CSS `3.4.x`, CSS variables and `src/app/globals.css` |
| UI components | Radix UI primitives, local components under `src/components/ui`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| Charts and interaction | Recharts `2.15.x`, dnd-kit `6.x/10.x` |
| Forms and validation | React Hook Form `7.71.x`, `@hookform/resolvers`, Zod `3.24.x` |
| Dates | date-fns `3.6.x` |
| Backend/data services | Firebase JavaScript SDK `11.9.x`: Authentication, Cloud Firestore, Cloud Storage, local emulators |
| AI libraries | Genkit `1.14.x`, Google AI plugin `1.14.x`; `src/ai/genkit.ts` configures Gemini 2.5 Flash |
| Build/deployment configuration | Firebase App Hosting (`apphosting.yaml`, `firebase.json`); hosting backend region configured as `us-central1` |
| Mobile client | Flutter project foundation in `apps/mobile`; no Firebase configuration or platform release setup yet |
| Current shell runtime | Node.js `v24.22.3` in the inspected environment; `.nvmrc` now pins the web development/CI runtime to Node.js 24 |

Versions above are read from the manifest's declared ranges unless an exact version is shown. The lockfile contains resolved package versions. No dependency install or live CVE scan was performed during this identification step.

## Application layout

- `src/app/` contains the Next.js routes. Current product areas include `/crm`, `/erp`, `/hrm`, and older routes for orders, invoices, vendors, services, and form building.
- `src/components/` contains shared shell, feature, ERP, and UI components.
- `src/context/` contains client-side authentication, language, and theme contexts.
- `src/lib/` contains Firebase initialization and most feature/data-access logic.
- `src/ai/` contains Genkit initialization and AI-related form code.
- `apps/mobile/` contains the initial Flutter app shell; operational mobile flows are not connected.
- Root-level `app/`, `apps/`, `components/`, `lib/`, `orders/`, `invoices/`, and `vendors/` duplicates also exist. The active TypeScript alias `@/*` maps to `src/*`; the root duplicates create source-of-truth ambiguity.

## Data and security model

- **Database:** Cloud Firestore document database; no SQL database or ORM found.
- **Identity:** Firebase Authentication, with user profile/role data in Firestore `Users/{uid}` records.
- **Authorization:** Firestore rules in `firestore.rules`; Storage rules in `storage.rules`. CRM uses `CRM_*` collections, engagement subcollections for work/events/attachments, and ERP uses `ERP_*` collections. Legacy collections remain in the same Firebase database.
- **Files:** Firebase Storage is present for legacy catalogue media. Audit evidence and some client KYC files are represented as Firestore byte chunks; employee portraits are stored as WebP data URLs in staff records.
- **Relationships:** References are Firestore document IDs and copied display values. Firestore does not enforce relational foreign keys; application logic must preserve referential integrity.
- **Migrations:** No migration tooling or ordered schema migration set found. Sample-data utilities are demo fixture loaders and should not be used as production migrations.

## API and hosting model

- No `src/app/api` route directory or separate API server was found.
- Most NAD AuditX feature reads and writes call Firebase directly from browser code.
- Some older modules use Next.js `'use server'` exports but import the Firebase client SDK; see finding H-01 in `PROJECT_AUDIT.md`.
- Firebase App Hosting config is present, but the actual deployed project, region, environment variables, and production rule versions were not inspected.

## Test and tooling setup

- Root manifest scripts: `dev`, `dev:local`, `dev:lan`, `build`, `start`, `lint`, and `typecheck`. `.github/workflows/ci.yml` adds web typecheck/build and mobile format/analyze checks.
- Firebase emulator configuration: Auth port `9099`, Firestore `8188`, Storage `9199`.
- `scripts/check-local.cjs` is an emulator-oriented integration check; `scripts/check-routes.cjs` is a running-server route check. There is no `test` script or browser automation suite in `package.json`.
- The script named `lint` invokes `next lint`; this audit only records the configured command and does not verify it by execution.

## Mobile application status

An initial Flutter app shell is present under `apps/mobile`. It is not connected to authentication, API services, Firestore, or document uploads. iOS/Android platform projects, signing, Firebase setup, mobile workflows, and store release configuration still need to be generated and implemented.

## Phase 01 tracking

- **1-1 Backup existing project:** Complete. Full project copy is at `outputs/Neo-NAD CRM-10-12-2026`.
- **1-2 Create GitHub Development branch:** Complete. Remote [`Development`](https://github.com/NeoQatar/Mandoobak-Web/tree/Development) was created from current remote `main` commit `3483d936`. The local working branch points to an earlier ancestor and is two commits behind. No uncommitted project changes were pushed.
- **1-3 Identify actual technical stack:** Complete. This file records the repository stack and its limits.
