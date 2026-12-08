# Village Kitchen Firebase foundation

Firebase project: `village-kitchen-manager`

## Services
- Firebase Authentication (Email/Password) for staff sign-in.
- Cloud Firestore for cloud records and Director reporting.
- Firestore persistent local cache is enabled in `lib/firebase.ts`.

## Required console steps
1. In Firebase Console, open **Authentication → Sign-in method** and enable **Email/Password**.
2. Open **Firestore Database** and create the database.
3. Open **Firestore → Rules**, paste the contents of `firestore.rules`, and publish.
4. Create two branch documents in `branches`:
   - `village-kitchen-1` with `name: "Village Kitchen 1"`
   - `village-kitchen-2` with `name: "Village Kitchen 2"`
5. Create the first Director user in Authentication. Then create `users/{AUTH_UID}` with:
   `{ role: "Director", active: true, displayName: "Director" }`
   The UID is the Authentication user's UID. Do not use user-editable profile metadata for authorization.

## Important security model
- Director is a cloud-only role and should use the online Director dashboard.
- Manager and Waiter accounts are assigned to one branch using `branchId`.
- User profile documents are provisioned by the Director; clients cannot self-assign roles or branches.
- Do not put Firebase Admin SDK credentials or service-account private keys in the browser or Git repository.
- Firebase web config/API key is public client configuration. Protect the project with Firestore Security Rules and API-key restrictions where appropriate.

## Offline and local network
Firestore browser persistence provides cached reads and queued writes while a device is offline, but it does not make separate devices communicate over a disconnected internet connection. Each branch still needs its own LAN server for shared offline operations and the kitchen/bar print queue. The Director dashboard remains online-only.

## Current implementation status
This branch now includes the Firebase client SDK, an initial ruleset, and a Director email/password sign-in gate that verifies the matching Firestore users/{uid} profile. The restaurant workspace still uses localStorage; staff sign-in, role-specific screens, cloud data persistence, branch servers, and thermal printer bridges are not yet implemented. Those require the next implementation and on-site testing phases.
