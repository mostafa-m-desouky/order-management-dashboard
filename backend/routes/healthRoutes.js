import express from 'express';
import { getDatabase, pingDatabase, DB_PATH } from '../database.js';
import { ORDER_STATUSES } from '../models/schema.js';

const router = express.Router();

router.get('/status', (_req, res) => {
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
    });
});

router.get('/health', (_req, res) => {
    try {
        const dbConnected = pingDatabase();

        if (!dbConnected) {
            return res.status(503).json({
                status: 'degraded',
                database: 'unreachable',
                timestamp: new Date().toISOString(),
            });
        }

        res.json({
            status: 'ok',
            service: 'order-processing-hub-api',
            database: {
                connected: true,
                path: DB_PATH,
                journal_mode: getDatabase().pragma('journal_mode', { simple: true }),
                foreign_keys: getDatabase().pragma('foreign_keys', { simple: true }) === 1,
            },
            orderStatuses: ORDER_STATUSES,
            timestamp: new Date().toISOString(),
        });
    } catch (error) {
        res.status(503).json({
            status: 'error',
            message: error.message,
            timestamp: new Date().toISOString(),
        });
    }
});

export default router;
