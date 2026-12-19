# Audit remediation: first implementation batch

This batch addresses the execution and authentication defects identified in the
November architecture review. It does not replace the application framework or
claim that every domain is ready for unrestricted multi-user use.

## Implemented

- Signed, expiring HttpOnly sessions issued after Google ID-token verification;
  browser-bound OAuth state and origin checks for cookie-authenticated writes.
  Email headers, query tokens, user IDs and global Google login state no longer
  authenticate HTTP requests. Socket connections verify the same session.
- Admin authorization uses the verified principal and current database role.
  New accounts require approval, except the explicitly configured initial admin.
- Generic dispatch/history use the authenticated user. Orchestrator parameters
  cannot overwrite the selected action or user. Conversation, memory, DIY and
  product-alert mutations include owner predicates.
- Google clients and refresh lifecycles are selected by execution account;
  arbitrary-account token fallback is removed. New token writes are encrypted.
- Personal workflow events target authenticated user rooms. Process-control
  state is separated by user, and agent stop requests require execution ownership.
- One email workflow serves manual endpoints, the registered agent and the
  scheduler adapter. Categories are schema-validated; low-confidence mail stays
  unmodified. Gmail failures propagate rather than returning fabricated messages.
  Spam processing uses Gmail's system label. Notification preference reads are
  execution-scoped rather than mutable singleton state.
- Automatic email scheduling is disabled pending durable, account-scoped claims.
  Unapproved/global learned patterns are not applied by the new workflow.
- Agent execution uses parsed inputs, reports returned failures accurately,
  serializes singleton execution, and does not retry entire actions. Provider
  adapters retain their own retry helpers. A timed-out action keeps its execution
  reservation until its underlying work settles; cancellation remains cooperative.
- Production delivery mocks are disabled. TLS certificate verification is restored.
  Redis conversation-memory dates are normalized after deserialization.
- Browser chat-history storage is namespaced by account. API/socket clients send
  session cookies. Gmail notification selection persists through user settings;
  its inactive interval control is replaced with an accurate availability message.
- The test runner no longer installs dependencies, reports test counts rather
  than file counts, and accepts TEST_TIMEOUT_MS (default 600000).
- Backend/frontend environment templates contain names and blank credential
  fields only; the application readiness endpoint checks session-key readiness.

## Configuration and compatibility

1. Review backend/.env.example and frontend/.env.example. No real .env file or
   deployment secret was created or changed by this batch.
2. Production requires a stable ENCRYPTION_KEY of at least 32 characters.
   SESSION_SECRET can be a separate stable secret of at least 32 characters;
   otherwise session signing uses ENCRYPTION_KEY. Changing these keys invalidates
   sessions and/or requires credential re-encryption. Do not generate a new key
   over an existing deployment without reviewing its encrypted data.
3. Configure ADMIN_EMAIL before the initial administrator signs in. Existing
   users retain their stored roles/status; new non-admin accounts are pending
   until approved. Email-only sign-in is intentionally no longer supported.
4. OAuth now requires verified Google identity and a matching state cookie.
   Existing active users sign in again through Google to obtain a session.
5. Sessions expire after eight hours. Development signing uses an ephemeral
   process secret if no key is configured. Logout clears the browser cookie;
   server-side session revocation is a follow-up, not implemented here.
6. Production browser clients need credentialed HTTPS requests and an exact
   FRONTEND_URL. Test the real hosting domains before deployment: browsers may
   restrict cookies across unrelated frontend/backend sites. A shared parent
   domain or same-origin proxy may be needed for those browsers.
7. Existing plaintext OAuth rows remain readable for compatibility and are
   encrypted when rewritten/refreshed. No live database migration was performed.
8. No application deployment or live account/provider verification was performed.

## Remaining ordered work

This list records the first batch. The second batch below supersedes its Jobs,
action-catalog, grocery ownership and dedicated-controller items.

- Add durable sessions/revocation, complete repository ownership tests, and remove
  remaining default-user/global storage assumptions in domain controllers.
- Migrate Jobs CV/listing JSON files and browser-only resource saves into scoped
  persistence. Preserve existing data through explicit import/export tooling.
- Add durable account/message/action claims, step outcomes, restart recovery,
  notification/upload idempotency and accurate persisted statistics. Only then
  re-enable scheduling. Current in-process exclusion does not cover replicas or
  retries after restart, nor does it prevent duplicate external effects after a
  partial failure.
- Scope sender rules and grocery invoice rows, enforce explicit rule approval,
  and migrate existing unowned records before restoring automatic learning.
- Consolidate manifests, schemas and handlers into one action catalog. Existing
  capability-name/parameter drift remains; do not treat all registered actions as
  validated contracts merely because execution identity is now protected.
- Keep the enhanced assistant router unmounted. Fix its unsupported tool mappings,
  call-ID correlation, approval/replay handling and mounted-route tests before
  enabling it. Consolidate engines only after workflow parity.
- Move fully to execution-owned run records and provider cancellation signals;
  enforce dependency topology/output binding and mutation approvals.
- Separate kitchen/connectors and task/calendar services, share News/Learning
  ingestion, and merge Problems discovery into interview practice incrementally.
- Complete provider capability validation and isolated dependency/model upgrades.
- Obtain usage data before removing domains or replacing generic inbox management
  with hosted assistants. Instinct/WhatsApp requires a documented provider
  API/webhook contract; no such connector was implemented or assumed available.

## Validation

Regression tests cover signed sessions, forged identity, inactive accounts, CSRF,
OAuth state, admin role preservation, account-specific Google clients, encrypted
token writes, trusted dispatch, targeted events, parsed inputs, retry suppression,
timeout exclusion, and shared email category/failure/overlap behavior.

Verified locally: root `npm test` passed 1,586 backend tests and 110 frontend
tests; root `npm run build` passed backend Prisma generation/TypeScript compilation
and the frontend production build; frontend `tsc --noEmit` passed. The frontend
still emits a roughly 2.31 MB chunk and an outdated Browserslist-data warning.
External networking was guarded during checks. Tests mock external adapters;
passing them is not evidence of live OAuth/provider behavior.

## Second batch: deployment-critical architecture

- Dedicated task/shopping controllers ignore body, query and header identities.
  Jobs, travel, learning and problem history use the verified principal. Shared
  autocomplete history/cache keys no longer fall back to a default account.
- Jobs CVs, preferences, results and summaries use a PostgreSQL `JobWorkspace`
  keyed by user. Global local files are no longer read automatically. Explicit
  transfer tooling supports dry-run import, create-only apply and private export.
- Grocery invoice rows have nullable ownership; new rows, matching and inventory
  updates use the current account. Existing unowned rows stay unclaimed. Task,
  routine, product-save, shopping-list and DIY queries enforce ownership.
- Registered capabilities and native assistant tools share runtime payload
  validation and generated JSON schemas. Canonical action names and nested
  payloads now match handlers. Advertised Jobs/Problems searches invoke existing
  domain services. Repeated tool names are correlated by tool-call ID. Parallel
  tool batches execute sequentially pending explicit concurrency policy.
- Shared agent status snapshots redact raw provider errors, which can contain
  personal input. Executing requests retain their error response.
- Container startup no longer prints connection strings, applies destructive
  schema synchronization or ignores schema-sync failures. Root Docker exclusions
  prevent local secrets, credentials, dependencies and data entering build context.
  Migrations must be a separately reviewed release step; no image was built here.
- Production and HTTP tests use the same API mounting function. Tests exercise
  real routers, authentication and controllers while mocking provider/storage
  boundaries. Contract tests dispatch every advertised domain capability through
  real agent execution with leaf operations mocked; focused tests additionally
  inspect real task, cooking and travel handler payloads.
- `auth:verify-admin` checks the configured administrator in a read-only database
  transaction. It neither creates nor promotes accounts. Missing database
  configuration exits without connecting.

The schema migration is prepared, not applied. PostgreSQL and live credentials
are unavailable here; mock repository tests do not prove PostgreSQL execution.
The checked-in older migrations do not create `GroceryInvoiceItem`, although it
exists in the Prisma schema. Verify the deployment's actual schema and migration
history on a restored staging database before applying the new migration; an
empty database cannot replay this incomplete history unchanged. Never mark a
migration applied without verifying the corresponding schema.

Automatic email scheduling stays disabled; the enhanced assistant router stays
unmounted. Durable claims, restart recovery, full execution records, session
revocation and workflow approvals remain follow-up work. Tool contract repairs
alone do not make that assistant safe to enable. This batch does not complete
all architectural consolidation or validate live integrations.

For operator commands, staging checks and release gates, see
`docs/plans/2026-11-02-deployment-verification.md`.

Second-batch verification: root `npm test` passed 1,636 backend and 110 frontend
tests (1,746 total). Root builds, backend/frontend TypeScript, Prisma schema
validation and `git diff --check` passed. External network access was guarded;
HTTP tests used loopback with mocked provider/database boundaries. The admin
verification command exited unavailable without connecting because database
configuration is missing. No PostgreSQL migration, live OAuth/provider smoke
test, container image build or deployment was performed. Existing frontend
bundle-size and stale Browserslist-data warnings remain.
