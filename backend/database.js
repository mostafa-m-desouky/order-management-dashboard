import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DATA_DIR = path.join(__dirname, 'data');

export const DB_PATH = path.join(DATA_DIR, 'orders.db');

let db;


function ensureDataDirectory() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function getDatabase() {
  if (!db) {
    ensureDataDirectory();

    db = new Database(DB_PATH);
    // Write-Ahead Logging
    db.pragma('journal_mode = WAL');

    db.pragma('foreign_keys = ON');
  }

  return db;
}


export function pingDatabase() {
  const row = getDatabase().prepare('SELECT 1 AS ok').get();
  return row?.ok === 1;
}

export function closeDatabase() {
  if (db) {
    db.close();
    db = undefined;
  }
}
