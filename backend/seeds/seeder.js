// ==============================================================================
// 📌 SEEDING / DEMO DATA NOTE:
// ------------------------------------------------------------------------------
// The 'ensureSeedCustomerAndProduct()' function was previously used during startup
// to automatically inject a fallback customer & product if the database was empty.
//
// Refactored Reason:
// In a strict Production API, the database should not auto-generate mock records.
// Strict Validation (400 Bad Request) is now enforced on 'POST /api/orders'
// requiring explicit 'customerId' and 'productId' payload.
//
// To populate demo data for testing, run the isolated seed script in 'seeds/seeder.js'.
// ==============================================================================

// function ensureSeedCustomerAndProduct() {
//   const db = getDatabase();

//   let customerId = db.prepare('SELECT id FROM customers ORDER BY id LIMIT 1').get()?.id;
//   if (!customerId) {
//     const customerInsert = db.prepare(
//       'INSERT INTO customers (name, email, phone, address) VALUES (?, ?, ?, ?)',
//     );
//     const info = customerInsert.run(
//       'Sample Customer',
//       'customer@example.com',
//       '555-0100',
//       '123 Demo Street',
//     );
//     customerId = info.lastInsertRowid;
//   }

//   let productId = db.prepare('SELECT id FROM products ORDER BY id LIMIT 1').get()?.id;
//   if (!productId) {
//     const productInsert = db.prepare(
//       'INSERT INTO products (name, sku, price, stock_quantity) VALUES (?, ?, ?, ?)',
//     );
//     const info = productInsert.run('Demo Product', 'DEMO-001', 49.99, 100);
//     productId = info.lastInsertRowid;
//   }

//   return { customerId, productId };
// }