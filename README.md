# Vett — AI-Powered GitHub PR Reviewer

An event-driven backend that automatically reviews GitHub pull requests using Google Gemini. Vett analyzes code changes for bugs, security vulnerabilities and problematic coding practices, then publishes actionable feedback directly on GitHub.

Built with TypeScript, Express, Bun, PostgreSQL, Redis and BullMQ.

**Project status:** Working backend MVP. Frontend dashboard planned.

## Features

- Local authentication and GitHub/Google OAuth.
- JWT-based authentication with HTTP-only cookies.
- GitHub App integration with signed webhook verification.
- Asynchronous pull request reviews using Redis and BullMQ.
- AI-generated findings with LOW, MEDIUM and HIGH severity levels.
- Structured AI response validation using Zod.
- Commit-specific inline GitHub reviews with general-comment fallback.
- Duplicate-review protection, retry handling and stale-commit checks.
- Review history, estimated AI cost and latency tracking.

## System Architecture

```mermaid
flowchart TD
    GH[GitHub] -->|Signed webhook| API[Express API]
    API -->|Persist PR metadata| DB[(PostgreSQL)]
    API -->|Enqueue review job| Q[Redis / BullMQ]
    Q --> W[Review Worker]
    W -->|Fetch PR diff| GH
    W -->|Analyze code changes| AI[Google Gemini]
    AI -->|Structured findings| W
    W -->|Persist review and metrics| DB
    W -->|Publish feedback| GH
    Client[API Client] -->|Authenticated requests| API
```

### Review Workflow

1. A developer opens a pull request or pushes a new commit.
2. GitHub sends a signed webhook to the Express API.
3. The API verifies the signature and stores pull request metadata in PostgreSQL.
4. A review job containing the pull request ID and commit SHA is added to BullMQ.
5. The background worker fetches the pull request diff and sends it to Gemini.
6. AI findings are validated against a structured schema.
7. Review findings, estimated cost and processing latency are persisted.
8. The worker publishes feedback on GitHub and updates the pull request status.

### Why asynchronous processing?

AI inference and GitHub API requests can take significantly longer than a normal HTTP request. Separating webhook ingestion from review processing keeps the API responsive and allows background jobs to be retried independently.

## Tech Stack

| Layer | Technology |
|---|---|
| Language | TypeScript |
| Runtime | Bun |
| Backend | Express.js |
| Database | PostgreSQL (Neon) |
| ORM | Prisma 7 |
| Queue | Redis, BullMQ |
| AI | Google Gemini |
| GitHub integration | GitHub App, Octokit |
| Authentication | JWT, GitHub OAuth, Google OAuth |
| Security | Argon2, HMAC-SHA256, AES-256-GCM |
| Validation | Zod |

## Core Engineering Decisions

| Decision | Purpose |
|---|---|
| Separate API and worker | Keep long-running AI tasks outside the HTTP request lifecycle |
| PostgreSQL persistence | Store users, repositories, pull requests, reviews and metrics |
| Redis and BullMQ | Manage background jobs and retries |
| Commit-specific reviews | Associate findings with the relevant version of a pull request |
| Duplicate-review checks | Reduce repeated processing and duplicate GitHub feedback |
| Conditional status updates | Reduce stale writes when newer commits arrive |
| Structured AI output | Validate findings before publishing them |
| GitHub App authentication | Access repositories through scoped installation permissions |

## Database Design

```mermaid
erDiagram
    User ||--o{ Repository : owns
    User ||--o{ Tokens : has
    Repository ||--o{ PullRequest : contains
    PullRequest ||--o{ Review : receives
```

The diagram shows the primary relationships, not the complete Prisma schema. See [`prisma/schema.prisma`](prisma/schema.prisma) for the full data model.

Reviews are associated with commit SHAs, allowing multiple versions of a pull request to retain separate review records.

## Project Structure

```text
vett/
├── docs/
│   ├── ADR.md
│   └── PRD.md
├── prisma/
│   ├── migrations/
│   └── schema.prisma
├── src/
│   ├── middleware/
│   │   ├── auth.ts
│   │   └── oauth-state.ts
│   ├── routes/
│   │   ├── auth-routes.ts
│   │   ├── dashboard-routes.ts
│   │   └── webhook-routes.ts
│   ├── utils/
│   │   ├── encryption.ts
│   │   └── token.ts
│   ├── cron.ts
│   ├── db.ts
│   ├── index.ts
│   ├── passport.ts
│   ├── queue.ts
│   └── worker.ts
├── .env.example
├── prisma7.config.ts
├── package.json
├── bun.lock
└── tsconfig.json
```

## Getting Started

### Prerequisites

- Bun
- PostgreSQL database
- Redis (Docker can be used for local development)
- GitHub App and separate GitHub OAuth App
- Google OAuth credentials
- Gemini API key

### 1. Clone the repository

```bash
git clone https://github.com/kushh0x/vett.git
cd vett
bun install
```

### 2. Configure environment variables

```bash
cp .env.example .env
```

Fill in the required database, Redis, JWT, GitHub, Google OAuth and Gemini configuration values using `.env.example` and the current source as references.

Generate a 32-byte encryption key:

```bash
openssl rand -hex 32
```

Store the GitHub App private key locally and configure its path in `.env`. Never commit environment files or private keys.

### 3. Start Redis

```bash
docker run -d --name vett-redis -p 127.0.0.1:6379:6379 redis
```

For an existing container, use `docker start vett-redis`.

### 4. Set up the database

```bash
bunx prisma migrate dev --config prisma7.config.ts
bunx prisma generate --config prisma7.config.ts
```

### 5. Start the backend

```bash
bun run src/index.ts
```

### 6. Start the review worker

In a separate terminal:

```bash
bun run src/worker.ts
```

The queue module is imported by the API and does not require a separate process.

## GitHub App Configuration

Configure the GitHub App with the following repository permissions:

| Permission | Access |
|---|---|
| Contents | Read-only |
| Metadata | Read-only |
| Pull requests | Read and write |

Subscribe to pull request events and configure the webhook secret to match the backend.

Local callback and setup URLs:

| Configuration | URL |
|---|---|
| GitHub OAuth callback | `http://localhost:3000/api/auth/github/callback` |
| Google OAuth callback | `http://localhost:3000/api/auth/google/callback` |
| GitHub App setup URL | `http://localhost:3000/api/auth/github/setup` |
| Webhook endpoint | `http://localhost:3000/api/webhook` |

For local webhook forwarding, configure a Smee channel as the GitHub App webhook URL:

```bash
bunx --package smee-client smee -u https://smee.io/YOUR_CHANNEL -t http://localhost:3000/api/webhook
```

Sign in through `/api/auth/github`, install the GitHub App on a development repository and complete the installation-linking flow. Open a pull request to trigger a review.

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| POST | `/api/auth/signup` | Register a user |
| POST | `/api/auth/signin` | Authenticate a user |
| POST | `/api/auth/logout` | End a session |
| POST | `/api/auth/refresh` | Refresh access token |
| GET | `/api/auth/me` | Authenticated user endpoint |
| GET | `/api/auth/github` | Start GitHub OAuth |
| GET | `/api/auth/google` | Start Google OAuth |
| GET | `/api/auth/github/install` | Start GitHub App installation |
| GET | `/api/dashboard/stats` | Retrieve review metrics |
| GET | `/api/dashboard/reviews` | Retrieve review history |
| POST | `/api/webhook` | Receive signed GitHub events |

Dashboard endpoints require authentication. Webhook requests require a valid GitHub signature.

## Security

- Password hashing using Argon2.
- HTTP-only JWT cookies and hashed refresh tokens.
- OAuth state validation to mitigate CSRF attacks.
- HMAC-SHA256 webhook signature verification.
- AES-256-GCM encryption for stored GitHub tokens.
- Structured validation of AI-generated findings.

Pull request diffs are sent to Google Gemini for analysis. Review records may contain code excerpts. Use repositories whose code you are authorized to share with the AI provider.

## Current Limitations

- The frontend dashboard is not included in this backend MVP.
- AI-generated findings can contain false positives and require human verification.
- Duplicate-review checks and retries do not guarantee exactly-once delivery across PostgreSQL, Redis and GitHub.
- Concurrent webhook processing and partial failures require further hardening.
- Review latency and cost depend on diff size and external API performance.
- Production-scale performance and security certification are not claimed.

## Roadmap

- [ ] Frontend dashboard for review history and analytics
- [ ] Review feedback and acceptance tracking
- [ ] Improved concurrency and failure recovery
- [ ] CI/CD pipeline
- [ ] Production deployment and monitoring

## Documentation

- [Product Requirements Document (PRD)](docs/PRD.md)
- [Architecture Decision Record (ADR)](docs/ADR.md)
