# Production launch checklist

## Required infrastructure
- PostgreSQL with migrations and encrypted backups
- Redis for cache, rate limits and queues
- S3-compatible object storage with private buckets and signed URLs
- TLS, secure cookies, CSRF protection where applicable, strict CORS, CSP and security headers
- Secrets manager; never commit API keys
- Centralized logs, metrics, tracing and alerting
- WAF + bot/rate limiting
- Background workers for verification and scoring
- Database row-level authorization / tenant isolation

## Required integrations
- KYC/identity provider for real identity checks
- Email verification provider
- Domain/DNS verification
- OAuth integrations for GitHub/LinkedIn/etc. with explicit user consent and provider policy compliance
- Payment processor for Pro/Business/API billing
- Optional business registry and credential providers
- Optional verifiable credential / DID infrastructure

## Trust & legal
- Consent screens for every data source
- Data minimization and retention controls
- User export and deletion
- Claim correction/appeal workflow
- Human review for adverse decisions
- Do not infer protected characteristics
- Never describe the score as a statement of a person's moral character
- Terms, privacy policy, acceptable-use policy, dispute policy and transparency policy

## Security
- Hash API keys; show plaintext only once
- Rotate/revoke keys
- Encrypt sensitive evidence at rest
- Verify webhook signatures
- Idempotency keys for transactions
- Append-only audit log with integrity checks
- Backups and disaster recovery test
- Pen test before launch

## Billing
Plans in the MVP are placeholders. Connect a payment provider and create server-side entitlements before charging users.
