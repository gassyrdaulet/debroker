import "../env.js";
import sqlite3 from "sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlite = sqlite3.verbose();
const DB_FILE = process.env.DB_PATH
  ? path.resolve(__dirname, "..", process.env.DB_PATH)
  : path.join(__dirname, "finance.db");
const isNewDb = !fs.existsSync(DB_FILE);
const db = new sqlite.Database(DB_FILE);

db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS limits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    user TEXT NOT NULL,
    amount REAL NOT NULL,
    month TEXT NOT NULL,  -- Формат: 'MMYYYY' (например, '032025')
    isDeleted INTEGER DEFAULT 0,  -- 0 - активный, 1 - удаленный
    recurring INTEGER NOT NULL DEFAULT 0  -- 1 - постоянный план, переносится на следующий месяц
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_limits_month ON limits(month)`);

  db.run(`CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    user TEXT NOT NULL,
    opening REAL NOT NULL DEFAULT 0,
    month TEXT NOT NULL,  -- Формат: 'MMYYYY'
    isDeleted INTEGER DEFAULT 0  -- 0 - активный, 1 - удаленный
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_accounts_month ON accounts(month)`);

  db.run(`CREATE TABLE IF NOT EXISTS operations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT CHECK(type IN ('income', 'expense', 'inflow')) NOT NULL,  -- inflow: поступление, не считается доходом
    category TEXT,  -- Категория дохода / источник поступления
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
    paid INTEGER NOT NULL DEFAULT 0,  -- устарело: статус считается по погашениям (debt_payments)
    direction TEXT NOT NULL DEFAULT 'borrowed',  -- 'borrowed' - я должен, 'lent' - мне должны
    date TEXT NOT NULL,  -- Формат: 'YYYY-MM-DD HH:mm:ss'
    comment TEXT,
    user TEXT NOT NULL,
    FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE SET NULL
  )`);

  db.run(`CREATE INDEX IF NOT EXISTS idx_debts_date ON debts(date)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_debts_accountId ON debts(accountId)`);

  // Погашения долгов: отдельные записи со своей датой и счётом, чтобы
  // остатки по периодам не менялись задним числом
  db.run(`CREATE TABLE IF NOT EXISTS debt_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    debtId INTEGER NOT NULL,
    accountId INTEGER,
    amount REAL NOT NULL,
    date TEXT NOT NULL,  -- Формат: 'YYYY-MM-DD HH:mm:ss'
    comment TEXT,
    user TEXT NOT NULL,
    forgiven INTEGER NOT NULL DEFAULT 0,  -- 1: долг прощён, деньги не двигались (accountId = NULL)
    FOREIGN KEY (debtId) REFERENCES debts(id) ON DELETE CASCADE,
    FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE SET NULL
  )`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_debt_payments_debtId ON debt_payments(debtId)`);
  db.run(`CREATE INDEX IF NOT EXISTS idx_debt_payments_date ON debt_payments(date)`);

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

// ---------- Промис-обёртки ----------
export const q = {
  all: (sql, p = []) =>
    new Promise((res, rej) => db.all(sql, p, (e, r) => (e ? rej(e) : res(r)))),
  get: (sql, p = []) =>
    new Promise((res, rej) => db.get(sql, p, (e, r) => (e ? rej(e) : res(r)))),
  run: (sql, p = []) =>
    new Promise((res, rej) =>
      db.run(sql, p, function (e) {
        if (e) rej(e);
        else res({ lastID: this.lastID, changes: this.changes });
      }),
    ),
  exec: (sql) => new Promise((res, rej) => db.exec(sql, (e) => (e ? rej(e) : res()))),
};

// ---------- Версионные миграции (PRAGMA user_version) ----------
const migrations = [
  // v1: тип 'inflow' (поступление), постоянные планы, погашения долгов
  async () => {
    const opsSql = (await q.get("SELECT sql FROM sqlite_master WHERE name = 'operations'")).sql;
    if (!opsSql.includes("'inflow'")) {
      // CHECK в SQLite не изменить, поэтому пересобираем таблицу
      await q.exec(`
        CREATE TABLE operations_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          type TEXT CHECK(type IN ('income', 'expense', 'inflow')) NOT NULL,
          category TEXT,
          limitId INTEGER,
          accountId INTEGER,
          amount REAL NOT NULL,
          date TEXT NOT NULL,
          comment TEXT,
          user TEXT NOT NULL,
          FOREIGN KEY (limitId) REFERENCES limits(id) ON DELETE SET NULL,
          FOREIGN KEY (accountId) REFERENCES accounts(id) ON DELETE SET NULL
        );
        INSERT INTO operations_new (id, type, category, limitId, accountId, amount, date, comment, user)
          SELECT id, type, category, limitId, accountId, amount, date, comment, user FROM operations;
        DROP TABLE operations;
        ALTER TABLE operations_new RENAME TO operations;
        CREATE INDEX IF NOT EXISTS idx_operations_date ON operations(date);
        CREATE INDEX IF NOT EXISTS idx_operations_accountId ON operations(accountId);
        CREATE INDEX IF NOT EXISTS idx_operations_limitId ON operations(limitId);
      `);
    }
    const limitCols = await q.all("PRAGMA table_info(limits)");
    if (!limitCols.some((c) => c.name === "recurring")) {
      await q.run("ALTER TABLE limits ADD COLUMN recurring INTEGER NOT NULL DEFAULT 0");
    }
    // Раньше «оплачено» просто выключало долг из расчётов. Чтобы остатки не
    // сдвинулись, каждому оплаченному долгу создаём погашение той же датой и счётом.
    await q.run(`
      INSERT INTO debt_payments (debtId, accountId, amount, date, comment, user)
      SELECT d.id, d.accountId, d.amount, d.date, 'Погашено (перенос старой отметки)', d.user
      FROM debts d
      WHERE d.paid = 1 AND NOT EXISTS (SELECT 1 FROM debt_payments p WHERE p.debtId = d.id)
    `);
  },
  // v2: прощение долга — закрывающая запись без движения денег
  async () => {
    const cols = await q.all("PRAGMA table_info(debt_payments)");
    if (!cols.some((c) => c.name === "forgiven")) {
      await q.run("ALTER TABLE debt_payments ADD COLUMN forgiven INTEGER NOT NULL DEFAULT 0");
    }
  },
  // v3: справочники категорий (расходы и источники дохода) и людей,
  // планы доходов, комиссия у переводов
  async () => {
    await q.exec(`
      CREATE TABLE IF NOT EXISTS categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK(kind IN ('expense', 'income')),
        name TEXT NOT NULL,
        recurring INTEGER NOT NULL DEFAULT 0,  -- предлагать в каждом новом месяце
        isArchived INTEGER NOT NULL DEFAULT 0,
        user TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_categories_user ON categories(user, kind);
      CREATE TABLE IF NOT EXISTS people (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        comment TEXT,
        isArchived INTEGER NOT NULL DEFAULT 0,
        user TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_people_user ON people(user);
    `);
    const addCol = async (table, col, def) => {
      const cols = await q.all(`PRAGMA table_info(${table})`);
      if (!cols.some((c) => c.name === col)) await q.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    };
    await addCol("limits", "categoryId", "INTEGER");
    await addCol("limits", "kind", "TEXT NOT NULL DEFAULT 'expense'");
    await addCol("operations", "categoryId", "INTEGER");
    await addCol("debts", "personId", "INTEGER");
    await addCol("transfers", "fee", "REAL NOT NULL DEFAULT 0");
    await addCol("accounts", "color", "TEXT"); // ключ цвета карточки, NULL — по названию
    await q.exec(`
      CREATE INDEX IF NOT EXISTS idx_limits_categoryId ON limits(categoryId);
      CREATE INDEX IF NOT EXISTS idx_operations_categoryId ON operations(categoryId);
      CREATE INDEX IF NOT EXISTS idx_debts_personId ON debts(personId);
    `);

    // Одинаковые названия (без учёта регистра, пробелов и вида кавычек) — одна запись справочника
    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .replace(/[«»“”„"']/g, '"')
        .replace(/\s+/g, " ")
        .trim();
    // groups: Map(user|key → { name, ids[], ...extra }) — имя берём у самой свежей записи
    async function register(rows, makeInsert, link) {
      const groups = new Map();
      for (const r of rows) {
        if (!norm(r.name)) continue;
        const k = r.user + "|" + norm(r.name);
        const g = groups.get(k) || { user: r.user, name: r.name, ids: [], rows: [] };
        g.name = r.name.trim();
        g.ids.push(r.id);
        g.rows.push(r);
        groups.set(k, g);
      }
      for (const g of groups.values()) {
        const id = (await makeInsert(g)).lastID;
        for (const rid of g.ids) await link(id, rid);
      }
    }

    // Категории расходов — из планов (limits), включая удалённые: на них ссылаются расходы
    const limits = await q.all(
      "SELECT id, name, user, recurring, isDeleted FROM limits WHERE categoryId IS NULL ORDER BY CAST(substr(month, 3) AS INTEGER), CAST(substr(month, 1, 2) AS INTEGER), id",
    );
    await register(
      limits,
      (g) =>
        q.run("INSERT INTO categories (kind, name, recurring, isArchived, user) VALUES ('expense', ?, ?, ?, ?)", [
          g.name,
          g.rows.some((r) => r.recurring && !r.isDeleted) ? 1 : 0,
          g.rows.every((r) => r.isDeleted) ? 1 : 0,
          g.user,
        ]),
      (cid, lid) => q.run("UPDATE limits SET categoryId = ? WHERE id = ?", [cid, lid]),
    );

    // Источники дохода — из доходов
    const incomes = await q.all(
      "SELECT id, category AS name, user FROM operations WHERE type = 'income' AND categoryId IS NULL ORDER BY date, id",
    );
    await register(
      incomes,
      (g) =>
        q.run("INSERT INTO categories (kind, name, user) VALUES ('income', ?, ?)", [g.name, g.user]),
      (cid, oid) => q.run("UPDATE operations SET categoryId = ? WHERE id = ?", [cid, oid]),
    );

    // Люди — из долгов
    const debts = await q.all(
      "SELECT id, debtFrom AS name, user FROM debts WHERE personId IS NULL ORDER BY date, id",
    );
    await register(
      debts,
      (g) => q.run("INSERT INTO people (name, user) VALUES (?, ?)", [g.name, g.user]),
      (pid, did) => q.run("UPDATE debts SET personId = ? WHERE id = ?", [pid, did]),
    );
  },

  // v4: счёт по умолчанию для новых операций
  async () => {
    const cols = await q.all("PRAGMA table_info(accounts)");
    if (!cols.some((c) => c.name === "isDefault")) {
      await q.run("ALTER TABLE accounts ADD COLUMN isDefault INTEGER NOT NULL DEFAULT 0");
    }
  },
];

export const ready = (async () => {
  await q.get("SELECT 1"); // дождаться CREATE TABLE из serialize-блока
  const { user_version: version } = await q.get("PRAGMA user_version");
  if (version >= migrations.length) return;

  if (!isNewDb) {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const backup = DB_FILE.replace(/\.db$/, "") + `.before-v${migrations.length}-${stamp}.db`;
    fs.copyFileSync(DB_FILE, backup);
    console.log(`Резервная копия БД перед миграцией: ${backup}`);
  }

  for (let v = version; v < migrations.length; v++) {
    await q.exec("BEGIN");
    try {
      await migrations[v]();
      await q.exec(`PRAGMA user_version = ${v + 1}`);
      await q.exec("COMMIT");
      console.log(`Миграция БД v${v + 1} применена`);
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
  }
})();

export default db;
