# NAD AuditX

## Architecture planning

- [Actual technical stack](TECH_STACK.md)
- [Recommended technology structure](RECOMMENDED_TECHNOLOGY_STRUCTURE.md)
- [Project technical audit](PROJECT_AUDIT.md)

## Run locally

Requirements: Node.js 24 with npm.

```sh
npm ci
npm run dev
```

Open [http://localhost:3006](http://localhost:3006). To access the dev server from a phone or another device on the same network, run `npm run dev:lan` and open `http://<computer-lan-ip>:3006` on that device.

## Firebase and local environment

The copied project does not include `.env.local`. Copy `.env.example` to `.env.local` and provide configuration for an isolated development Firebase project before running against Firebase. Do not copy production credentials into this project folder.

For emulator development, install Java 21+ and Firebase CLI, then start Auth, Firestore, and Storage with `firebase emulators:start --only auth,firestore,storage --config firebase.local.json --project demo-auditx`. The local config avoids starting Firebase Hosting's framework integration. Run the app with `pnpm run dev:local`, which enables emulator mode and polling for reliable route detection in this copied project. The app uses ports 9099, 8188, and 9199 and the local demo Firebase configuration.

The web dashboard remains the main implemented product. The Flutter client foundation is in this repository under `apps/mobile` and will use the shared service and identity contracts once those are implemented.

## Mobile client foundation

The Flutter iOS/Android client foundation is in [`apps/mobile`](apps/mobile/README.md). It is a separate app and is not yet connected to authentication or operational data. The repository pins Node.js 24 for the Next.js web application and runs web/mobile checks from `.github/workflows/ci.yml`.

## NAD AuditX CRM

The admin ERP sidebar contains **NAD AuditX – CRM** with these routes:

- `/crm/dashboard` — client and engagement summary, due dates, action items, and CRM activity.
- `/crm/clients` — client registration, KYC metadata and follow-up/status filters.
- `/crm/engagements` — engagement search/status management and a five-step setup flow for client, reporting period, team, milestones, and planning references.
- `/crm/settings` — firm profile, user directory, CRM roles, practice teams, engagement templates, KYC requirements, numbering sequences, and security policy values.

CRM records use the `CRM_*` Firestore collections and are admin-gated in the app. The reference app's client records were not copied. Credentials remain with Firebase Authentication; the CRM user screen reads user profiles and does not create accounts or manage passwords. The checked-in Storage rules allow unauthenticated file reads only for catalogue artwork in `news`, `services`, `departments`, and `banner`; other reads and writes require an authenticated active admin. Before enabling client document uploads, implement and verify least-privilege access for the assigned engagement team. Settings for idle lockout and two-factor authentication are saved policy values; enforcement still needs to be connected to authentication/session controls.

### Task manager

- `/crm/task-manager` — filter tasks by engagement, priority, and assignee; use the Board, List, and Gantt views; inspect dependencies and the task process history; manage people and teams; and add tasks with start/due dates, estimates, assignees, and dependencies.
- People can upload an optional profile photo in People. Images are resized to a small WebP before saving; the interface uses initials when no image is set.
- An admin can load a fictional sample portfolio in the local/demo Firebase project. It provides two example audit engagements, four sample team members, and 16 tasks with status, priority, due dates, and dependency examples. The loader is safe to run repeatedly and will not duplicate an already loaded portfolio.

### Current local test session

The local Auth and Firestore emulators and the dev server are running for this test session. Open [http://127.0.0.1:3066/login](http://127.0.0.1:3066/login), then visit [http://127.0.0.1:3066/crm/task-manager](http://127.0.0.1:3066/crm/task-manager).

Use a throwaway account created in the Auth Emulator. Keep emulator credentials in local-only notes; do not commit passwords or production credentials.

## Repository background

This project was copied from Mandoobak-Web. The upstream README records these earlier front-end notes: invoice printer page added, backend and frontend work planned, and conflicts to resolve.
