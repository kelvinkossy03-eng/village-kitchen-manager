# PostgreSQL migration (Firebase replacement)

## Target architecture
- Vercel hosts the Next.js app and server-side API routes.
- Neon PostgreSQL, provisioned through the Vercel Marketplace, stores all application records.
- Server-side sessions and scrypt password/PIN verification replace Firebase Authentication.
- The browser talks only to authenticated Next.js API routes; database credentials never reach the browser.
- This is the online/cloud stage. The later restaurant LAN central-server design remains separate: Vercel cannot serve as the local server when internet is unavailable.

## Safety rules
1. Keep all work on `firebase-foundation`; do not merge or deploy to Production without approval.
2. Do not remove Firebase code until every page and API has a tested PostgreSQL replacement.
3. Do not copy or migrate production records until a verified backup and reconciliation plan exist.
4. Keep the six-digit PIN lockout, hashed PIN storage, role checks, branch isolation, session revocation and audit logging.
5. Use parameterized SQL only. Never expose `DATABASE_URL` to client code.
6. Staff POS operations remain unchanged until the replacement endpoints are implemented and tested end-to-end.

## Database setup
1. In the Vercel project, add a Neon PostgreSQL database from the Marketplace.
2. Connect it to the **Preview** environment for branch `firebase-foundation` first.
3. Confirm Vercel provides `DATABASE_URL` to that Preview environment. Do not paste credentials into chat or commit them.
4. Apply `db/schema.sql` to the new database.
5. Seed the two branches:
   - `village-kitchen-1` / Village Kitchen 1
   - `village-kitchen-2` / Village Kitchen 2
6. Create the first Director account through a one-time secure seed process; do not hardcode a password or PIN.

## Migration sequence
- Stage 1: provision PostgreSQL, add schema and server-only database connection.
- Stage 2: replace Director and staff authentication with secure database-backed sessions.
- Stage 3: replace Director staff, branch and menu APIs; move Director reads to PostgreSQL.
- Stage 4: replace Manager/Waiter operational reads and writes, preserving current screens and workflows.
- Stage 5: migrate any existing records with counts and financial totals reconciled against the source.
- Stage 6: test Director, Manager and Waiter permissions, PIN reset, deactivation, orders, payments, inventory, expenses, shifts and audit logs.
- Stage 7: remove Firebase packages, client SDK, Admin SDK, config, rules and setup docs only after successful cutover and explicit approval.

## Current status
This commit adds only the PostgreSQL schema and server connection foundation. The running app still uses Firebase until Stages 2–7 are completed. No Firebase data or production settings have been changed.
