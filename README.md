# 🛍️ WA.Shop — WhatsApp E-commerce Automation Assistant

> A complete, beginner-friendly portfolio project demonstrating an automated WhatsApp e-commerce chatbot, webhook ingestion system, order management dashboard, and live Google Sheets integration built using **React**, **Node.js + Express**, and **pure JavaScript**.

---

## 📌 Project Overview

**WA.Shop** simulates a production-grade WhatsApp customer ordering journey for an e-commerce store. It greets shoppers, presents an interactive product catalog, guides product selection, validates order quantities and customer contact details, enforces strict explicit confirmation before creating an order, and allows shoppers to track order status anytime using a unique Order ID.

The backend exposes a **Meta-compliant Webhook system** (`GET /webhook` verification challenge and `POST /webhook` event processing) with a decoupled adapter architecture designed to connect to the official **Meta WhatsApp Cloud API**.

> **⚠️ Meta Cloud API Status Notice:**<br>
The Meta WhatsApp Cloud API adapter (`metaWhatsApp.js`), payload parsers (text, quick-reply buttons, interactive lists), HMAC SHA-256 signature validation, and webhook challenge handlers are **fully implemented and tested**. However, **live end-to-end delivery to real WhatsApp devices is currently pending due to a Meta Business Account review/lock**. The project provides a 100% operational, real-time **WhatsApp Web Simulator** that executes the identical flow engine, persistence logic, and webhook routes locally without requiring active Meta approval.

---

## 🌟 Key Features

1. **WhatsApp Customer Chat Simulator:**
   * WhatsApp-inspired web chat interface with message history, typing indicators, and formatted bubble replies.
   * Contextual quick-reply action chips and an interactive product catalog preview modal.
   * Real-time session reset and status query commands (`STATUS WA-xxxx`).

2. **State Machine Chatbot Engine:**
   * Strict Finite State Machine (FSM) enforcing conversational progression: `GREETING` → `AWAITING_PRODUCT` → `AWAITING_QUANTITY` → `AWAITING_NAME` → `AWAITING_PHONE` → `AWAITING_ADDRESS` → `AWAITING_CONFIRMATION` → `ORDER_PLACED`.
   * **Explicit Confirmation Guard:** An order is *never* placed without the customer explicitly sending `CONFIRM` (or `1`).
   * Input validation with friendly recovery suggestions for invalid quantities, short names, malformed phone numbers, and insufficient inventory.
   * Global commands: `MENU`, `RESTART`, `CANCEL`, and `STATUS <orderId>` can be triggered at any point without breaking the flow.

3. **Admin Order Dashboard:**
   * Live operational metrics (Total Orders, Pending, Shipped, Delivered, Total Revenue).
   * Searchable and filterable orders table with modal view for detailed customer and item information.
   * Live fulfillment status updater (`PENDING` → `PROCESSING` → `SHIPPED` → `DELIVERED` → `CANCELLED`).
   * **Automatic Stock Restoration:** Changing an order to `CANCELLED` safely restores inventory to product stock exactly once.

4. **Live Google Sheets Integration (Outbound Sync):**
   * **Order Append:** Confirmed orders are appended as new rows to Google Sheets via Google Sheets API v4 using Service Account JWT authentication.
   * **Status Updates:** Updating an order's fulfillment status in the Admin Dashboard automatically updates **Column I (Status)** in the matching Google Sheet row without creating duplicate rows.
   * **Sync Directionality:** Synchronization is strictly outbound from WA.Shop to Google Sheets (edits made directly inside Google Sheets do not sync back into the application database).
   * **Local Database Fallback:** If credentials are not configured or the Google API is unreachable, orders remain safely stored in the local database with an explicit `NOT_CONFIGURED` status—never reporting false synchronization.

5. **Webhook Ingestion & Security:**
   * `GET /webhook`: Meta-compliant webhook verification challenge with token validation.
   * `POST /webhook`: Ingestion supporting Meta Cloud API payloads, interactive button replies, list replies, and direct simulator payloads.
   * **HMAC SHA-256 Verification:** Validates `X-Hub-Signature-256` using timing-safe comparison when `META_APP_SECRET` is configured.
   * **Deduplication:** Prevents duplicate processing of repeated WhatsApp `wamid` message deliveries.
   * **Interactive Webhook Inspector:** Admin panel to inspect received webhook logs, payload headers, and dispatch test events.

6. **Automated Testing Suite:**
   * **23 automated tests** with 100% pass rate using Node's native test runner (`node:test`) covering conversational flow, edge cases, signature validation, deduplication, and Google Sheets synchronization.

---

## 🛠️ Tech Stack

* **Frontend:** React 18, Vite, Plain JavaScript (ES Modules), CSS3 (Modern WhatsApp-inspired theme)
* **Backend:** Node.js (v18+), Express 4, Native `fetch`, Native `node:crypto`
* **Storage:** File-backed Atomic JSON Database (`storage.js`) with ACID-like atomic rename writes and stock protection
* **Integrations:**
  * **Google Sheets API v4** (RSA-SHA256 JWT auth via Service Account)
  * **Meta WhatsApp Cloud API Adapter** (ready for webhook events and outbound messaging)
* **Testing:** Node.js native test runner (`node:test` & `node:assert/strict`)

---

## 🏗️ Architecture & Project Structure

```text
WA-Shop/
├── .gitignore                             # Root Git exclusion rules
├── package.json                           # Root workspace orchestrator scripts
├── README.md                              # Complete project documentation
│
├── client/                                # Frontend (React + Vite)
│   ├── public/
│   │   └── favicon.svg
│   ├── src/
│   │   ├── components/
│   │   │   ├── chat/                      # WhatsApp Chat Simulator
│   │   │   │   ├── CatalogModal.jsx       # Interactive product selection modal
│   │   │   │   ├── ChatHeader.jsx         # Chat header with bot status & quick reset
│   │   │   │   ├── ChatSimulator.jsx      # Simulator container
│   │   │   │   ├── MessageInput.jsx       # Chat input with send button
│   │   │   │   ├── MessageList.jsx        # Bubbles with WhatsApp markdown rendering
│   │   │   │   └── QuickReplies.jsx       # Contextual action chips
│   │   │   ├── dashboard/                 # Admin Order Dashboard
│   │   │   │   ├── MetricsCards.jsx       # KPI metric cards (Orders, Revenue)
│   │   │   │   ├── OrderDetailsModal.jsx  # Detailed order view & status changer
│   │   │   │   ├── OrdersTable.jsx        # Searchable & filterable orders table
│   │   │   │   └── WebhookInspector.jsx   # Live webhook log inspector & tester
│   │   │   └── common/
│   │   │       ├── Navbar.jsx             # Top bar navigation & mode pill
│   │   │       └── StatusBadge.jsx        # Order status badge component
│   │   ├── services/
│   │   │   └── api.js                     # Centralized API service
│   │   ├── App.jsx                        # Main layout coordinator
│   │   ├── main.jsx                       # React entry point
│   │   └── index.css                      # Global responsive stylesheet
│   ├── index.html
│   ├── vite.config.js                     # Vite proxy setup for backend
│   └── package.json
│
└── server/                                # Backend (Node.js + Express)
    ├── .env.example                       # Documented environment template
    ├── package.json
    └── src/
        ├── app.js                         # Express application setup & middleware
        ├── index.js                       # Server entry point
        ├── config/
        │   └── env.js                     # Centralized environment validation
        ├── data/
        │   ├── products.json              # 6 seed products with stock & pricing
        │   └── storage.js                 # Atomic JSON database engine
        ├── chatbot/
        │   ├── stateMachine.js            # State definitions & validation logic
        │   ├── messageTemplates.js        # WhatsApp-formatted message copy
        │   └── flowEngine.js              # State machine executor & message handler
        ├── services/
        │   ├── googleSheets.js            # Google Sheets API adapter (append & status sync)
        │   ├── metaWhatsApp.js            # Meta WhatsApp Cloud API adapter
        │   └── webhookLogger.js           # Webhook event store
        ├── routes/
        │   ├── chatRoutes.js              # POST /api/chat/message (Simulator API)
        │   ├── inspectorRoutes.js         # GET/DELETE /api/webhooks/events
        │   ├── orderRoutes.js             # GET/PATCH /api/orders (Admin API)
        │   ├── productRoutes.js           # GET /api/products
        │   └── webhookRoutes.js           # GET & POST /webhook (Meta-compatible)
        └── tests/
            ├── chatbot.test.js            # 16 chatbot flow & webhook test cases
            ├── googleSheets.test.js       # 7 Google Sheets sync test cases
            └── live_probe.js              # Live runtime connection verification probe
```

---

## 🔄 Conversation Flow (State Machine)

The chatbot uses a strict state machine to guide customers through the ordering funnel:

```
[Customer Message: 'hi', 'restart', 'menu']
                       │
                       ▼
                 ┌───────────┐
                 │  GREETING │
                 └─────┬─────┘
                       │ User selects "1" (Catalog)
                       ▼
             ┌──────────────────┐
             │ AWAITING_PRODUCT │
             └─────────┬────────┘
                       │ Valid Product Number (e.g. 1)
                       ▼
             ┌───────────────────┐
             │ AWAITING_QUANTITY │ ◄── Rejects <= 0, non-numbers, or > stock
             └─────────┬─────────┘
                       │ Valid Quantity (e.g. 2)
                       ▼
             ┌───────────────────┐
             │   AWAITING_NAME   │ ◄── Rejects < 2 chars or digits only
             └─────────┬─────────┘
                       │ Valid Customer Name
                       ▼
             ┌───────────────────┐
             │  AWAITING_PHONE   │ ◄── Rejects < 7 digits or invalid format
             └─────────┬─────────┘
                       │ Valid Phone Number
                       ▼
             ┌───────────────────┐
             │ AWAITING_ADDRESS  │ ◄── Rejects < 5 characters
             └─────────┬─────────┘
                       │ Valid Delivery Address
                       ▼
          ┌──────────────────────────┐
          │  AWAITING_CONFIRMATION   │ ── Displays Order Summary
          └──────┬────────────┬──────┘
                 │            │
    User replies │            │ User replies
       "CONFIRM" │            │ "CANCEL"
                 ▼            ▼
          ┌─────────────┐ ┌──────────┐
          │ ORDER_PLACED│ │ GREETING │ (Draft discarded, 0 orders created)
          └─────────────┘ └──────────┘
```

---

## 🚀 Quick Start & Installation

### 1. Prerequisites
* **Node.js** (v18 or newer; tested on Node v20/v22/v24)
* **npm** (v9 or newer)

### 2. Installation
From the root project directory:

```bash
# 1. Install root workspace dependencies
npm install

# 2. Install server dependencies
cd server
npm install

# 3. Install client dependencies
cd ../client
npm install

# Return to root directory
cd ..
```

### 3. Environment Configuration
Copy the provided environment template:

```bash
cp server/.env.example server/.env
```

Default contents of `server/.env.example`:
```ini
# Server Port
PORT=5000

# Meta WhatsApp Cloud API Settings (Optional - local simulation active by default)
META_VERIFY_TOKEN=wa_shop_verify_secret_token_123
META_APP_SECRET=
META_ACCESS_TOKEN=
META_PHONE_NUMBER_ID=

# Google Sheets API Settings (Optional - local database fallback active by default)
GOOGLE_SERVICE_ACCOUNT_EMAIL=
GOOGLE_PRIVATE_KEY=
GOOGLE_SHEET_ID=
```

> **Note:** Zero configuration is required to run WA.Shop! Without external credentials, the project runs in complete **Local Simulation Mode** with file-backed persistence and local fallback.

### 4. Running the Application
Open two separate terminal windows:

**Terminal 1 — Backend API Server:**
```bash
npm run server
# Backend starts on http://localhost:5000
```

**Terminal 2 — Frontend Client:**
```bash
npm run client
# Frontend starts on http://localhost:3000
```

Open your browser to **[http://localhost:3000](http://localhost:3000)** to interact with both the WhatsApp Simulator and the Admin Dashboard.

---

## 🧪 Automated Testing

WA.Shop includes **23 comprehensive automated tests** built with Node.js native test runner (`node:test` & `node:assert/strict`).

Run the test suite:
```bash
npm test
```

### Test Coverage Highlights
* **Product Selection:** Selects catalog items, transitions state, and handles invalid inputs gracefully.
* **Quantity Validation:** Rejects negative numbers, zero, text, and quantities exceeding stock.
* **Customer Info Validation:** Enforces valid names (min 2 chars), phone numbers (7–15 digits), and addresses.
* **Order Placement & Idempotency:** Guarantees orders are created only upon explicit `CONFIRM`; prevents duplicate orders if confirmation is clicked or sent repeatedly.
* **Order Cancellation:** Clears in-flight drafts without writing an order.
* **Stock Exhaustion Fallback:** Recovers gracefully if stock is exhausted before confirmation without server errors.
* **Cancellation Inventory Restoration:** Restores stock to the catalog exactly once when an order is cancelled.
* **Webhook Challenge:** Verifies Meta `hub.challenge` handshake with correct and incorrect verify tokens.
* **Webhook Payload Processing:** Validates official Meta message format, interactive button replies, and deduplication of repeated `wamid` IDs.
* **HMAC Signature Validation:** Enforces timing-safe `X-Hub-Signature-256` validation when `META_APP_SECRET` is set.
* **Google Sheets Synchronization:** Tests order status updates, missing order IDs (`NOT_FOUND`), duplicate row matching, and graceful fallback on API errors.

---

## 📊 Live Google Sheets Setup Guide

WA.Shop provides outbound synchronization to Google Sheets: newly confirmed orders are appended as rows, and Admin Dashboard status updates reflect immediately in Column I of the corresponding spreadsheet row. (Edits made directly in Google Sheets do not sync back to the application database).

### Setup Instructions
1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Enable the **Google Sheets API**.
3. Create a **Service Account** under **IAM & Admin > Service Accounts** and generate a JSON Key.
4. Create a new Google Spreadsheet with the following header row in **Row 1**:
   ```text
   Order ID | Created At | Customer Name | Phone | Address | Product | Quantity | Total Price | Status
   ```
5. Share the spreadsheet with your Service Account's email address as **Editor**.
6. In `server/.env`, set:
   ```ini
   GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@your-project.iam.gserviceaccount.com
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   GOOGLE_SHEET_ID=your_spreadsheet_id_from_url
   ```
7. When an order is confirmed, WA.Shop automatically appends a row. When an admin updates an order's status (e.g. `PENDING` → `DELIVERED`), WA.Shop finds the matching Order ID in Column A and updates Column I in-place without duplicating rows.

---

## 📡 REST API & Webhook Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health & integration mode (`LIVE` vs `SIMULATION` / `LOCAL_FALLBACK`) |
| `POST` | `/api/chat/message` | Sends a message from the simulator (`{ sessionId, message }`) |
| `GET` | `/api/chat/session/:id` | Fetches conversation state & message history |
| `POST` | `/api/chat/reset` | Resets active conversation session |
| `GET` | `/api/products` | Lists all catalog products with available stock |
| `GET` | `/api/orders` | Lists all orders (supports `?status=...&search=...`) |
| `GET` | `/api/orders/stats` | Returns KPI statistics (total, pending, shipped, revenue) |
| `PATCH` | `/api/orders/:id/status` | Updates order fulfillment status & syncs to Google Sheets |
| `GET` | `/webhook` | Meta webhook verification handshake (`hub.mode`, `hub.challenge`) |
| `POST` | `/webhook` | Ingests incoming WhatsApp messages or simulator events |
| `GET` | `/api/webhooks/events` | Fetches recorded webhook event logs |
| `DELETE`| `/api/webhooks/events` | Clears recorded webhook event logs |

---

## 🔒 Security & Privacy Practices

* **No Credentials in Version Control:** Secrets, service account private keys, and environment variables are strictly ignored via `.gitignore`.
* **Timing-Safe HMAC Verification:** Meta webhook signatures are verified using `crypto.timingSafeEqual` to protect against timing attacks.
* **Customer Data Isolation:** Runtime order records and customer information are persisted to local storage (`server/data/db.json`), which is explicitly excluded from source control.
* **No False Sync Claims:** If external APIs are unavailable or unconfigured, the application explicitly reports `NOT_CONFIGURED` or `LOCAL_FALLBACK` rather than masking failures.

---

## 🤝 Authorship & AI-Assisted Implementation

This project was conceived, architected, and developed by **Ruturaj** as a comprehensive portfolio project demonstrating WhatsApp automation, state machine design, webhook ingestion, and third-party API integration.

**AI Collaboration:**<br>
Implementation, test generation, security auditing, and iterative refactoring were conducted with the assistance of advanced AI pair-programming tools (Google Antigravity / Gemini). All architectural decisions, state machine boundaries, test validations, and integration workflows were directed, reviewed, and verified through real runtime evidence.

---

## 📄 License

MIT License. Designed for portfolio, educational, and technical demonstration purposes.
