import express from 'express';
import { getDatabase } from '../database.js';
import {
    DEFAULT_ORDER_STATUS,
    ORDER_STATUSES,
    ORDER_STATUS_TRANSITIONS,
    isValidStatusTransition,
} from '../models/schema.js';
import { serializeOrder } from '../utils/serializer.js';

const router = express.Router();

router.get('/orders', (_req, res) => {
    try {
        const db = getDatabase();
        const rows = db
            .prepare(`
        SELECT
          o.id,
          o.customer_id,
          c.name AS customer_name,
          o.status,
          o.total_amount,
          o.created_at,
          o.updated_at,
          o.notes
        FROM orders o
        LEFT JOIN customers c ON c.id = o.customer_id
        ORDER BY o.created_at DESC
      `)
            .all();

        res.json(rows.map(serializeOrder));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/orders', (req, res) => {
    try {
        const db = getDatabase();
        const { customerName, customerEmail, productName, productSku, quantity = 1, notes } = req.body || {};

        let resolvedCustomerId = null;
        let resolvedProductId = null;

        if (customerEmail || customerName) {
            const existingCustomer = customerEmail
                ? db.prepare('SELECT id FROM customers WHERE email = ?').get(customerEmail)
                : null;

            if (existingCustomer) {
                resolvedCustomerId = existingCustomer.id;
            } else {
                const insertCustomer = db.prepare(
                    'INSERT INTO customers (name, email, phone, address) VALUES (?, ?, ?, ?)',
                );
                const customerInfo = insertCustomer.run(
                    customerName || 'New Customer',
                    customerEmail || 'new-customer@example.com',
                    '',
                    '',
                );
                resolvedCustomerId = customerInfo.lastInsertRowid;
            }
        }

        if (productName || productSku) {
            const existingProduct = productSku
                ? db.prepare('SELECT id, price FROM products WHERE sku = ?').get(productSku)
                : null;

            if (existingProduct) {
                resolvedProductId = existingProduct.id;
            } else {
                const insertProduct = db.prepare(
                    'INSERT INTO products (name, sku, price, stock_quantity) VALUES (?, ?, ?, ?)',
                );
                const productInfo = insertProduct.run(
                    productName || 'Custom Product',
                    productSku || `SKU-${Date.now()}`,
                    29.99,
                    50,
                );
                resolvedProductId = productInfo.lastInsertRowid;
            }
        }

        const normalizedQuantity = Math.max(1, Number(quantity) || 1);
        const productRow = db.prepare('SELECT price, stock_quantity FROM products WHERE id = ?').get(resolvedProductId);
        const unitPrice = Number(productRow?.price || 0);

        if (productRow && Number(productRow.stock_quantity) < normalizedQuantity) {
            return res.status(400).json({ error: 'Insufficient stock' });
        }

        const totalAmount = unitPrice * normalizedQuantity;

        const now = new Date().toISOString();
        const orderInsert = db.prepare(
            'INSERT INTO orders (customer_id, status, total_amount, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        );
        const orderItemInsert = db.prepare(
            'INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal) VALUES (?, ?, ?, ?, ?)',
        );
        const statusHistoryInsert = db.prepare(
            'INSERT INTO order_status_history (order_id, status, note) VALUES (?, ?, ?)',
        );

        const transaction = db.transaction(() => {
            const orderInfo = orderInsert.run(
                resolvedCustomerId,
                DEFAULT_ORDER_STATUS,
                totalAmount,
                notes || 'Created from dashboard',
                now,
                now,
            );
            const orderId = orderInfo.lastInsertRowid;
            orderItemInsert.run(orderId, resolvedProductId, normalizedQuantity, unitPrice, totalAmount);
            db.prepare('UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ?').run(
                normalizedQuantity,
                resolvedProductId,
            );
            statusHistoryInsert.run(orderId, DEFAULT_ORDER_STATUS, 'Created from dashboard');
            return orderId;
        });

        const orderId = transaction();
        const newOrder = db
            .prepare(`
        SELECT
          o.id,
          o.customer_id,
          c.name AS customer_name,
          o.status,
          o.total_amount,
          o.created_at,
          o.updated_at,
          o.notes
        FROM orders o
        LEFT JOIN customers c ON c.id = o.customer_id
        WHERE o.id = ?
      `)
            .get(orderId);

        res.status(201).json(serializeOrder(newOrder));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.patch('/orders/:id/status', (req, res) => {
    try {
        const db = getDatabase();
        const orderId = Number(req.params.id);
        const nextStatus = String(req.body?.status || '').toLowerCase();

        if (!Number.isInteger(orderId) || orderId <= 0) {
            return res.status(400).json({ error: 'Invalid order id.' });
        }

        const currentOrder = db
            .prepare(`
        SELECT id, status
        FROM orders
        WHERE id = ?
      `)
            .get(orderId);

        if (!currentOrder) {
            return res.status(404).json({ error: 'Order not found.' });
        }

        if (!nextStatus || !ORDER_STATUSES.includes(nextStatus)) {
            return res.status(400).json({ error: 'A valid status is required.' });
        }

        if (!isValidStatusTransition(currentOrder.status, nextStatus)) {
            return res.status(400).json({
                error: 'Invalid status transition.',
                currentStatus: currentOrder.status,
                requestedStatus: nextStatus,
                allowedStatuses: ORDER_STATUS_TRANSITIONS[currentOrder.status] || [],
            });
        }

        const now = new Date().toISOString();
        const updateTransaction = db.transaction(() => {
            db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, orderId);
            db.prepare('INSERT INTO order_status_history (order_id, status, note) VALUES (?, ?, ?)').run(
                orderId,
                nextStatus,
                'Updated from dashboard',
            );
        });
        updateTransaction();

        const updatedOrder = db
            .prepare(`
        SELECT
          o.id,
          o.customer_id,
          c.name AS customer_name,
          o.status,
          o.total_amount,
          o.created_at,
          o.updated_at,
          o.notes
        FROM orders o
        LEFT JOIN customers c ON c.id = o.customer_id
        WHERE o.id = ?
      `)
            .get(orderId);

        res.json(serializeOrder(updatedOrder));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
