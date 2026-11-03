# 🛍️ WA.Shop — WhatsApp E-commerce Automation Assistant

> A complete, beginner-friendly portfolio project demonstrating an automated WhatsApp e-commerce chatbot, webhook ingestion system, order management dashboard, and live Google Sheets integration built using **React**, **Node.js + Express**, and **pure JavaScript**.

---

## 📌 Project Overview

**WA.Shop** simulates a production-grade WhatsApp customer ordering journey for an e-commerce store. It greets shoppers, presents an interactive product catalog, guides product selection, validates order quantities and customer contact details, enforces strict explicit confirmation before creating an order, and allows shoppers to track order status anytime using a unique Order ID.

The backend exposes a **Meta-compliant Webhook system** (`GET /webhook` verification challenge and `POST /webhook` event processing) with a decoupled adapter architecture designed to connect to the official **Meta WhatsApp Cloud API**.

> **⚠️ Meta Cloud API Status Notice:**<br>
> The Meta WhatsApp Cloud API adapter (`metaWhatsApp.js`), payload parsers (text, quick-reply buttons, interactive lists), HMAC SHA-256 signature validation, and webhook challenge handlers are **fully implemented and tested**. However, **live end-to-end delivery to real WhatsApp devices is currently pending due to a Meta Business Account review/lock**. The project provides a 100% operational, real-time **WhatsApp Web Simulator** that executes the identical flow engine, persistence logic, and webhook routes locally without requiring active Meta approval.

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

3. **Secure Admin Order Dashboard:**
   * **Bearer JWT Authentication:** Protected with HMAC-SHA256 signed tokens generated via native Node.js `node:crypto` with timing-safe credential verification.
   * **Rate-Limited Login:** Protects against brute-force attacks with IP-based rate limiting (5 attempts per 15-minute window via `express-rate-limit`).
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

6. **Comprehensive Automated Testing:**
   * **39 automated tests** with 100% pass rate using Node's native test runner (`node:test`) covering conversational flow, edge cases, signature validation, deduplication, Google Sheets synchronization, JWT hardening, rate limiting, and production CORS enforcement.

---

## 🛠️ Tech Stack

* **Frontend:** React 18, Vite, Plain JavaScript (ES Modules), CSS3 (Modern WhatsApp-inspired theme)
* **Backend:** Node.js (v18+), Express 4, Native `fetch`, Native `node:crypto`, `express-rate-limit`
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
│   ├── .env.example                       # Frontend environment template (Vercel)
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
│   │   │   │   ├── AdminLoginModal.jsx    # Admin authentication login modal
│   │   │   │   ├── MetricsCards.jsx       # KPI metric cards (Orders, Revenue)
│   │   │   │   ├── OrderDetailsModal.jsx  # Detailed order view & status changer
│   │   │   │   ├── OrdersTable.jsx        # Searchable & filterable orders table
│   │   │   │   └── WebhookInspector.jsx   # Live webhook log inspector & tester
│   │   │   └── common/
│   │   │       ├── Navbar.jsx             # Top bar navigation & mode pill
│   │   │       └── StatusBadge.jsx        # Order status badge component
│   │   ├── services/
│   │   │   └── api.js                     # Centralized API service with Bearer auth
│   │   ├── App.jsx                        # Main layout coordinator & auth guard
│   │   ├── main.jsx                       # React entry point
│   │   └── index.css                      # Global responsive stylesheet
│   ├── index.html
│   ├── vite.config.js                     # Vite proxy setup for backend
│   └── package.json
│
└── server/                                # Backend (Node.js + Express)
    ├── .env.example                       # Documented backend environment template (Render)
    ├── package.json
    └── src/
        ├── app.js                         # Express application setup, CORS & middleware
        ├── index.js                       # Server entry point
        ├── config/
        │   └── env.js                     # Centralized environment & production validation
        ├── data/
        │   ├── products.json              # 6 seed products with stock & pricing
        │   └── storage.js                 # Atomic JSON database engine
        ├── chatbot/
        │   ├── stateMachine.js            # State definitions & validation logic
        │   ├── messageTemplates.js        # WhatsApp-formatted message copy
        │   └── flowEngine.js              # State machine executor & message handler
        ├── middleware/
        │   └── auth.js                    # requireAdminAuth Express Bearer JWT middleware
        ├── services/
        │   ├── authService.js             # Hardened HMAC-SHA256 JWT service
        │   ├── googleSheets.js            # Google Sheets API adapter (append & status sync)
        │   ├── metaWhatsApp.js            # Meta WhatsApp Cloud API adapter
        │   └── webhookLogger.js           # Webhook event store
        ├── routes/
        │   ├── adminRoutes.js             # POST /api/admin/login, /me, /logout
        │   ├── chatRoutes.js              # POST /api/chat/message (Simulator API)
        │   ├── inspectorRoutes.js         # GET/DELETE /api/webhooks/events (Protected)
        │   ├── orderRoutes.js             # GET/PATCH /api/orders (Protected Admin API)
        │   ├── productRoutes.js           # GET /api/products
        │   └── webhookRoutes.js           # GET & POST /webhook (Meta-compatible)
        └── tests/
            ├── auth.test.js               # 16 authentication, JWT hardening, rate limit & CORS tests
            ├── chatbot.test.js            # 16 chatbot flow & webhook test cases
            ├── googleSheets.test.js       # 7 Google Sheets sync test cases
            └── live_probe.js              # Live runtime connection verification probe
```

---

## 🔄 Conversation Flow (State Machine)

The chatbot uses a strict state machine to guide customers through the ordering funnel:

```text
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

### 3. Local Environment Configuration
Copy the provided environment template:

```bash
cp server/.env.example server/.env
```

Default development settings in `server/.env.example`:
```ini
PORT=5000
ADMIN_USERNAME=admin
ADMIN_PASSWORD=admin123
ADMIN_JWT_SECRET=wa_shop_jwt_secret_dev_key_default_98765
```

> **Note:** Zero external configuration is required for local development! Without third-party credentials, the project runs in complete **Local Simulation Mode** with file-backed persistence and local fallback.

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

Open your browser to **[http://localhost:3000](http://localhost:3000)** to interact with the WhatsApp Simulator and log in to the Admin Dashboard (default: `admin` / `admin123`).

---

## 🌐 Production Deployment Configuration

When preparing WA.Shop for public portfolio deployment on **Vercel** (frontend) and **Render** (backend), environment variables are strictly decoupled:

### 1. Frontend Environment (Vercel)
Configured in the Vercel Project Settings > Environment Variables:

| Variable | Description | Example Value |
|---|---|---|
| `VITE_API_BASE_URL` | Full URL of the deployed Render backend | `https://wa-shop-api.onrender.com` |

*(Refer to [`client/.env.example`](client/.env.example) for template)*

### 2. Backend Environment (Render)
Configured in the Render Web Service Settings > Environment Variables:

| Variable | Requirement | Description | Example Value |
|---|:---:|---|---|
| `NODE_ENV` | **Required** | Production indicator | `production` |
| `PORT` | **Required** | Backend listening port | `10000` |
| `FRONTEND_URL` | **Required** | Production CORS allowed origin | `https://wa-shop.vercel.app` |
| `ADMIN_USERNAME` | **Required** | Production admin login username | `superadmin` |
| `ADMIN_PASSWORD` | **Required** | High-entropy production password | *(Random 32+ char secret)* |
| `ADMIN_JWT_SECRET` | **Required** | HMAC-SHA256 signing key | *(Random 64+ char secret)* |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Optional | Google Cloud Service Account | `sa@project.iam.gserviceaccount.com` |
| `GOOGLE_PRIVATE_KEY` | Optional | RSA Private Key for Google Sheets API | `-----BEGIN PRIVATE KEY-----\n...` |
| `GOOGLE_SHEET_ID` | Optional | Spreadsheet ID for outbound sync | `1BxiMVs0XRA5nFMdKvBdB...` |
| `META_VERIFY_TOKEN` | Optional | Webhook challenge handshake secret | `wa_shop_verify_secret_123` |
| `META_APP_SECRET` | Optional | App secret for signature verification | *(App secret from Meta)* |
| `META_ACCESS_TOKEN` | Optional | Cloud API outbound access token | `EAAG...` |
| `META_PHONE_NUMBER_ID` | Optional | Cloud API sender phone ID | `100234567890123` |

*(Refer to [`server/.env.example`](server/.env.example) for template)*

---

## 🔒 Security Architecture & Hardening

1. **Production Credential Safety Guard:**
   * When `NODE_ENV === 'production'`, development fallback credentials are strictly disabled.
   * Server startup fails safely (`throw new Error(...)`) if `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_JWT_SECRET`, or `FRONTEND_URL` are missing or empty.
   * Startup explicitly rejects the known development fallback secret in production.
   * Real credential values are never printed in logs or error messages.

2. **Login Brute-Force Rate Limiting:**
   * `POST /api/admin/login` is protected with `express-rate-limit` (5 attempts per IP per 15-minute window; returns HTTP 429).
   * `trust proxy` is enabled to accurately capture client IPs behind Render's reverse proxy.
   * *Architectural Note:* The rate limiter uses an in-memory store suitable for single-instance Render deployments. If horizontally scaling across multiple instances, a distributed store such as Redis (`rate-limit-redis`) should be integrated.
   * Customer endpoints (chat simulation, product browsing, webhooks) remain un-throttled.

3. **CORS Hardening:**
   * In production, the backend allows only requests matching the configured `FRONTEND_URL`.
   * Requests without an origin header (e.g. Meta Cloud API webhooks and server-to-server health probes) are safely permitted.
   * Wildcard origins are disabled in production.

4. **Hardened JWT Implementation:**
   * Built with zero third-party JWT dependencies using native Node.js `node:crypto`.
   * Enforces explicit header validation (`alg === 'HS256'` and `typ === 'JWT'`).
   * Enforces mandatory numeric expiration claims (`exp <= now` is strictly rejected).
   * Validates signatures using timing-safe comparison (`crypto.timingSafeEqual`).

5. **Token Storage & Future Enterprise Hardening:**
   * The single-page application (SPA) stores the Bearer JWT in `localStorage` to enable seamless cross-domain operation between Vercel and Render without third-party cookie blocking.
   * *XSS Exposure Trade-off:* Tokens stored in `localStorage` can be accessed by scripts running in the page if an XSS vulnerability exists.
   * *Future Enterprise Improvements:* For enterprise production deployments, migrating to `SameSite=Strict; Secure; HttpOnly` cookies served from a unified custom domain (or reverse proxy) and configuring a strict Content Security Policy (CSP) header provides defense-in-depth against token exfiltration.

---

## 🧪 Automated Testing

WA.Shop includes **39 comprehensive automated tests** built with Node.js native test runner (`node:test` & `node:assert/strict`).

Run the test suite:
```bash
npm test
```

### Test Suite Summary

```text
✔ Admin Authentication & Protected Routes (9/9 pass)
✔ Security Fixes: Hardened JWT, Production Config, Rate Limiting & CORS (7/7 pass)
✔ WA.Shop Chatbot Engine & Webhook Suite (16/16 pass)
✔ Google Sheets Order Status Synchronization Tests (7/7 pass)
──────────────────────────────────────────────────────────────────
Total: 39 tests across 4 suites | 39 passed, 0 failed
```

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
6. In `server/.env`, set `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, and `GOOGLE_SHEET_ID`.
7. When an order is confirmed, WA.Shop automatically appends a row. When an admin updates an order's status (e.g. `PENDING` → `DELIVERED`), WA.Shop finds the matching Order ID in Column A and updates Column I in-place without duplicating rows.

---

## 📡 REST API & Webhook Reference

| Method | Endpoint | Auth Required | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Public | Service health & integration mode (`LIVE` vs `SIMULATION` / `LOCAL_FALLBACK`) |
| `POST` | `/api/chat/message` | Public | Sends a message from the simulator (`{ sessionId, message }`) |
| `GET` | `/api/chat/session/:id` | Public | Fetches conversation state & message history |
| `POST` | `/api/chat/reset` | Public | Resets active conversation session |
| `GET` | `/api/products` | Public | Lists all catalog products with available stock |
| `POST` | `/api/admin/login` | Public (Rate-Limited) | Authenticates credentials and returns a signed 24h Bearer JWT |
| `GET` | `/api/admin/me` | **Bearer JWT** | Validates current administrator session |
| `POST` | `/api/admin/logout` | **Bearer JWT** | Acknowledges admin logout |
| `GET` | `/api/orders` | **Bearer JWT** | Lists all orders (supports `?status=...&search=...`) |
| `GET` | `/api/orders/stats` | **Bearer JWT** | Returns KPI statistics (total, pending, shipped, revenue) |
| `PATCH` | `/api/orders/:id/status` | **Bearer JWT** | Updates order fulfillment status & syncs to Google Sheets |
| `GET` | `/webhook` | Public | Meta webhook verification handshake (`hub.mode`, `hub.challenge`) |
| `POST` | `/webhook` | Public | Ingests incoming WhatsApp messages or simulator events |
| `GET` | `/api/webhooks/events` | **Bearer JWT** | Fetches recorded webhook event logs |
| `DELETE`| `/api/webhooks/events` | **Bearer JWT** | Clears recorded webhook event logs |

---

## 🔒 Security & Privacy Practices

* **No Credentials in Version Control:** Secrets, service account private keys, and environment variables are strictly ignored via `.gitignore`.
* **Timing-Safe HMAC Verification:** Meta webhook signatures and JWT token signatures are verified using `crypto.timingSafeEqual` to protect against timing attacks.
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
