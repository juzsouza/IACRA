# IACRA security rollout order

This change set is intentionally split so the current production application is not broken by a database-first or code-first deployment.

## Phase 1 - compatible prerequisites

File: `database/security_prerequisites.sql`

- Creates the role/profile helper functions.
- Adds the restricted teacher report-save RPC.
- Fixes the Auth trigger function search_path.
- Does not remove existing table policies or grants.
- Does not remove `profiles.temp_password`.
- Does not revoke the old password RPC.

Apply and test this phase in an isolated environment first. The currently deployed application should continue to work while these prerequisites are added.

## Phase 2 - application release

Release the branch code only after Phase 1 is verified.

- Profile creation no longer writes plaintext temporary passwords.
- Password resets use a server-side Supabase Auth Admin API route and require an active Super Admin.
- The profile screen no longer shows or stores password copies.
- Teacher report saves use the restricted report RPC.
- The application does not load financial/administrative collections into a teacher session.

Test all three IACRA roles and the public enrollment link before proceeding.

## Phase 3 - database lockdown

File: `database/security_hardening.sql`

This is the final lockdown script. It is not a Phase 1 script.

- Removes direct table grants from `anon`.
- Replaces permissive table policies with policies for the current IACRA roles.
- Restricts teacher reads to their own teaching records.
- Keeps the public enrollment flow working through its three token-validated RPCs.
- Revokes direct execution of the obsolete password reset RPC.
- Removes the `temp_password` column, which contains the old plaintext copies. This does not change the actual password hashes in Supabase Auth.

Run this phase only after Phase 1 and the application release have passed their tests.

## Safety rules

- Do not run either SQL file against production as a diagnostic.
- Do not merge the branch or deploy to production until the three roles, teacher reports, public enrollment, scheduling, and financial modules have all passed tests.
- Do not delete or modify existing student, enrollment, class, billing, or transaction records as part of this change.
- Any failure in a test stops the rollout; do not compensate by reopening `Allow all`.
