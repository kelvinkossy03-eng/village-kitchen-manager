# Neon PostgreSQL architecture and migration safety

## Active production implementation

The application currently connects to Neon through `DATABASE_URL` in `lib/db.ts`. Its active application tables are created by `lib/schema.ts`:

- `vk_users` — Director, Manager and Waiter accounts
- `vk_workspaces` — branch operational records stored as JSONB
- `vk_login_attempts` — sign-in throttling
- `vk_audit_logs` — application audit events
- `vk_advanced_workspaces` — additional branch operations records

The two branch IDs are `village-kitchen-1` and `village-kitchen-2`. Schema initialization creates missing tables and seeds a branch workspace only when that branch row does not already exist.

## Important: do not run the legacy SQL file

`db/schema.sql` describes an earlier, normalized PostgreSQL design using tables such as `app_users`, `branches`, `menu_items`, and `order_items`. The current application routes do not use that design. Do not apply that file to the production Neon database as part of routine deployment: it does not migrate the active `vk_*` records and would create a second, competing data model.

Do not drop, truncate, rename, or bulk-copy production tables to reconcile these designs. Any future conversion to normalized tables requires a separately reviewed migration, verified Neon backup, row-count and financial-total reconciliation, and a tested rollback plan.

## Required Vercel environment

- `DATABASE_URL` — Neon PostgreSQL connection string (server-only)
- `AUTH_SECRET` — random secret of at least 32 characters for signed sessions
- `DIRECTOR_BOOTSTRAP_SECRET` — only needed for the one-time initial Director setup; protect it and remove it after setup

Never paste these secrets into chat, source control, or client-side code.

## Current boundaries and remaining verification

- Director and staff authentication use Neon-backed records and signed HTTP-only sessions.
- Manager and Waiter workspaces are branch-scoped.
- New orders are checked against the branch menu and authoritative server prices.
- The local restaurant hub is a separate SQLite service. Its durable order outbox and printer queue are not yet connected to a verified Neon sync worker.
- The local hub must not be considered production-ready until its browser-to-hub TLS trust, printer queues, local-first order workflow, cloud sync, duplicate handling, and recovery behavior have been tested on the actual central device and staff devices.

## Release safety checklist

1. Confirm a recent Neon backup and preserve the existing Director account.
2. Confirm the Vercel Production environment has the correct Neon connection and auth secrets without exposing their values.
3. Test Director, Manager and Waiter sign-in, PIN change, deactivation, branch isolation and session revocation.
4. Test menu, orders, payments, inventory, expenses, shifts and audit records against the live database.
5. Test local hub printing and outbox sync with internet disconnected and restored.
6. Reconcile order counts and totals across the hub and Neon before enabling real sales.
