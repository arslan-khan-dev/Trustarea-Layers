# Trustera — Evidence-based Trust Network

Trustera is a production-oriented MVP for portable, evidence-backed reputation across people, businesses, transactions and AI agents.

## Included
- Public Trust Passport profiles
- Evidence Graph and claim lifecycle: verified / partially_verified / unverified / contradicted / revoked
- Deterministic Trust Score engine (identity, professional history, work verification, transaction history, references, consistency, risk)
- Verification reports with evidence trails
- Business/vendor/candidate verification foundations
- AI Agent Passport: owner, purpose, capabilities, permissions, spending limit, runtime/model, reputation, revocation
- Immutable-style append-only audit/event ledger with hashes and chain integrity
- API key authentication and API endpoints for person/business/agent verification
- Billing plan catalog and usage metering hooks
- Privacy-by-default public profile projection
- Demo seed data and a zero-dependency browser UI

## Run
```bash
npm start
```
Open http://localhost:3000

Demo profiles:
- http://localhost:3000/p/arslan
- http://localhost:3000/p/demo-business
- http://localhost:3000/p/demo-agent

Demo API key:
`tr_demo_123456789`

## Production hardening required before accepting real users/payments/KYC
This repo deliberately uses a JSON file store so it runs with zero dependencies in this environment. Replace `src/store.js` with PostgreSQL/Drizzle, object storage, a real KYC provider, Stripe/Paddle, email/SMS provider, secrets manager, WAF/rate limiter and a real identity/credential provider. Never use the demo API key or local JSON store in production.

See `docs/PRODUCTION.md` and `docs/ARCHITECTURE.md`.
