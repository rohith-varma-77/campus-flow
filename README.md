# Campus Flow

**Smart campus service platform for canteen ordering, print requests and queue reduction.**

Campus Flow gives students a single place to order food, send documents to the print desk and
collect both with a QR pass — while merchants manage live queues and admins run the campus.
Every workflow is backed by a real, persistent API; nothing is faked in the browser.

> **Local demo mode.** This repository runs fully without Supabase or any paid service. It uses a
> persistent SQLite database (`node:sqlite`), local private file storage and a simulated payment
> gateway. The UI, API responses and README label these parts clearly so a demo audience always
> knows what is real and what is simulated.

---

## Contents

- [Feature tour](#feature-tour)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [How the core systems work](#how-the-core-systems-work)
- [Architecture](#architecture)
- [API overview](#api-overview)
- [Data model](#data-model)
- [Security, RBAC and privacy](#security-rbac-and-privacy)
- [Tests](#tests)
- [Production build and deployment](#production-build-and-deployment)
- [Moving to Supabase (optional)](#moving-to-supabase-optional)
- [Demo limitations](#demo-limitations)

---

## Feature tour

### Students

- **Canteen ordering** — browse shops, filter by category, build a cart, choose a pickup window,
  pay through the simulated gateway and track the order from pending to collected.
- **QR pickup pass** — every order gets a signed pickup token rendered as a QR code. The counter
  scans or types the token; a second scan is rejected.
- **Live queue and ETA** — queue depth, estimated wait, remaining slot capacity and suggested
  alternative windows when a slot fills up.
- **Print and stationery** — upload a PDF/DOCX, see the page count, choose a page range, copies,
  paper size, colour mode, single/duplex and binding. Pricing updates live; stationery can be added
  to the same request. The uploaded file stays private.
- **Group ordering** — create or join a shared cart with a join code, add items, and let the host
  place one combined order for the table.
- **Timetable conflict warnings** — add weekly classes; pickup windows that overlap a class are
  flagged before checkout.
- **Notifications** — in-app notifications plus Server-Sent Events for near-real-time updates.
- **Reports** — raise a complaint against an order for admin review.

### Merchants

- **Live order queue** — accept, prepare, mark ready, cancel or reject; scan/verify QR tokens for
  collection. Duplicate collections are blocked at the database level.
- **Menu management** — create/edit/delete products, toggle availability, manage stock.
- **Shop settings** — opening hours, prep time, slot length, per-slot capacity, pause ordering.
- **Break scheduler** — block specific windows (staff breaks, maintenance); blocked windows
  disappear from student slot pickers and cannot be reserved.
- **Print configuration** — per-page A4/A3 black-and-white and colour pricing, duplex discount,
  binding price and maximum upload size.
- **Analytics** — revenue, order volume, status mix, peak hours and a clearly labelled heuristic
  rush forecast.

### Admins

- **Campus overview** — users, merchants, shops, orders, revenue and live queue health.
- **User and merchant management** — search, suspend/reactivate accounts, create merchants.
- **Shop management** — create, edit, assign owners and remove shops.
- **Order oversight** — filter every campus order across shops and statuses.
- **Complaints** — review, reply and resolve student reports; the student is notified.
- **Broadcasts** — send a notification to every active account on campus.

---

## Tech stack

| Layer      | Choice                                                                 |
| ---------- | ---------------------------------------------------------------------- |
| Frontend   | React 18, TypeScript, Vite 6, Tailwind CSS 3.4                         |
| Data/state | TanStack React Query, React Router 6                                   |
| UI         | Custom design system, Lucide icons, Recharts, `qrcode.react`           |
| Backend    | Node 22, Express 4, TypeScript, Zod validation                         |
| Database   | SQLite via built-in `node:sqlite` (`DatabaseSync`)                     |
| Auth       | JWT (HS256) + bcrypt password hashing, server-enforced roles           |
| Realtime   | Server-Sent Events (`/api/events`)                                     |
| Files      | Multer uploads to a private, non-static directory; `pdf-lib` + `jszip` |
| Tests      | Vitest + Supertest against an isolated temporary database              |

The design language uses navy `#111827`, blue `#3B82F6`, cyan `#38BDF8`, white and `#F8FAFC`,
with a mobile-first responsive layout and restrained gradients.

---

## Quick start

### Prerequisites

- **Node.js 22 or newer** (required for `node:sqlite`)
- npm 10+

### Install and run

```bash
npm install
npm run dev
```

- API: <http://localhost:4000>
- Web app: <http://localhost:5173> (Vite proxies `/api` to the API)

The server seeds demo data on first start. To reset the demo database at any time:

```bash
npm run seed -w server -- --force
```

`--force` wipes and recreates demo data, including sample orders, a group order, complaints,
notifications and real generated PDFs.

### Environment

Copy `server/.env.example` to `server/.env` if you want to override defaults. The important values:

```ini
PORT=4000
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_ORIGIN=http://localhost:5173
DOCUMENT_RETENTION_DAYS=30
```

`DATABASE_FILE`, `DATA_DIR` and `UPLOAD_DIR` can point storage outside the repo. Without a `.env`,
safe local-demo defaults are used.

---

## Demo accounts

| Role     | Name           | Email                    | Password       |
| -------- | -------------- | ------------------------ | -------------- |
| Student  | Aarav Sharma   | `student@campusflow.app` | `Student@123`  |
| Student  | Priya Nair     | `priya@campusflow.app`   | `Student@123`  |
| Student  | Rohan Verma    | `rohan@campusflow.app`   | `Student@123`  |
| Merchant | Kabir Rao      | `canteen@campusflow.app` | `Merchant@123` |
| Merchant | Meera Iyer     | `print@campusflow.app`   | `Merchant@123` |
| Admin    | Dev Malhotra   | `admin@campusflow.app`   | `Admin@123`    |

- Campus: **Northbridge Institute of Technology**
- Demo group order join code: **FLOW25** (hosted by Priya)
- Shops: **The Rustic Table** (canteen) and **InkWell Print & Stationery** (printing)

The login screen also exposes one-tap demo sign-in buttons.

---

## How the core systems work

### Queue engine and no-overbooking

Pickup slots are real rows in `pickup_slots` with `capacity` and `booked_count`. Reserving a seat is
a single conditional update executed inside `BEGIN IMMEDIATE`:

```sql
UPDATE pickup_slots
   SET booked_count = booked_count + 1
 WHERE id = ? AND shop_id = ? AND booked_count < capacity;
```

If zero rows change, the slot is full. The order transaction rolls back and the API returns
`409` with `code: "SLOT_FULL"` plus up to four suggested alternatives. Because the check and the
increment are one statement under an immediate transaction, two concurrent requests can never both
take the last seat. Released capacity returns through the same guarded path when an order is
cancelled or rejected.

Slots are generated on demand for the next few days (`ensureSlots`) and filtered against:

- remaining capacity,
- shop opening hours,
- merchant break windows (`shop_breaks`).

### Order lifecycle

```
pending -> accepted -> preparing -> ready -> collected
   \-> rejected        \-> cancelled
```

`STATUS_TRANSITIONS` in `server/src/orders.ts` is the single source of truth. Merchants can only
move an order forward along legal edges; illegal transitions return `409`. Every change writes an
`order_events` row and notifies the student (and shop members on new orders).

### QR pickup and duplicate prevention

- A random pickup token is generated per order and stored in `qr_tokens`.
- The merchant preview endpoint returns the order without consuming the token.
- Collection performs a conditional update (`status = 'pending' → 'used'`) so only the first scan
  succeeds. A repeat scan returns `409` with `code: "DUPLICATE"`.
- Tokens are scoped to the shop and require merchant membership.

### Print analysis, pricing and retention

1. `POST /api/print/analyze` accepts a PDF or DOCX up to the configured limit, stores it in the
   private upload directory and records an `upload_documents` row.
2. PDF page counts come from `pdf-lib`; DOCX page counts are approximated from document XML and
   marked unreliable when needed (`pageCountReliable`).
3. Pricing is computed from the shop's `print_configs`: per-page rate by paper size and colour,
   duplex discount, optional binding, multiplied by copies and the resolved page range.
4. `POST /api/print/submit` validates the page range against the real page count, reserves a slot,
   creates the order, `print_jobs` row and payment, then returns the order.
5. The file is **never** served statically. `GET /api/print/jobs/:jobId/file` checks that the
   requester is the student who owns the order, a member of the shop, or an admin.
6. Students (or the owner) can delete a job; a periodic cleanup removes files past
   `DOCUMENT_RETENTION_DAYS`. Deleted files return `410`.

### Group ordering

A `group_orders` row holds the shop, host and join code. Members add shared cart items with their
own profile id. Checkout is host-only and creates one normal canteen order priced from the combined
cart, clears the shared items and notifies every member. Capacity and payment rules are the same as
an individual order, so a group order cannot overbook a slot.

### Rush prediction (clearly heuristic)

`server/src/analytics.ts` exposes a rush forecast built from **weekday/hour historical averages over
the last 14 days**. The response includes `hasEnoughData`, a confidence label
(`insufficient` / `low` / `medium`) and the methodology string:

> "Heuristic weekday/hour historical average over the last 14 days. Not a trained machine-learning
> model."

The UI labels this as an estimate, not a guarantee.

### Realtime and notifications

Order changes and notifications emit events over `/api/events` (Server-Sent Events). The client
uses a small `useEvents` hook to invalidate React Query caches, so student and merchant screens
update without manual refreshes. Notifications are also persisted, with unread counts and
mark-all-read.

---

## Architecture

```
cmpflw/
├─ package.json                 npm workspaces + dev/build/seed/test scripts
├─ server/                      Express API (TypeScript)
│  ├─ src/
│  │  ├─ index.ts               startup, seeding, document cleanup
│  │  ├─ app.ts                 middleware, routes, SPA serving
│  │  ├─ config.ts              env + storage paths
│  │  ├─ db.ts                  schema, indexes, helpers, transactions
│  │  ├─ auth.ts                JWT signing/verification, role middleware
│  │  ├─ orders.ts              order creation, transitions, QR, serialization
│  │  ├─ queue.ts               slot generation, capacity, queue, ETA, breaks
│  │  ├─ print.ts              page counting, pricing, page-range resolution
│  │  ├─ analytics.ts           merchant/admin stats + rush heuristic
│  │  ├─ notifications.ts       persisted notifications
│  │  ├─ events.ts              SSE subscriber registry
│  │  ├─ seed.ts                demo campus, shops, orders, PDFs
│  │  ├─ routes/                auth, shops, orders, print, student, groups,
│  │  │                         merchant, admin, notifications
│  │  └─ __tests__/             Vitest + Supertest suite
│  ├─ data/                     SQLite database (created at runtime)
│  └─ uploads/private/          private document storage (created at runtime)
└─ client/                      React SPA
   └─ src/
      ├─ pages/                 public, student, merchant, admin pages
      ├─ components/            design system + shared feature components
      ├─ context/               auth and toast providers
      ├─ hooks/                 SSE and data helpers
      └─ lib/                   API client, types, formatting, schedule logic
```

The client talks only to the API. The service secret and all authorization decisions live on the
server; no privileged key is shipped to the browser.

---

## API overview

All endpoints are under `/api` and require a bearer token unless noted.

### Auth and profile

| Method   | Path                    | Purpose                                  |
| -------- | ----------------------- | ---------------------------------------- |
| `GET`    | `/auth/colleges`        | Public college list for registration     |
| `POST`   | `/auth/register`        | Create a student account                 |
| `POST`   | `/auth/login`           | Issue a JWT                              |
| `GET`    | `/auth/me`              | Current profile                          |
| `PATCH`  | `/auth/me`              | Update name/phone                        |
| `GET`    | `/auth/me/schedule`     | Weekly class timetable                   |
| `POST`   | `/auth/me/schedule`     | Add a class                              |
| `DELETE` | `/auth/me/schedule/:id` | Remove a class                           |
| `GET`    | `/events?token=…`       | SSE stream (token in query for EventSource) |

### Shops, products and queue

| Method | Path                | Purpose                                        |
| ------ | ------------------- | ---------------------------------------------- |
| `GET`  | `/shops`            | List shops with queue summary                  |
| `GET`  | `/shops/:slug`      | Shop detail, menu, slots, print config, schedule |
| `GET`  | `/shops/:id/slots`  | Available pickup windows                       |
| `GET`  | `/shops/:id/rush`   | Heuristic rush data                            |

### Orders and print

| Method   | Path                       | Purpose                              |
| -------- | -------------------------- | ------------------------------------ |
| `POST`   | `/orders`                  | Create a canteen order               |
| `GET`    | `/orders/:id`              | Order detail (owner/merchant/admin)  |
| `POST`   | `/orders/:id/cancel`       | Cancel an active order               |
| `POST`   | `/print/analyze`           | Upload and analyse a document        |
| `POST`   | `/print/submit`            | Submit a print order                 |
| `GET`    | `/print/jobs/:id/file`     | Authorized private download          |
| `DELETE` | `/print/jobs/:id`          | Delete a document                    |

### Student, groups and notifications

| Method   | Path                      | Purpose                        |
| -------- | ------------------------- | ------------------------------ |
| `GET`    | `/student/overview`       | Dashboard summary              |
| `GET`    | `/student/orders`         | Student order history          |
| `GET`    | `/student/complaints`     | My reports                     |
| `POST`   | `/student/complaints`     | Raise a report                 |
| `POST`   | `/groups`                 | Create a group                 |
| `POST`   | `/groups/join`            | Join by code                   |
| `GET`    | `/groups/mine`            | My groups                      |
| `GET`    | `/groups/:code`           | Group detail and shared cart   |
| `POST`   | `/groups/:code/items`     | Add a shared item              |
| `DELETE` | `/groups/:code/items/:id` | Remove a shared item           |
| `POST`   | `/groups/:code/checkout`  | Host places the combined order |
| `POST`   | `/groups/:code/cancel`    | Close a group                  |
| `GET`    | `/notifications`          | List notifications             |
| `GET`    | `/notifications/unread-count` | Unread badge               |
| `PATCH`  | `/notifications/read`     | Mark all read                  |
| `DELETE` | `/notifications/:id`      | Delete a notification          |

### Merchant (merchant role, shop membership enforced)

`GET/PATCH /merchant/shop`, `PATCH /merchant/print-config`, `GET /merchant/stats`,
`GET /merchant/orders`, `PATCH /merchant/orders/:id/status`, product CRUD under
`/merchant/products`, `POST /merchant/categories`, break CRUD under `/merchant/breaks`,
`GET /merchant/slots`, `GET /merchant/rush`, `GET /merchant/complaints`,
`POST /merchant/qr/verify`, `GET /merchant/qr/:token`.

### Admin (admin role)

`GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id`,
`GET/POST /admin/merchants`, `GET/POST /admin/shops`, `PATCH/DELETE /admin/shops/:id`,
`GET /admin/orders`, `GET /admin/complaints`, `PATCH /admin/complaints/:id`,
`POST /admin/broadcast`.

---

## Data model

| Table                 | Purpose                                                        |
| --------------------- | -------------------------------------------------------------- |
| `colleges`            | Campus tenancy                                                 |
| `profiles`            | Students, merchants, admins (role + status)                    |
| `shops`               | Canteen/printing shops, hours, capacity, prep time             |
| `shop_members`        | Merchant ↔ shop ownership                                      |
| `categories`          | Menu sections                                                  |
| `products`            | Menu/stationery items with price, stock, availability           |
| `print_configs`       | Per-shop print pricing                                         |
| `pickup_slots`        | Capacity-limited pickup windows                                |
| `shop_breaks`         | Merchant-blocked windows                                       |
| `group_orders`        | Shared carts with join codes                                   |
| `group_order_members` | Group membership                                               |
| `group_cart_items`    | Shared cart lines                                              |
| `orders`              | Canteen/print orders, status, totals, slot                    |
| `order_items`         | Purchased lines                                                |
| `order_events`        | Immutable status history                                       |
| `upload_documents`    | Analysed uploads (page count, reliability, retention)          |
| `print_jobs`          | Print options, pricing, private stored filename                |
| `payments`            | Simulated payment records                                      |
| `qr_tokens`           | One-time pickup tokens                                         |
| `notifications`       | Persisted in-app notifications                                 |
| `class_schedules`     | Student timetable entries                                      |
| `complaints`          | Student reports and admin replies                              |

Foreign keys are enabled, the database uses WAL mode, and indexes cover order history, shop queues,
slots, breaks, notifications, products, order events, QR tokens and schedules.

---

## Security, RBAC and privacy

- **Server-enforced roles.** `requireRole('merchant')` and `requireRole('admin')` guard route
  groups. Students cannot call merchant or admin APIs; merchants cannot call admin APIs. Ownership
  is re-checked per record (shop membership, order ownership, campus match).
- **Campus isolation.** Shops and orders are scoped to the user's college.
- **Passwords** are hashed with bcrypt; the hash is never serialized.
- **JWT** is signed with `JWT_SECRET` and checked on every protected request. Suspended accounts are
  rejected at the auth layer.
- **Uploads** are stored outside the static root and only served through an authorization check.
  Filenames are randomized; original names are metadata only.
- **Input validation** uses Zod schemas with explicit limits on strings, quantities, page ranges,
  copies and file size.
- **Idempotent collection** prevents double pickup through a conditional token update.
- **No service key in the frontend.** The browser only holds the user's JWT.

---

## Tests

The backend suite runs against an isolated temporary SQLite database and upload directory, so it
never touches your demo data.

```bash
npm test
# or
npm run test -w server
```

Coverage includes:

1. Health endpoint and local-demo mode reporting.
2. Wrong-password rejection.
3. Student → merchant/admin RBAC denial; merchant → admin denial.
4. Cross-day timetable entries returned on shop detail.
5. Failed simulated payment does **not** reserve slot capacity.
6. Atomic slot capacity: exactly `capacity` orders succeed, the next returns `SLOT_FULL` with
   suggested alternatives, and `booked_count` never exceeds capacity.
7. Full lifecycle to ready, successful QR collection, duplicate QR rejection and `used` status.
8. Print PDF analysis, page-count detection, invalid page-range rejection, correct pricing,
   authorized download and cross-student download denial.
9. Admin broadcast and admin listing endpoints.

Typecheck everything and build the production bundle:

```bash
npm run typecheck
npm run build
```

The production build compiles the server to `server/dist` and the SPA to `client/dist`, which Express
serves automatically when present.

---

## Production build and deployment

```bash
npm install
npm run build
npm start
```

`npm start` runs the compiled API. With `client/dist` present, the same process serves the SPA and
the API, so one host is enough for a demo deployment. Set `JWT_SECRET` and `CLIENT_ORIGIN` in the
environment, and mount persistent storage for `server/data` and `server/uploads`.

Typical hosts: Render, Railway, Fly.io or a small VPS. For any multi-instance deployment, move the
SQLite file to a single persistent volume or migrate to Postgres/Supabase.

### Deploying the SPA to Vercel

Vercel can host the React client, but not this backend as-is. Vercel Functions run on a read-only,
ephemeral filesystem, so the SQLite database and private print uploads would be lost between
invocations, and the SSE stream is cut when the function times out. Keep the Express API on a
persistent Node host (Render, Railway, Fly.io) and deploy only `client/` to Vercel:

1. Deploy the server first with a persistent disk mounted at `/var/data`.
   Set `DATA_DIR=/var/data/data`, `UPLOAD_DIR=/var/data/uploads`, a strong `JWT_SECRET`, and
   `CLIENT_ORIGIN=https://your-app.vercel.app` (no trailing slash).
2. In Vercel, import the repo with **Root Directory** `client`, framework **Vite**, build
   `npm run build`, output `dist`. `client/vercel.json` supplies the SPA fallback rewrite.
3. Add the build-time variable `VITE_API_URL=https://your-api-host/api` (include `/api`) and
   redeploy — Vite inlines it at build time.
4. If you use Vercel preview domains, add each origin to `CLIENT_ORIGIN` or use the production
   domain only; the API rejects unknown origins by CORS.

The same applies to the root `vercel.json`: deploying the repo root builds both services, but the
API still runs as a stateless serverless function, so demo data and uploaded PDFs would not survive.
Use it only after moving storage to Postgres and private object storage.

---

## Moving to Supabase (optional)

The demo intentionally runs local-first. To move to Supabase:

1. Create a Supabase project and run the schema in `server/src/db.ts` as a migration (translate
   SQLite types to Postgres: `TEXT` ids are fine, timestamps become `timestamptz`, booleans become
   `boolean`).
2. Enable Row Level Security and mirror the server rules: a student reads their own orders,
   merchants read orders for shops they belong to, admins read their college.
3. Store document uploads in a **private** bucket and serve them with short-lived signed URLs after
   the same authorization check.
4. Replace the `db` helpers in `server/src/db.ts` with a Postgres client (for example `pg` or the
   Supabase service client). Keep the service role key on the server only.
5. Keep the queue reservation as a single conditional update/transaction (`UPDATE … WHERE
   booked_count < capacity`) so the no-overbooking guarantee survives the migration.

Set `SUPABASE_URL` to switch the health endpoint's reported mode. The current implementation is a
complete local demo, not a partially wired Supabase app.

---

## Demo limitations

These are deliberate and labelled in the UI:

- **Payments are simulated.** No money moves; `POST /api/orders` accepts a
  `simulatePaymentFailure` flag to demonstrate the declined path.
- **Storage is local SQLite + disk**, not a managed cloud database.
- **Email/SMS are not sent.** Notifications are in-app and realtime over SSE.
- **DOCX page counts are estimates** because Word does not store a reliable page count; the API
  returns `pageCountReliable: false` and the UI asks the student to confirm the range.
- **Rush prediction is a heuristic**, not machine learning.
- **QR rendering** uses `qrcode.react`; the token itself is the source of truth and can be typed
  manually at the counter.

Everything else — authentication, RBAC, capacity, pricing, persistence, downloads, deletion and
status transitions — is enforced by the API and survives restarts.
"# campus-flow" 
"# campus-flow-" 
