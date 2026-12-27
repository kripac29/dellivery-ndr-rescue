# Dellivery NDR Rescue — Discovery

## 1. Users and Problems

- **Delivery operations agents** need to resolve failed deliveries quickly. Manual calls and fragmented carrier updates make it difficult to handle address errors, reattempts, refusals and opt-outs consistently.
- **Customers** may miss delivery calls, have incomplete addresses, or be unavailable during delivery. They need a simple way to choose a resolution in their preferred language.
- **Operations leads** need shipment-level progress, contact and resolution timing, and a safe way to take over complex cases.

## 2. Existing NDR Process

A carrier records a failed delivery with a reason code. Operations typically contacts the customer, gathers an address correction or delivery preference, and updates the Transport Management System (TMS). If the customer declines delivery, the shipment may be returned to origin.

Manual follow-ups can be time-consuming, while contact history and action status may be fragmented across systems.

## 3. Proposed Solution

Dellivery NDR Rescue is an AI-assisted delivery recovery system consisting of a customer conversation agent and an operations dashboard.

When an NDR shipment is received, the backend retrieves shipment details from the TMS and initiates a customer conversation through an evaluator-compatible messaging API.

The conversation workflow supports:
- Delivery reattempt scheduling.
- Wrong-address correction with PIN-code serviceability validation.
- Customer refusal and RTO confirmation.
- COD-to-prepaid conversion.
- STOP-based customer opt-out.

Google Gemini assists with interpreting ambiguous customer inputs, while deterministic conversation logic controls validation, state transitions and TMS actions.

The system supports mock and live TMS modes. Confirmed customer decisions are written back through documented TMS operations. Shipment timelines and conversation histories provide operational visibility.

The dashboard supports shipment search, status filtering, conversation review, human takeover and operational metrics.

## 4. Scope

- Mock and live TMS integration.
- NDR shipment retrieval and shipment-level timeline.
- Reattempt scheduling and confirmation.
- Wrong-address correction and PIN-code serviceability validation.
- Refusal, RTO, prepaid conversion and opt-out workflows.
- English, Hindi, Hinglish and Tamil conversation support.
- Gemini-assisted interpretation of ambiguous inputs with deterministic fallback.
- Operations dashboard with shipment search, filters, conversation history, human takeover and metrics.
- Idempotency protection for supported TMS write operations.

## 5. Non-Scope

- Production WhatsApp Business messaging and live carrier integrations.
- Voice calling and automated outbound voice recovery.
- Persistent database-backed conversation storage.
- Production-scale multi-brand onboarding and configuration management.
- Autonomous decisions beyond validated customer choices and permitted actions.

## 6. Success Metrics

- **Contacted Rate:** Shipments with a CUSTOMER_CONTACTED event divided by total NDR shipments.
- **Resolution Rate:** Shipments with a successful address update, reattempt, prepaid conversion or RTO event divided by total NDR shipments.
- **Rescued Percentage:** Shipments with a successful address update, reattempt or prepaid conversion divided by total NDR shipments. RTO is resolved but is not counted as rescued.
- **Average Time to Resolve:** Mean time between NDR creation and the first successful resolution event.

Metrics are calculated using backend shipment statuses and timeline timestamps. Missing resolution data is shown as unavailable rather than estimated.

## 7. Risks and Mitigations

- **In-memory storage:** Conversations, reminders and mock shipment changes may be lost when the server restarts. A persistent database is required before production rollout.
- **Ambiguous customer input:** Validate required fields, dates, PIN codes and customer confirmation before triggering TMS actions.
- **Language misunderstandings:** Use explicit prompts, deterministic validation and human takeover for exceptional cases.
- **TMS availability and rate limits:** Apply retries, backoff, request and dashboard deadlines, and pagination cursor validation; preserve idempotency protection for supported write operations.
- **Prototype limitations:** Mock data and sample shipments are not representative of actual delivery operations. Validate performance using real operational datasets before rollout.
- **Customer data exposure:** Mask sensitive information in logs and AI prompts, apply access controls and define retention policies before production messaging integration.

