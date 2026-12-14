# Vett — AI-Powered GitHub PR Reviewer

Vett is an event-driven backend that automatically reviews GitHub pull requests using Google Gemini. It analyzes code diffs for bugs, security issues and problematic practices, then publishes feedback directly on GitHub.

**Status:** Working backend MVP. Frontend dashboard planned.

## Features

- Local authentication and GitHub/Google OAuth with JWT cookies.
- GitHub App integration and HMAC-SHA256 webhook verification.
- Asynchronous review processing using Redis and BullMQ.
- Structured AI findings validated with Zod (LOW, MEDIUM, HIGH).
- Commit-specific inline reviews, with general-comment fallback.
- Review history, estimated AI cost and latency metrics.
- Retry handling, stale-commit checks and duplicate-review protection mechanisms.

## Architecture

```mermaid
sequenceDiagram
    actor Dev as Developer
    participant GH as GitHub
    participant API as Express API
    participant DB as PostgreSQL
    participant Q as Redis / BullMQ
    participant W as Worker
    participant AI as Gemini
    Dev->>GH: Open or update PR
    GH->>API: Signed webhook
    API->>DB: Persist PR metadata
    API->>Q: Enqueue PR ID and commit SHA
    API-->>GH: HTTP 200
    Q->>W: Process review job
    W->>GH: Fetch PR diff
    W->>AI: Analyze diff
    AI-->>W: Structured findings
    W->>DB: Persist review and metrics
    W->>GH: Publish review
    W->>DB: Update PR status
```

## Tech stack

| Layer | Technology |
|---|---|
| Runtime | Bun |
| API | Express.js, TypeScript |
| Database | PostgreSQL (Neon), Prisma 7 |
| Background jobs | Redis, BullMQ |
| Integrations | GitHub App, Octokit, Google Gemini |
| Security | JWT, Argon2, HMAC-SHA256, AES-256-GCM, Zod |

## Local development

### Prerequisites

Bun, Docker, PostgreSQL, a GitHub OAuth App, a GitHub App, Google OAuth credentials and a Gemini API key.

```bash
git clone https://github.com/kushh0x/vett.git
cd vett
bun install
```

### Environment configuration

Create a local `.env` file. The following is a configuration guide; match the exact variable names and callback settings to the current source before running.

```dotenv
DATABASE_URL="postgresql://USER:PASSWORD@HOST/DB?sslmode=require"
REDIS_URL="redis://localhost:6379"
JWT_SECRET="replace-with-a-strong-random-secret"
GITHUB_TOKEN_ENCRYPTION_KEY="replace-with-32-byte-hex-key"
GITHUB_APP_ID="your-app-id"
GITHUB_PRIVATE_KEY_PATH="./secrets/private-key.pem"
GITHUB_WEBHOOK_SECRET="your-webhook-secret"
GITHUB_CLIENT_ID="your-oauth-app-client-id"
GITHUB_CLIENT_SECRET="your-oauth-app-client-secret"
GITHUB_CALLBACK_URL="http://localhost:3000/api/auth/github/callback"
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
GOOGLE_CALLBACK_URL="http://localhost:3000/api/auth/google/callback"
GEMINI_API_KEY="your-gemini-key"
PORT=3000
NODE_ENV=development
```

Generate the encryption key with `openssl rand -hex 32`. Never commit `.env` or private keys. OAuth App credentials are distinct from GitHub App credentials.

### Start services

```bash
# Create Redis container once; subsequently use docker start vett-redis
docker run -d --name vett-redis -p 127.0.0.1:6379:6379 redis
bunx prisma migrate dev
bunx prisma generate
bun run src/index.ts
```

In another terminal:

```bash
bun run src/worker.ts
```

The queue module is imported by the API; it does not require a separate process.

### GitHub integration

Configure the GitHub App with read access to contents and metadata, read/write access to pull requests, and pull request webhook events. Set the webhook secret to match the backend. Configure the setup URL as `http://localhost:3000/api/auth/github/setup` for local development. Configure the separate OAuth App callback URL as shown above.

Use a development Smee channel to forward webhooks:

```bash
bunx --package smee-client smee -u https://smee.io/YOUR_CHANNEL -t http://localhost:3000/api/webhook
```

Sign in through `/api/auth/github`, install Vett on a test repository, and complete the installation-linking flow. Open a PR and check the worker logs and GitHub review. Use a test repository without confidential code.

## Testing

```bash
bunx tsc --noEmit
bun test ./vett-final.test.ts
```

Run the integration suite against a development database with the API running. It creates a test user. Adjust the test path if moved to `tests/`.

### Observed verification

- TypeScript check completed without reported errors.
- Integration suite: 7 passed, 1 skipped, 0 failed, 67 assertions (observed before the latest installation-route changes).
- Live GitHub and Google OAuth login succeeded.
- Live PR #7 in `vett-test`: initial review and a second review after a new commit both published inline findings.
- Duplicate webhook redelivery and final installation-link/database verification remain pending.


## Testing & Verification

Vett has been tested through automated integration tests
and live GitHub pull request workflows.

### Run Tests

```bash
# TypeScript type checking
bunx tsc --noEmit

# Authentication and API integration tests
bun test ./vett-final.test.ts --timeout 30000

# Live webhook and database verification
bun test ./vett-live.test.ts
```

The live tests require a configured GitHub App,
a test pull request, PostgreSQL, Redis, and
running API and worker processes.

### Verified Functionality

| Feature | Status |
|---|---|
| TypeScript type checking | ✅ Passed |
| Local signup and signin | ✅ Passed |
| GitHub OAuth | ✅ Passed |
| Google OAuth | ✅ Passed |
| OAuth state validation | ✅ Passed |
| Webhook signature verification | ✅ Passed |
| Redis and BullMQ processing | ✅ Passed |
| AI review on new pull requests | ✅ Passed |
| AI review on subsequent commits | ✅ Passed |
| Inline GitHub review comments | ✅ Passed |
| Duplicate webhook protection | ✅ Passed |
| Database review metrics | ✅ Passed |
| Token refresh and logout | ✅ Passed |

### Automated Test Results

| Test Suite | Passed | Failed | Skipped | Assertions |
|---|---:|---:|---:|---:|
| API Integration | 7 | 0 | 1 | 67 |
| Live Integration | 2 | 0 | 0 | 57 |
| **Total** | **9** | **0** | **1** | **124** |

All executed tests passed in the final verification runs.

The skipped duplicate-delivery test is covered separately
by the dedicated live integration suite.

### Duplicate Delivery Verification

Three signed duplicate webhook requests were submitted
for an already-reviewed commit.

- All three requests returned HTTP 200.
- No duplicate database reviews were created.
- No duplicate GitHub reviews were published.
- No duplicate inline comments were created.
- Existing review metrics remained unchanged.

### Observed Review Metrics

| Metric | Result |
|---|---:|
| Pull requests tested | 1 |
| Commits reviewed | 2 |
| Issues identified | 2 |
| Average review latency | 55.84 seconds |
| Total estimated AI cost | $0.00408 |
| Average estimated cost per review | $0.00204 |
| Duplicate webhook deliveries tested | 3 |
| Duplicate reviews generated | 0 |

These results were collected during controlled development
testing and do not represent production-scale performance
benchmarks or exactly-once delivery guarantees.

## Security and limitations

OAuth state validation, hashed refresh tokens, encrypted GitHub tokens and signed webhook verification are implemented. Review jobs are associated with commit SHAs; conditional status updates and duplicate checks reduce stale writes and repeated reviews. These are not guarantees of exactly-once delivery. AI findings require human verification; an empty review is not an approval. Diffs are sent to Gemini, and stored review text may contain code excerpts. No production load or comprehensive security certification is claimed.

## Roadmap

### Completed

- [x] Multi-provider authentication
- [x] Secure GitHub webhook processing
- [x] Asynchronous review pipeline
- [x] Gemini AI integration
- [x] Commit-specific inline reviews
- [x] Retry and stale-commit protection mechanisms
- [x] Duplicate webhook verification
- [x] Database review metrics verification
- [x] Automated integration testing

### Future Improvements

- [ ] Next.js observability dashboard
- [ ] Review feedback and acceptance tracking
- [ ] CI/CD pipeline
- [ ] Production deployment
- [ ] Advanced concurrency and failure-recovery testing
- [ ] Production-scale performance benchmarking


## Documentation

- [Product Requirements Document](docs/PRD.md)
- [Architecture Decision Record](docs/ADR.md)



