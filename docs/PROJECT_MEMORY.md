# Project Memory

Pocketknife is a broad personal productivity/assistant suite spanning jobs, learning, problem solving, groceries/cooking, travel, DIY, email/todos/calendar, news and notifications.

- Frontend: React 18/Vite/TypeScript/Tailwind with route-level panels, hooks and service modules; Excalidraw, Monaco, Mermaid and document parsing.
- Backend: Express/TypeScript with routes/controllers, a multi-agent registry, domain services, schedulers, Socket.IO, validation/security middleware and extensive external integrations.
- Persistence: Prisma 7/PostgreSQL; Redis/Upstash and in-process cache; migrations/seeds under `backend/prisma`.
- Integrations: Anthropic, Google APIs/Gmail/Drive/Search, Notion, Discord/Telegram/email/Twilio, Meilisearch, job/travel/shopping/content providers.
- Entry points: `backend/src/index.ts`, `backend/src/routes/index.ts`, `frontend/src/main.tsx`, `frontend/src/App.tsx`.
- Deploy: Railway backend, Vercel frontend; GitHub workflows for PR checks, deploy and automated quality/review jobs.
- Tests: Vitest/Supertest backend and Testing Library frontend. Audit run passed 1,570 backend and 110 frontend tests.
- State: mature personal prototype with unusually broad scope and good backend coverage; operational complexity and product sprawl are its dominant risks.
- Package contract: the root manifest is orchestration-only and private; runtime dependencies live exclusively in `backend/` and `frontend/`. Use `npm ci` in each subproject, then root scripts to coordinate builds/tests.
- Readiness: `GET /health/integrations` reports configured/missing required integrations using booleans only; it does not probe providers or expose secrets.
- Weaknesses: many third-party credentials/failure modes, thin frontend coverage relative to UI surface, inconsistent abstraction depth, large number of domain agents, uncertain production observability/SLOs.
- Portfolio: end-user application, not part of the agent-development platform core. Some system-design features overlap ScrambleStack.
- Open questions: which three workflows have sustained use; actual auth/multi-user expectations; which external integrations remain operational.

## November 2026 remediation

- See `docs/plans/2026-11-02-audit-remediation.md` for the first implementation batch and remaining work.
- HTTP authentication now uses signed sessions after Google verification; email/ID/header impersonation is removed. New non-admin accounts require approval. Production needs stable encryption/session keys and credentialed cookie support across hosting domains.
- Google clients are account-scoped; new OAuth token writes are encrypted with backward-compatible reads for existing rows. No live token migration or provider validation was performed.
- Email API/agent/scheduler adapters share one validated workflow. Automatic scheduling remains disabled until durable idempotency is implemented. Global/unapproved sender rules are not applied in this path.
- Personal events use user rooms; execution preserves trusted identity, scopes several ownership predicates and suppresses whole-action retries. Full domain ownership and storage migration remain outstanding.
- Second batch removes dedicated-controller/default-account history fallbacks, scopes task/product/list/DIY/invoice queries, and moves Jobs files into a user-keyed PostgreSQL workspace with explicit transfer tooling. Shared action schemas drive advertised domain validation and native tools; repeated tool calls use call IDs. Shared agent snapshots redact provider errors.
- Enhanced assistant remains unmounted; email scheduling stays disabled. Durable run records/claims, session revocation, approval enforcement, live hosting/OAuth validation and usage-based product decisions remain follow-up work.
- Migration is prepared but unapplied. Checked-in migration history does not create the pre-existing GroceryInvoiceItem model; verify actual schema/history on restored staging before deployment. No live database was available. See `docs/plans/2026-11-02-deployment-verification.md` for read-only admin verification, Jobs transfer and manual staging acceptance.
- Container startup no longer runs destructive schema synchronization or logs connection strings. Root Docker build-context exclusions protect local secrets and runtime data; migrations require a separate reviewed release step. Container build and startup still need release-environment verification.
