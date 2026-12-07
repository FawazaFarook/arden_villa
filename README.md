# Arden Villa

Arden Villa is a local-first hospitality site and operations foundation for the Madawala and Akurana locations. The public page uses clearly labeled concept imagery. PostgreSQL-backed data is not prefilled with invented room counts, availability, revenue, staff, or guest records.

## Local development on Windows 10/11

### 1. Install the local tools

Install a current Node.js LTS release, PostgreSQL for Windows, and pnpm (`corepack enable` can activate the package manager shipped with Node). Use pgAdmin or `psql` to manage the local PostgreSQL service.

### 2. Create a database and least-privilege application user

In pgAdmin, create a local database and a login role for the app. Or, from the PostgreSQL SQL shell as a local administrator, run these statements with a unique password of your choice:

```sql
CREATE ROLE arden_app LOGIN PASSWORD 'replace-with-a-strong-local-password';
CREATE DATABASE arden_villa OWNER arden_app;
```

These commands are for the PostgreSQL instance on the Windows development machine; they are not run by v0 or against a hosted database.

### 3. Configure local environment

From the project directory in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set `DATABASE_URL` to the local database, for example:

```dotenv
DATABASE_URL="postgresql://arden_app:YOUR_LOCAL_PASSWORD@localhost:5432/arden_villa?schema=public"
```

Keep `.env` out of Git. Do not use a production database password in this local file.

### 4. Install, migrate, and create the first administrator

```powershell
pnpm install
pnpm db:deploy
```

`pnpm db:deploy` applies the checked-in PostgreSQL migration without resetting existing data. To create the first global administrator, set credentials only in the current PowerShell process, then run the one-time bootstrap script:

```powershell
$env:ADMIN_NAME = Read-Host "Administrator name"
$env:ADMIN_EMAIL = Read-Host "Administrator email"
$securePassword = Read-Host "Administrator password (12+ characters)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
$env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
pnpm admin:create
Remove-Item Env:ADMIN_NAME, Env:ADMIN_EMAIL, Env:ADMIN_PASSWORD
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
```

The password prompt is masked. The script hashes the password before storage and does not print it. It refuses to create a second `SUPER_ADMIN`; create additional staff accounts through a later authorized staff-management flow.

### 5. Start the local app

```powershell
pnpm dev
```

Open `http://localhost:3000`. The staff console is at `/admin`; the first administrator signs in at `/admin/sign-in`. Guests can create an account from the public-site footer. Reservation requests remain pending until a staff member confirms them; the app does not charge or collect online payments.

## Database commands

- `pnpm db:generate` — regenerate the Prisma client after a schema change.
- `pnpm db:migrate` — create/apply a development migration against the local database.
- `pnpm db:deploy` — apply committed migrations without resetting data.
- `pnpm db:seed` — no records are inserted by default. A demo-only branch and room require both `SEED_DEMO_DATA=I_CONFIRM_DEMO_DATA` and a non-production environment. They are labeled as demonstration data and must not be used as real inventory.

## Local-only boundary

This project intentionally does not use a hosted database, storage provider, payment provider, mail provider, analytics service, or third-party booking API. A v0 preview runs in Vercel's sandbox and cannot connect to PostgreSQL on your Windows computer through `localhost`; its local-data APIs will return a setup message until the app is run on the same computer as the database. No Vercel environment variables or external credentials are required for the local setup above.

## Current implementation boundary

The public stay-booking flow and private guest account include credential authentication, database-backed sessions, profile updates, guest cancellation requests, branch CRUD with archival, room/reservation controls, live availability, server-calculated stay totals, and idempotent booking requests. Staff can record cash, bank-transfer, or other offline receipts, partial payments, and refunds within their branch scope. Online card processing, pool/day-package capacity and booking, event quoting, staff provisioning, and remaining operational/reporting screens still require implementation; the UI does not claim those flows are live.
