# Trustera architecture

Target production architecture:

Next.js + TypeScript web/mobile clients
        |
API Gateway / NestJS
        |
+-- Identity Service
+-- Verification Service
+-- Evidence Service
+-- Reputation Service
+-- Trust Score Engine
+-- Risk Engine
+-- Agent Service
+-- Billing Service
+-- Notification Service
+-- Audit/Event Service
        |
PostgreSQL + Redis + Object Storage + OpenSearch + Queue

Core event types:
USER_VERIFIED, COMPANY_VERIFIED, PROJECT_VERIFIED, REFERENCE_VERIFIED,
CLAIM_CREATED, CLAIM_REVOKED, DISPUTE_OPENED, DISPUTE_RESOLVED,
AGENT_REGISTERED, AGENT_AUTHORIZED, AGENT_REVOKED, TRANSACTION_COMPLETED.

The LLM must explain structured evidence; it must never directly determine the trust score.
