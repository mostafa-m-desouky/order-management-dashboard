# Architecture Overview

## Architectural Decisions
The project uses a lightweight layered approach:
- Express powers the HTTP API layer.
- SQLite provides durable persistence without external infrastructure.
- The frontend is a simple Vite-based dashboard that consumes the backend JSON API.

This keeps the system easy to run locally while still expressing clear separation between transport, application logic, and persistence.

## Route Separation Rationale
The backend routes are separated into focused modules:
- healthRoutes: status and health endpoints
- statsRoutes: read-only aggregate reporting
- orderRoutes: order creation and status transition workflows

This separation makes each route set easier to test, extend, and reason about while preserving the same API surface.

## Transaction Integrity Handling
Order creation and status updates are executed inside SQLite transactions where appropriate.
- Creating an order writes the order row, associated order item, and status history entry together.
- Updating an order status updates the order row and appends to the audit trail in one transaction.

This prevents partial writes and preserves data consistency for core workflow operations.

## SLA Calculation Logic
The SLA metric is calculated from the orders table by counting pending orders older than 24 hours.
The implementation uses a cutoff timestamp derived from the current time minus 24 hours and compares it against the created_at value.

This produces a simple operational KPI for identifying orders that may require attention.
