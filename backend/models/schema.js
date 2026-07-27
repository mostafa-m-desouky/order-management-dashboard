import { getDatabase } from '../database.js';

export const ORDER_STATUSES = Object.freeze([
  'pending',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
]);


export const ORDER_STATUS_TRANSITIONS = Object.freeze({
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
});

export const DEFAULT_ORDER_STATUS = 'pending';


export function initializeSchema() {
  const db = getDatabase();

  db.exec(`
    -- ── customers ───────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS customers (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      name       TEXT    NOT NULL,
      email      TEXT    NOT NULL UNIQUE,
      phone      TEXT,
      address    TEXT,
      created_at TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- ── products ────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS products (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      name            TEXT    NOT NULL,
      -- SKU (Stock Keeping Unit): كود رمزي فريد للمنتج يستخدم للتعرف عليه في المخازن والسيستم الخارجي
      sku             TEXT    NOT NULL UNIQUE,
      price           REAL    NOT NULL CHECK (price >= 0),
      stock_quantity  INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
      created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- ── orders ──────────────────────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS orders (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id  INTEGER NOT NULL,
      status       TEXT    NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','processing','shipped','delivered','cancelled')),
      total_amount REAL    NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
      notes        TEXT,
      created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
    );

    -- ── order_items (line items) ────────────────────────────────────────────
    CREATE TABLE IF NOT EXISTS order_items (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id   INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      quantity   INTEGER NOT NULL CHECK (quantity > 0),
      unit_price REAL    NOT NULL CHECK (unit_price >= 0),
      subtotal   REAL    NOT NULL CHECK (subtotal >= 0),
      -- ON DELETE CASCADE: عند حذف الأوردر الرئيسي يتم حذف جميع منتجاته التابعة تلقائياً لتجنب البيانات العائمة
      FOREIGN KEY (order_id)   REFERENCES orders(id)   ON DELETE CASCADE,
      -- ON DELETE RESTRICT: يمنع حذف المنتج من جدول المنتجات إذا كان مستخدماً بالفعل في أوردرات سابقة لحماية التاريخ
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
      UNIQUE (order_id, product_id)
    );

    -- ── order_status_history (audit trail) ──────────────────────────────────
    CREATE TABLE IF NOT EXISTS order_status_history (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id   INTEGER NOT NULL,
      status     TEXT    NOT NULL
                 CHECK (status IN ('pending','processing','shipped','delivered','cancelled')),
      note       TEXT,
      changed_at TEXT    NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    -- ── indexes ─────────────────────────────────────────────────────────────
    CREATE INDEX IF NOT EXISTS idx_orders_customer_id
      ON orders (customer_id);

    CREATE INDEX IF NOT EXISTS idx_orders_status
      ON orders (status);

    CREATE INDEX IF NOT EXISTS idx_order_items_order_id
      ON order_items (order_id);

    CREATE INDEX IF NOT EXISTS idx_order_status_history_order_id
      ON order_status_history (order_id);
  `);

  console.log('[schema] Tables verified: customers, products, orders, order_items, order_status_history');
}

export function isValidStatusTransition(currentStatus, nextStatus) {
  const allowed = ORDER_STATUS_TRANSITIONS[currentStatus];
  return Array.isArray(allowed) && allowed.includes(nextStatus);
}
