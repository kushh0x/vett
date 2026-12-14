# Vett — Product Requirements Document

## Problem

Reviewing growing volumes of pull requests consumes developer time. Vett aims to assist reviewers by identifying actionable defects in changed code and presenting findings in the existing GitHub workflow.

## Target users

Developers, repository maintainers and engineering teams who want automated review assistance and visibility into AI usage.

## Product goals

- Automatically review new and updated pull requests.
- Provide actionable, line-specific findings where possible.
- Keep AI processing outside the webhook request lifecycle.
- Make review status, estimated cost and latency available for inspection.
- Preserve human responsibility for merge and security decisions.

## Functional requirements

| Requirement | Status |
|---|---|
| Local, GitHub and Google authentication | Implemented; live OAuth verified |
| GitHub App installation and ownership linking | Final linking verification pending |
| Signed PR webhook ingestion | Implemented and tested |
| Background processing of PR diffs | Live tested |
| Structured Gemini findings and GitHub reviews | Live tested on two commits |
| Review history and cost/latency APIs | Implemented; final metric verification pending |
| Retry and duplicate protection | Implemented mechanisms; further tests pending |
| Next.js dashboard | Planned |
| Review acceptance/feedback tracking | Planned |

## User journey

1. Sign in to Vett and install the GitHub App on a selected repository.
2. Open or update a pull request.
3. Vett receives the webhook, stores metadata and queues a review.
4. A worker retrieves the diff, asks Gemini for findings and validates the response.
5. Vett publishes comments and records review results and metrics.
6. A future dashboard presents review history, status and usage trends.

## Data and privacy

Persist user identities, repository and PR metadata, commit identifiers, review text, estimated cost, latency and processing status. Raw source files are not intended to be archived; review text can still contain sensitive excerpts. Diffs are transmitted to Gemini. Use authorized repositories and document data retention and provider policies before production deployment.

## Success criteria

- New and updated PRs produce reviews associated with their commit.
- Invalid webhook signatures are rejected.
- Duplicate deliveries do not produce additional reviews in tested scenarios.
- Failures are observable and retryable where appropriate.
- Users can inspect review history and estimated usage.

These are acceptance criteria, not claims that all scenarios have passed.

## Out of scope for the MVP

Automatic merges, guaranteed vulnerability detection, organization-wide authorization, automated proof of ROI and production availability guarantees. A resolved GitHub conversation alone is not proof that an AI finding was accepted or fixed.
