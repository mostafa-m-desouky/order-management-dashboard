# Order Processing Hub

## Project Overview
Order Processing Hub is a full-stack demo application for managing orders, tracking workflow states, and monitoring basic operational health. The backend exposes a small Express API backed by SQLite, while the frontend provides a dashboard for viewing stats, orders, and health metadata.

## Features
- Dashboard overview for customers, products, orders, and pending work
- Create and track orders from the browser UI
- Update order status through the API
- Health endpoint to inspect database connectivity and service status
- SLA-style metric for pending orders that have remained unresolved for more than 24 hours

## Setup and Run
From the repository root:

```bash
npm install
npm run dev
```

This runs both the backend and frontend concurrently.

## API Endpoints
- GET /api/health – service and database health information
- GET /api/status – lightweight uptime/status payload
- GET /api/stats – aggregate counts including SLA violations
- GET /api/orders – list existing orders
- POST /api/orders – create a new order
- PATCH /api/orders/:id/status – update an order status

## Tech Stack
- Node.js + Express
- SQLite via better-sqlite3
- Vite + vanilla JavaScript for the frontend
- CORS and JSON middleware for API integration
