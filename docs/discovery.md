# Dellivery NDR Rescue — Discovery

## Users and problems

- **Delivery operations agents** need to resolve failed deliveries quickly, but manual calls and fragmented carrier updates make it hard to handle address errors, reattempts, refusals and opt-outs consistently.
- **Customers** may miss delivery calls, have an incomplete address, or be unable to receive a parcel at the attempted time. They need a simple way to choose a next step in their preferred language.
- **Operations leads** need shipment-level progress, contact and resolution timing, and a safe way to take over complex cases.

## Existing NDR process

A carrier records a failed delivery and a reason code. Operations typically contacts the customer, gathers a correction or delivery preference, and updates the TMS manually. If the customer declines, the shipment may be returned to origin. Contact history and action status can be split across systems, making follow-up and reporting difficult.

## Proposed solution

Dellivery presents NDR shipments in an operator dashboard and guides customer conversations through a stateful WhatsApp-style workflow. The agent validates address fields, PIN-code serviceability, dates and delivery slots before requesting a mock-TMS write. Shipment timelines record contact, conversation, resolution and operator-assignment events. Human takeover pauses automated responses until an operator releases the shipment.

## Scope

- Mock TMS shipment list, state changes and timestamped event timeline.
- Wrong-address correction, reattempt scheduling, refusal/RTO, prepaid conversion and opt-out flows.
- English, Hindi, Hinglish and Tamil responses.
- Operator search, status filters, human takeover and operational metrics.

## Non-scope

- Gemini or other generative-AI integration.
- Live WhatsApp delivery, carrier integrations, production TMS writes, or durable conversation storage.
- Automated decisions beyond the explicit, validated conversation choices.

## Success metrics

- **Contacted rate:** shipments with a `CUSTOMER_CONTACTED` event ÷ total NDR shipments.
- **Resolution rate:** shipments with a successful address update, reattempt, prepaid conversion or RTO event ÷ total NDR shipments.
- **Rescued percentage:** shipments with a successful address update, reattempt or prepaid conversion ÷ total NDR shipments. RTO is resolved but not counted as rescued.
- **Average time to resolve:** mean time from `NDR_CREATED` to the first successful resolution event.

Metrics are computed from backend shipment statuses and timeline timestamps; empty resolution data is shown as unavailable rather than estimated.

## Risks and mitigations

- **Mock data is volatile:** shipment changes, conversations and reminders are held in memory and reset when the server restarts. Use a persistent store before a production rollout.
- **Ambiguous or invalid customer input:** validate each required field and confirmation, and do not call the TMS for unsupported choices.
- **Language misunderstandings or exceptional cases:** keep prompts explicit and allow an operator to take over; automated replies stop while takeover is active.
- **Mock PIN serviceability and four sample shipments are not representative:** treat dashboard rates as prototype signals, not operational forecasts; validate against real carrier data before launch.
- **Customer data exposure:** limit retained data and apply access controls and retention policies before connecting live messaging or TMS accounts.
