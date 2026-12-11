# Recommended technology structure for NAD AuditX

**Prepared:** 10 December 2026  
**Basis:** Supplied technology reference image and repository inspection recorded in `TECH_STACK.md`. This is an architecture recommendation, not a claim that target components are already implemented.

## Recommendation

Keep the existing Next.js web application as the web product and build the separate Flutter client in `apps/mobile`. First harden the shared data and service boundary; do not start by replacing Firestore with PostgreSQL or rewriting the web UI. The Flutter client is currently a foundation screen only; the repository still has Firebase client calls throughout web feature code and no dedicated API service.

For the current stage, use Firebase Authentication and Firestore behind explicit rules for both web and mobile. Move privileged operations, document analysis, and integrations behind a trusted Node.js/TypeScript service. Evaluate PostgreSQL after the canonical client, vendor, employee, and engagement relationships are agreed and the required reporting/query patterns are known.

## Reference image mapped to this project

| Component | Reference recommendation | NAD AuditX current state | Recommendation for NAD AuditX |
|---|---|---|---|
| AI development | OpenAI Codex | Codex is being used to inspect and develop this repository | Continue using Codex with reviewable branches and documented changes. |
| Web application | React / Next.js | Next.js 15 App Router, React 18, TypeScript | Keep the current web application. Consolidate work on the active `src/` tree before considering a rewrite. |
| Mobile application | Flutter | A separate Flutter foundation exists at `apps/mobile`; operational workflows are not connected | Continue with Flutter for iOS/Android. Define and implement shared API and identity contracts before connecting audit records. |
| iOS build and testing | Apple Xcode | No iOS project exists here | Use Xcode for Flutter iOS builds, signing, simulator tests, and release validation when mobile work begins. |
| Android build and testing | Android Studio | No Android project exists here | Use Android Studio for Flutter Android builds, emulator tests, signing, and release validation when mobile work begins. |
| Backend | Node.js / NestJS | Firebase client SDK is used directly in most features; no API route tree or separate backend service was found | Start with a small Node.js/TypeScript service using Next.js Route Handlers or Firebase Functions for trusted operations. Adopt NestJS if the service becomes a larger independently deployed domain API. |
| Database | PostgreSQL | Cloud Firestore is the configured database; there is no SQL database | Keep Firestore for the current application while integrity and access gaps are addressed. Assess PostgreSQL as a planned data-platform decision; do not dual-write or migrate without a reviewed mapping and rollback plan. |
| Database management | Supabase / DBeaver | Firebase project/emulators and Firestore tools are configured; no Postgres setup is present | Use Firebase Console and Firestore Emulator Suite for the current database. If PostgreSQL is selected later, choose one managed host (Supabase is one option) and use DBeaver as an optional SQL client, not as a database. |
| AI document analysis | Python / OpenAI API | Genkit with Google AI/Gemini is present; no Python analysis service or OpenAI API integration was found | Keep AI behind a server-side provider interface. Evaluate OpenAI and current Gemini flows on representative audit documents before selecting a model; never put provider keys in browser/mobile code. Python is optional and should be added only if document-processing libraries justify a separate worker. |
| Source control | GitHub | Local `Development` branch exists; publishing to GitHub is pending authentication | Use GitHub for remote branches, protected reviews, CI, and release tags after repository access is available. Keep secrets out of commits. |
| UI/UX | Figma | Figma has been used for an ERD board; application design files are not confirmed here | Use Figma for shared web/mobile flows, tokens, and reviewable specs. Keep implementation source of truth in the code repository. |
| API testing | Postman | No first-party API surface was found | Add Postman collections when backend endpoints exist. Until then, test Firestore rules and service behavior with the emulator and automated integration checks. |

## Target architecture

```mermaid
flowchart LR
  Web[Next.js web app] --> Auth[Firebase Authentication]
  Mobile[Flutter iOS and Android] --> Auth
  Web --> API[Node.js TypeScript service]
  Mobile --> API
  API --> Store[(Current: Cloud Firestore)]
  Web -. limited rule-protected reads and writes .-> Store
  Mobile -. limited rule-protected reads and writes .-> Store
  API --> AI[AI provider adapter: Gemini or OpenAI]
  API --> Files[Protected document storage]
  CI[GitHub CI] --> Web
  CI --> Mobile
```

The web and mobile clients should authenticate with the same identity service and call trusted server operations for ledger posting, cross-record migrations, document analysis, and privileged administration. Keep simple user-scoped reads/writes client-side only where Firestore rules can enforce ownership and role checks. Avoid treating hidden buttons or client-side role checks as authorization.

## Adoption sequence

1. **Stabilize the current stack:** identify the authoritative `src/` implementation, separate demo data from operational data, and establish emulator-based CI. Do not add a second database in this step.
2. **Define canonical records:** decide stable IDs and ownership for clients, vendors, employees, teams, engagements, tasks, and accounting sources. Produce approved field mappings and a backup/recovery procedure before writing migrations.
3. **Add the trusted service boundary:** implement and test server-side authorization for privileged workflows and AI calls. Keep secrets server-side and log auditable actions without storing unnecessary document content.
4. **Build mobile as a separate Flutter client:** start with login, assigned engagements, task updates, and evidence capture. Confirm offline, upload, device-storage, and role behavior before broadening scope.
5. **Evaluate the database against real requirements:** compare Firestore with PostgreSQL using reporting, consistency, audit retention, query, security, operating, and migration needs. If PostgreSQL is selected, stage an export, mapping, backfill, reconciliation, cutover, and rollback plan before production writes.
6. **Strengthen delivery:** publish the Development branch to GitHub, add CI for web and mobile, run emulator/integration checks, use Postman for service endpoints, and validate releases in Xcode and Android Studio.

## Decisions and boundaries

- **No immediate framework or database rewrite is recommended.** The existing Next.js/Firebase web app is the only implemented product in this checkout.
- **Flutter is scaffolded but not connected to services.** Mobile-specific workflows and credentials still need separate setup.
- **PostgreSQL and Supabase are evaluation options.** Their introduction would require a designed migration, not just a dependency or configuration change.
- **Use one AI provider abstraction.** Provider choice should follow security, accuracy, cost, latency, and auditability evaluation on NAD document examples.
- **Migration preparation remains distinct from migration execution.** The current `scripts/migrations/relationship-preflight.mjs` is read-only; no data-changing migration or development-database test has been completed.
