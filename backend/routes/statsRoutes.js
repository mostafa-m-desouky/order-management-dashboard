import express from 'express';
import { getDatabase } from '../database.js';

const router = express.Router();

router.get('/stats', (_req, res) => {
    try {
        const db = getDatabase();
        const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 19)
            .replace('T', ' ');

        const stats = {
            customers: db.prepare('SELECT COUNT(*) AS count FROM customers').get().count,
            products: db.prepare('SELECT COUNT(*) AS count FROM products').get().count,
            orders: db.prepare('SELECT COUNT(*) AS count FROM orders').get().count,
            pending: db.prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'pending'").get().count,
            slaViolations: db
                .prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'pending' AND created_at < ?")
                .get(cutoff).count,
        };

        res.json(stats);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
