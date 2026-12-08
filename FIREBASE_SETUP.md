# Village Kitchen Firebase foundation

Firebase project: `village-kitchen-manager`

## Services
- Firebase Authentication for Director email/password and staff email/PIN sign-in.
- Cloud Firestore for branch profiles and online Director records.
- Firebase Admin SDK in server-only Next.js API routes for creating staff accounts and verifying PINs.
- PIN hashes and salts are stored in the server-only `staffPinSecrets/{uid}` collection. Never grant client read access to this collection.

## Firebase console setup
1. In Firebase Console, enable **Authentication → Sign-in method → Email/Password**.
2. Create the Firestore database.
3. Publish the repository's `firestore.rules` rules.
4. Ensure these branch documents exist:
   - `branches/village-kitchen-1` with `name: "Village Kitchen 1"`, `active: true`
   - `branches/village-kitchen-2` with `name: "Village Kitchen 2"`, `active: true`
5. Create the Director account in Authentication, then create `users/{AUTH_UID}`:
   `{ role: "Director", active: true, displayName: "Director" }`

## Required Vercel server environment variable
The staff account and PIN API routes require a Firebase service account credential on the server.

1. In Firebase Console → Project settings → Service accounts, generate a private key for the project.
2. In Vercel → Project Settings → Environment Variables, add `FIREBASE_SERVICE_ACCOUNT_JSON`.
3. Paste the complete service-account JSON as the value. Apply it to Preview first for testing, then Production only after approval.
4. Never put this JSON in GitHub, client-side environment variables, chat messages, or the browser.
5. Redeploy the preview after adding the variable.

Without this environment variable, staff account creation, PIN login, PIN reset and staff activation endpoints will return an error. Director email/password login and Firestore reads do not use this Admin credential.

## Staff account workflow
- Director creates a Manager or Waiter account under a selected branch, with email and a temporary six-digit PIN.
- The API creates the Firebase Auth identity and writes the staff profile with the assigned role and branch.
- PIN hash and salt are written to `staffPinSecrets/{uid}`, not the user-readable profile.
- Staff sign in using email and PIN; first sign-in requires changing the temporary PIN.
- Director can reset a staff PIN (the next sign-in requires a change) or activate/deactivate the account.
- Roles and branch assignments are checked from the server-managed Firestore profile. Staff cannot choose their own role or branch.

## Online Director data
The Director dashboard reads branch-scoped records from `orders`, `menuItems`, `expenses` and `inventory`. Price edits update the matching Firestore `menuItems` document. The current staff POS still stores operational records locally, so these online collections may not yet contain the complete restaurant activity. Do not treat these figures as complete audited sales until the later central-device sync stage is implemented and tested.

## Scope deliberately postponed
- One central server/device per restaurant.
- Shared ordering over restaurant Wi-Fi.
- Offline LAN order storage and internet upload queue.
- Kitchen/bar Bluetooth printer bridge and ticket routing.
- Automatic staff app update and safe pending-order migration.
These are the next stage and are not claimed as working in this build.

## Security notes
- Never expose Firebase Admin credentials to the browser or repository.
- Keep `staffPinSecrets` inaccessible to all client SDK users; Admin SDK routes access it server-side only.
- Publish Firestore rules from the repository and test with Director, Manager, Waiter and unauthenticated sessions before production.
- The preview build is not production approval.
