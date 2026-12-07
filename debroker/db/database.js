import "../env.js";
import sqlite3 from "sqlite3";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlite = sqlite3.verbose();
const db = new sqlite.Database(
  process.env.DB_PATH
    ? path.resolve(__dirname, "..", process.env.DB_PATH)
    : path.join(__dirname, "finance.db"),
);

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS limits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    user TEXT NOT NULL,
    amount REAL NOT NULL,
    month TEXT NOT NULL,  -- Формат: 'YYYYMM' (например, '202503')
    isDeleted INTEGER DEFAULT 0  -- 0 - активный, 1 - удаленный
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_limits_month ON limits(month)`);

  db.run(`CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    user TEXT NOT NULL,
    opening REAL NOT NULL DEFAULT 0,
    month TEXT NOT NULL,  -- Формат: 'YYYYMM' (например, '202503')
    isDeleted INTEGER DEFAULT 0  -- 0 - активный, 1 - удаленный
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_accounts_month ON accounts(month)`);

  db.run(`CREATE TABLE IF NOT EXISTS operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT CHECK(type IN ('income', 'expense')) NOT NULL,
    category TEXT,  -- Используется для доходов
    limitId INTEGER,  -- Используется для расходов
    accountId INTEGER,  -- Используется для счетов
    amount REAL NOT NULL,
    date TEXT NOT NULL,  -- Формат: 'YYYY-MM-DD HH:mm:ss'
    comment TEXT,
    user TEXT NOT NULL,
    FOREIGN KEY (limitId) REFERENCES limits(id) ON DELETE SET NULL,
    FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE SET NULL
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_operations_date ON operations(date)`);
  db.run(
    `CREATE INDEX IF NOT EXISTS idx_operations_accountId ON operations(accountId)`,
  );
  db.run(
    `CREATE INDEX IF NOT EXISTS idx_operations_limitId ON operations(limitId)`,
  );

  db.run(`CREATE TABLE IF NOT EXISTS transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    accountId INTEGER,  -- Используется для счетов
    accountToId INTEGER,
    amount REAL NOT NULL,
    date TEXT NOT NULL,  -- Формат: 'YYYY-MM-DD HH:mm:ss'
    comment TEXT,
    user TEXT NOT NULL,
    FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE SET NULL
    FOREIGN KEY (accountToId) REFERENCES accounts(id) ON DELETE SET NULL
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_transfers_date ON transfers(date)`);
  db.run(
    `CREATE INDEX IF NOT EXISTS idx_transfers_accountId ON transfers(accountId)`,
  );
  db.run(
    `CREATE INDEX IF NOT EXISTS idx_transfers_accountToId ON transfers(accountToId)`,
  );

  db.run(`CREATE TABLE IF NOT EXISTS debts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    accountId INTEGER,  -- Используется для счетов
    debtFrom TEXT,
    amount REAL NOT NULL,
    paid INTEGER NOT NULL DEFAULT 0,
    direction TEXT NOT NULL DEFAULT 'borrowed',  -- 'borrowed' - я должен, 'lent' - мне должны
    date TEXT NOT NULL,  -- Формат: 'YYYY-MM-DD HH:mm:ss'
    comment TEXT,
    user TEXT NOT NULL,
    FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE SET NULL
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_debts_date ON debts(date)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_debts_accountId ON debts(accountId)`);

  // Миграция для БД, созданных до появления поля direction
  db.all("PRAGMA table_info(debts)", (err, columns) => {
    if (err) return;
    const hasDirection = columns.some((c) => c.name === "direction");
    if (!hasDirection) {
      db.run(
        "ALTER TABLE debts ADD COLUMN direction TEXT NOT NULL DEFAULT 'borrowed'",
      );
    }
  });
});

export default db;
