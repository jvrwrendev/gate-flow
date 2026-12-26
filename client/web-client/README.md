# GATEGUARD Admin Web Client

React/Vite/TypeScript/Tailwind administration dashboard for GATEGUARD.

## Features and data sources

- Authentication and user profiles use Supabase Auth and the `profiles` table (email/password, active-profile enforcement, password-reset email flow).
- Gate and camera monitoring/control, recognition logs, AI model status, and detection settings use the local Node API (`VITE_API_BASE_URL`).
- Modules without a backend API are empty/read-only in this client. Their existing dialogs, validation, permissions, and navigation remain visible, and attempted mutations report that no backend endpoint is connected.
- No mock application data is persisted in `localStorage`. Legacy keys from earlier dashboard builds are removed at startup.

## Local setup

1. Copy `.env.example` to `.env` and set the browser-exposed values:

   ```bash
   VITE_API_BASE_URL=http://localhost:4000
   VITE_API_TOKEN=
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

   Use the Supabase Publishable key (or anon key). Never put `SUPABASE_SERVICE_ROLE_KEY` in this file or any `VITE_` variable.

2. In Supabase, apply `supabase/migrations/20261226000000_profiles.sql` (SQL Editor or `supabase db push`).

3. Add the password-reset redirect URL in Supabase Dashboard -> Authentication -> URL Configuration -> Redirect URLs:

   ```text
   http://localhost:5173/reset-password
   ```

   Also add your deployed origin's `/reset-password` URL.

4. Seed the five role accounts from a local shell. The service-role key and seed password stay in shell environment variables only:

   ```bash
   cd client/web-client
   SUPABASE_SERVICE_ROLE_KEY='your-service-role-key' \
   SUPABASE_SEED_PASSWORD='choose-a-password-at-least-8-chars' \
   npm run seed:users
   ```

5. Install and run:

   ```bash
   npm install
   npm run dev
   ```

Build and tests:

```bash
npm run build
npm test
```

## Seeded accounts

All seeded accounts use the password supplied in `SUPABASE_SEED_PASSWORD`:

| Role | Name | Email | Status |
| --- | --- | --- | --- |
| Super Admin | Adrian Velasco | `elfrenjamescoopera@gmail.com` | Active |
| System Admin | Sophia Reyes | `sophia.reyes@gatevision.ph` | Active |
| Security Personnel | Daniel Navarro | `daniel.navarro@gatevision.ph` | Active |
| Gate Operator | Grace Flores | `grace.flores@gatevision.ph` | Active |
| Viewer | Marco Aquino | `marco.aquino@gatevision.ph` | Inactive |

Inactive profiles cannot sign in. New Auth users default to the `Viewer` role and `Active` status; roles cannot be assigned from client metadata.

## Account management

- Users can update their own name/contact details and request a password-reset email from Profile.
- Super Admins and System Admins can update existing user profiles (name, contact, role, status) and send password-reset emails from User Management via guarded Supabase RPCs.
- Account creation and deletion are not available from the browser because they require server-side Supabase Admin API credentials. Use the seed script or Supabase Dashboard/Auth Admin API for those operations.
- Profile writes are routed through security-definer RPCs; direct browser writes to `profiles` are revoked and blocked by RLS.
