# Deployment verification

## Current gate

Source remediation and local checks are separate from release approval. No
deployment, provider call, account-role change or database migration was run.
The local ignored backend environment contains the approved administrator email,
but lacks the database, OAuth and encryption/session configuration needed to run
the application. Optional provider keys are required only for enabled features;
copying every optional key name does not make integrations operational.

Configure private environment values using `backend/.env.example` and
`frontend/.env.example`. Preserve existing encryption keys. Confirm the exact
HTTPS frontend origin and Google callback URL for the target environment.
Do not put real values in tracked templates, reports or screenshots.

## Read-only administrator check

From the repository root, after configuring the target database privately:

```sh
npm run auth:verify-admin --prefix backend
```

Expected output is `found: true`, `role: "SUPER_ADMIN"`, `status: "ACTIVE"`,
`ready: true`. Exit 0 means ready, 1 means the account is absent/not ready, and 2
means configuration/connectivity failed. No SQL editing or manual inspection is
required for this check. The command does not change account roles. Configuring
ADMIN_EMAIL affects creation of new verified accounts; existing roles/status
are deliberately preserved. A wrong existing role requires an explicit,
audited account correction, not repeated sign-in or an open bootstrap endpoint.

## Database and existing Jobs data

1. Back up the target database and legacy Jobs files; restore the database into
   isolated staging. Keep production writes out of this rehearsal.
2. Inspect schema and migration history. Checked-in migrations lack creation of
   `GroceryInvoiceItem`, so replay from an empty database is incomplete. Reconcile
   staging with the existing application schema before applying the prepared
   `20261102090000_scope_job_workspace_and_invoices` migration. Do not use a blind
   `db push`, reset, or migration-history override to bypass drift.
3. On staging, validate the migration, existing rows and foreign keys, including
   rollback/restore procedure. `prisma validate` checks the schema syntax only.
   Container startup now runs the application only: its previous destructive
   schema synchronization and connection-string logging are removed. Configure a
   separate reviewed migration step before releasing schema-dependent code.
4. Existing invoice rows with null ownership remain inaccessible to ordinary
   matching. Assign them only when ownership is known and reviewed.
5. Legacy global Jobs files require an explicitly identified owner. Run:

```sh
npm run jobs:transfer --prefix backend -- --owner-email '<verified owner>' --cv '<legacy CV JSON>' --listings '<optional listings JSON>'
```

The default import is read-only. Omit `--listings` when absent. Review the owner
and dry-run outcome before adding `--apply` in staging. Existing workspaces cannot
be overwritten, and source files are never deleted. Export with
`--owner-email '<verified owner>' --export '<new private JSON path>'` instead of
`--cv`. Export creates a new private file. Rehearse and compare the imported CV,
preferences and result count before scheduling the production migration.

## Short browser check in staging

Use test accounts and disposable data. Do these checks on the actual hosting
domains; mocked tests cannot prove browser cookie policy or Google configuration.

1. Sign in through Google as the configured admin. Confirm the admin screen opens
   and the read-only command reports ready. Inspect cookie attributes without
   copying the cookie value: HttpOnly and Secure in production.
2. Reload the page, open another tab and make an authenticated request. Sign out
   and confirm subsequent browser requests require login. Logout clears that
   browser cookie; copied tokens are not individually revoked in this version.
3. Approve a separate ordinary test account through the administrator. In separate
   browser profiles, create distinct tasks, CVs, saved products and shopping
   lists. Each account must see only its own data. Attempt access using a known
   other-account record ID; no other-account record may be returned or changed.
   Ordinary accounts must receive 403 on admin endpoints.
4. Run one disposable task action through the dedicated UI and assistant. Verify
   one record is created and progress appears only in that account's browser.
5. Exercise only configured integrations. For Gmail, first inspect/classify one
   disposable message, then explicitly process it and check the resulting label
   and invoice ownership. Exercise a controlled failure and confirm it reports an
   error without fabricated success or another account's data. Verify connected
   Google accounts are selected separately in both browser profiles.
6. Confirm automatic email scheduling is unavailable. Do not enable the enhanced
   assistant or assume its image/plan features are released by this remediation.

## Release acceptance

- Root `npm test`, root `npm run build`, backend/frontend TypeScript and Prisma
  schema validation pass against the final candidate.
- Staging migration and transfer rehearsal pass with production-like existing
  data; backup/restore and schema drift are resolved.
- Build the container in the release environment and smoke-test startup. The
  Dockerfile and root secret exclusions were inspected here; an image build
  requiring dependency downloads was not performed in this session.
- Required configuration is present, admin verification is ready, and browser
  login/cookies, two-user isolation and enabled-provider smoke checks pass.
- Automatic scheduling and the enhanced assistant remain disabled until their
  independent durability/approval requirements are implemented and tested.

Remaining optional agent merges, new frameworks, dependency/model upgrades and
WhatsApp connectors can be handled separately. They do not justify delaying a
verified release of the existing manual workflows.
