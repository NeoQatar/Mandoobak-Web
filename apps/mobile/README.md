# NAD AuditX mobile client

This is the Flutter iOS/Android client foundation. It deliberately does not include a local login mock, Firebase credentials, or direct Firestore access yet. The next step is to connect shared authentication and the trusted Node.js/TypeScript service, then add assigned-engagement and task workflows.

## Run locally

Install Flutter stable and the platform toolchain (Xcode for iOS, Android Studio for Android). This source scaffold does not yet contain generated iOS/Android runner projects. Resolve the shared authentication/API contract and generate those platform projects before the first device build. To inspect the current Dart source, run from the repository root:

```sh
cd apps/mobile
flutter pub get
flutter analyze
```

The root GitHub Actions workflow checks formatting and static analysis for this app. It does not perform device builds.
