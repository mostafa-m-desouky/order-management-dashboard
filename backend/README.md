# Order Processing Hub — Backend

Node.js + Express API backed by SQLite for the Order Processing Automation Hub.

---

## Overview of Backend Architecture

The backend is a modular **ES Module** service built on three layers:

| Layer | Module | Responsibility |
|-------|--------|----------------|
| **Entry** | `server.js` | Express app, middleware, HTTP routes, startup |
| **Persistence** | `database.js` | Singleton SQLite connection, PRAGMA configuration |
| **Domain** | `models/schema.js` | Table definitions, order state machine constants |

```
┌─────────────┐     HTTP      ┌──────────────┐
│  Dashboard  │ ────────────► │   server.js  │
│  (frontend) │               │   (Express)  │
└─────────────┘               └──────┬───────┘
                                     │
                              ┌──────▼───────┐
                              │  database.js │
                              │ better-sqlite3│
                              └──────┬───────┘
                                     │
                              ┌──────▼───────┐
                              │  orders.db   │
                              │  (SQLite)    │
                              └──────────────┘
```

### Tech stack

- **Runtime:** Node.js (ES Modules — `"type": "module"`)
- **HTTP:** Express 4
- **Database:** SQLite via [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) (synchronous, prepared statements)
- **Scheduling (future):** node-cron for automated order processing jobs

### Design principles

1. **Single database connection** — one shared `better-sqlite3` instance avoids connection churn.
2. **Schema-on-startup** — `initializeSchema()` uses `CREATE TABLE IF NOT EXISTS`, so restarts are idempotent.
3. **Explicit concurrency settings** — WAL journal mode is enabled before any writes occur.
4. **Referential integrity** — foreign keys are enforced at the database level, not only in application code.

---

## Database Schema

![Database ERD Schema](./assets/database-erd.png)

### Tables

#### `customers`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `name` | TEXT | Required |
| `email` | TEXT | Required, unique |
| `phone` | TEXT | Optional |
| `address` | TEXT | Optional |
| `created_at` | TEXT | ISO datetime, default `datetime('now')` |

#### `products`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `name` | TEXT | Required |
| `sku` | TEXT | Required, unique |
| `price` | REAL | `>= 0` |
| `stock_quantity` | INTEGER | `>= 0`, default `0` |
| `created_at` | TEXT | Default `datetime('now')` |

#### `orders`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `customer_id` | INTEGER FK | → `customers.id`, `ON DELETE RESTRICT` |
| `status` | TEXT | See state machine below; default `pending` |
| `total_amount` | REAL | `>= 0`, default `0` |
| `notes` | TEXT | Optional |
| `created_at` | TEXT | Default `datetime('now')` |
| `updated_at` | TEXT | Default `datetime('now')` |

#### `order_items`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `order_id` | INTEGER FK | → `orders.id`, `ON DELETE CASCADE` |
| `product_id` | INTEGER FK | → `products.id`, `ON DELETE RESTRICT` |
| `quantity` | INTEGER | `> 0` |
| `unit_price` | REAL | Snapshot at order time, `>= 0` |
| `subtotal` | REAL | `quantity × unit_price`, `>= 0` |

Unique constraint on `(order_id, product_id)` — one row per product per order.

#### `order_status_history`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | Auto-increment |
| `order_id` | INTEGER FK | → `orders.id`, `ON DELETE CASCADE` |
| `status` | TEXT | Same enum as `orders.status` |
| `note` | TEXT | Optional reason (e.g. "Payment confirmed") |
| `changed_at` | TEXT | Default `datetime('now')` |

### Indexes

| Index | Column(s) | Purpose |
|-------|-----------|---------|
| `idx_orders_customer_id` | `orders.customer_id` | Customer order lookups |
| `idx_orders_status` | `orders.status` | Filter by lifecycle state |
| `idx_order_items_order_id` | `order_items.order_id` | Load line items for an order |
| `idx_order_status_history_order_id` | `order_status_history.order_id` | Audit trail per order |

---

## Order State Machine

Every order moves through a defined lifecycle. Status values are stored in `orders.status` and mirrored in `order_status_history` for auditing.

```
                    ┌─────────────┐
                    │   pending   │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              ▼                         ▼
     ┌────────────────┐        ┌──────────────┐
     │   processing   │        │  cancelled   │◄── terminal
     └────────┬───────┘        └──────────────┘
              │
     ┌────────┼────────────┐
     ▼                      ▼
┌─────────┐          ┌──────────────┐
│ shipped │          │  cancelled   │
└────┬────┘          └──────────────┘
     │
     ▼
┌───────────┐
│ delivered │◄── terminal
└───────────┘
```

### Allowed transitions

| From | To |
|------|----|
| `pending` | `processing`, `cancelled` |
| `processing` | `shipped`, `cancelled` |
| `shipped` | `delivered`, `cancelled` |
| `delivered` | *(none — terminal)* |
| `cancelled` | *(none — terminal)* |

Constants live in `models/schema.js`:

- `ORDER_STATUSES` — full list of valid statuses
- `ORDER_STATUS_TRANSITIONS` — adjacency map for validation
- `isValidStatusTransition(current, next)` — helper for route handlers

When a status changes, application code should:

1. Validate the transition against `ORDER_STATUS_TRANSITIONS`
2. Update `orders.status` and `orders.updated_at` inside a transaction
3. Insert a row into `order_status_history`

---

## Concurrency Handling

SQLite is single-writer by design. This backend mitigates contention with three mechanisms:

### 1. Write-Ahead Logging (WAL)

Set on every new connection in `database.js`:

```js
db.pragma('journal_mode = WAL');
```

WAL allows **multiple concurrent readers** while a single writer commits changes. Readers see a consistent snapshot without blocking the writer (and vice versa for reads during writes).

Sidecar files (`orders.db-wal`, `orders.db-shm`) appear next to `orders.db` — this is expected WAL behavior.

### 2. Foreign key enforcement

```js
db.pragma('foreign_keys = ON');
```

SQLite disables FK checks by default for backward compatibility. Enabling them ensures orphaned `order_items` or invalid `customer_id` references are rejected at the database layer.

### 3. Transaction boundaries (future routes)

Multi-step operations (create order + line items + history row) should wrap in `db.transaction()` from better-sqlite3 so partial writes never leave the database inconsistent.

### 4. Single connection singleton

`getDatabase()` returns one shared instance. better-sqlite3 is synchronous — avoid opening multiple connections to the same file from one process.

---

## API Endpoints

Base URL (development): `http://localhost:5000`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Service banner with link to health docs |
| `GET` | `/api/status` | Liveness probe — uptime, no DB check |
| `GET` | `/api/health` | Readiness probe — DB ping, WAL/FK settings |

### `GET /`

**Response `200`**

```json
{
  "service": "Order Processing Automation Hub API",
  "version": "1.0.0",
  "documentation": "/api/health"
}
```

### `GET /api/status`

Lightweight liveness check for load balancers or process monitors.

**Response `200`**

```json
{
  "status": "ok",
  "uptime": 123.456,
  "timestamp": "2026-07-26T18:00:00.000Z"
}
```

### `GET /api/health`

Readiness check that verifies SQLite connectivity and reports runtime configuration.

**Response `200`**

```json
{
  "status": "ok",
  "service": "order-processing-hub-api",
  "database": {
    "connected": true,
    "path": "/path/to/backend/data/orders.db",
    "journal_mode": "wal",
    "foreign_keys": true
  },
  "orderStatuses": ["pending", "processing", "shipped", "delivered", "cancelled"],
  "timestamp": "2026-07-26T18:00:00.000Z"
}
```

**Response `503`** — database unreachable or query failed

```json
{
  "status": "error",
  "message": "…",
  "timestamp": "2026-07-26T18:00:00.000Z"
}
```

---

## Getting Started

```bash
# From the repository root
npm run setup

# Or from backend/ directly
npm install
npm run dev    # node --watch server.js
npm start      # node server.js
```

Environment variables:

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `5000` | HTTP listen port |

Database file location: `backend/data/orders.db`

---

## Project Layout

```
backend/
├── README.md           ← this file
├── package.json
├── server.js           ← Express entry point
├── database.js         ← SQLite singleton + PRAGMAs
├── models/
│   └── schema.js       ← tables, indexes, state machine
├── data/
│   └── orders.db       ← created at runtime (gitignored)
└── assets/
    └── erd-diagram.png ← entity-relationship diagram
```
