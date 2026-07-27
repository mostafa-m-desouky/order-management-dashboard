import express from 'express';
import cors from 'cors';
import { getDatabase } from './database.js';
import { initializeSchema } from './models/schema.js';
import healthRoutes from './routes/healthRoutes.js';
import statsRoutes from './routes/statsRoutes.js';
import orderRoutes from './routes/orderRoutes.js';

const PORT = Number(process.env.PORT) || 5001;
const app = express();

app.use(
  cors({
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
  }),
);
app.use(express.json());
// to support URL-encoded bodies (e.g., form submissions), we need to use the express.urlencoded middleware. This is especially important for handling POST requests that send data in the application/x-www-form-urlencoded format.
app.use(express.urlencoded({ extended: true }))

// 📌 Global Root Route
app.get('/', (_req, res) => {
  res.json({
    service: 'Order Processing Automation Hub API',
    version: '1.0.0',
    documentation: '/api/health',
  });
});;

app.use('/api', healthRoutes);
app.use("/api", statsRoutes);
app.use('/api', orderRoutes);

getDatabase();
initializeSchema();

app.listen(PORT, () => {
  console.log(`[server] API listening on http://localhost:${PORT}`);
});

export default app;

