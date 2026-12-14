# Vett — Architecture Decision Record

This document records the design choices and trade-offs behind the backend MVP. Implementation mechanisms are distinguished from verified guarantees.

## ADR-001 — Separate API and worker

**Decision:** Use Express for webhook ingestion and BullMQ/Redis for asynchronous review jobs, processed by a separate Bun worker.

**Rationale:** AI and GitHub calls can take longer than the webhook request should remain open. Queueing decouples ingestion from processing.

**Trade-offs:** Redis becomes a dependency. Database writes and queue submission are separate operations; recovery across failures requires additional design. GitHub does not automatically redeliver failed webhooks.

## ADR-002 — PostgreSQL and Prisma

**Decision:** Persist users, identities, refresh tokens, repositories, PRs and reviews in PostgreSQL through a shared Prisma client per process.

**Rationale:** Relational constraints support ownership and per-commit review records. Unique email constraints and P2002 handling protect against duplicate signup races.

**Trade-offs:** Separate processes have separate connection pools. Review content and metrics require retention and access controls.

## ADR-003 — Authentication and installation identity

**Decision:** Separate OAuth user authentication from GitHub App repository access. Use Argon2, HttpOnly JWT cookies, hashed refresh tokens, verified provider identities and OAuth state validation. Do not automatically merge accounts solely by matching email.

**Rationale:** Authentication and repository authorization are distinct responsibilities. The identity schema allows multiple identities structurally, but explicit account linking is not yet a completed feature.

**Installation correction:** The original callback relied on a returned state and GET /user/installations with an OAuth App token. The revised design uses explicit CSRF-protected confirmation, authenticated GitHub identity verification and GitHub App credentials to retrieve the personal-account installation independently. Final live linking verification remains pending.

**Trade-offs:** Personal-account scope is simpler than organization authorization. Refresh-token revocation does not instantly revoke already-issued access JWTs.

## ADR-004 — Verify raw webhook payloads

**Decision:** Capture raw request bytes before JSON parsing and verify HMAC-SHA256 signatures using timing-safe comparison.

**Rationale:** Re-serializing parsed JSON may change the bytes covered by GitHub's signature.

**Trade-offs:** Middleware ordering matters. Valid signatures alone do not prevent replay; duplicate processing requires separate controls.

## ADR-005 — Commit-specific reviews

**Decision:** Associate jobs and reviews with PR IDs and commit SHAs. Use stale-commit checks, conditional status updates, unique review records and review markers to reduce duplicate publication.

**Rationale:** PRs change while asynchronous jobs run. A PR-level completed flag alone cannot distinguish new commits.

**Trade-offs:** GitHub publication and database persistence are not a single atomic transaction. Exactly-once external side effects are not guaranteed. Redelivery and concurrency testing remain necessary.

## ADR-006 — Structured AI output and retries

**Decision:** Analyze diffs using Gemini, validate structured findings with Zod, and use BullMQ retry/backoff and terminal failure handling. Publish inline comments where valid, with a general-comment fallback.

**Rationale:** Malformed AI responses should not be posted as valid findings. An empty result is not approval. Estimated cost and latency help inspect usage.

**Trade-offs:** Valid JSON does not guarantee factual accuracy. Models, pricing and rate limits change. Retries can incur additional costs. Worker Redis retry configuration supports blocking operations but does not guarantee availability.

## Codebase responsibilities

| Module | Responsibility |
|---|---|
| src/index.ts | HTTP entry point and middleware |
| src/db.ts | Prisma client |
| src/passport.ts | OAuth strategies |
| src/routes/auth-routes.ts | Authentication and installation linking |
| src/middleware/auth.ts | JWT verification |
| src/middleware/oauth-state.ts | OAuth state validation |
| src/queue.ts | BullMQ producer configuration |
| src/routes/webhook-routes.ts | Webhook ingestion and job submission |
| src/worker.ts | Diff analysis, review publication and status updates |
| src/routes/dashboard-routes.ts | Review and metrics APIs |
| src/cron.ts | Expired refresh-token cleanup |

## Verification and open work

Live testing demonstrated inline reviews on an initial PR and subsequent commit, plus GitHub and Google OAuth login. The earlier integration run passed 67 assertions with one skipped test. Rerun tests after installation-route changes and verify installation linking, duplicate delivery, failure recovery and stored metrics before claiming broader reliability.
