import "./shim.js";
import "./env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { q, ready } from "./db/database.js";
import jwt from "jsonwebtoken";
import { verifyPassword } from "./auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.SECRET_KEY || !process.env.USERS_JSON) {
  throw new Error(
    "Отсутствуют SECRET_KEY и/или USERS_JSON в переменных окружения (.env)",
  );
}

const app = express();

app.use(express.static(path.join(__dirname, ".public")));
app.use(express.json());
const router = express.Router();

const SECRET_KEY = process.env.SECRET_KEY;
const users = JSON.parse(process.env.USERS_JSON);

// Middleware для проверки JWT
const authenticate = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ error: "Unauthorized" });

  jwt.verify(token, SECRET_KEY, (err, decoded) => {
    if (err) return res.status(403).json({ error: "Invalid token" });
    req.user = decoded;
    next();
  });
};

// Обёртка для async-обработчиков: любая ошибка → 400 (ошибка ввода) или 500
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (message) => new HttpError(400, message);
const handle = (fn) => async (req, res) => {
  try {
    const result = await fn(req, res);
    if (result !== undefined && !res.headersSent) res.json(result);
  } catch (e) {
    if (!res.headersSent) res.status(e.status || 500).json({ error: e.message });
  }
};

// ---------- Даты и периоды ----------

// Даты в БД хранятся как строки ("YYYY-MM-DDTHH:mm:ss" или "YYYY-MM-DD HH:mm:ss" —
// формат исторически не всегда одинаковый). Если использовать голую "YYYY-MM-DD"
// как верхнюю границу в BETWEEN, любая запись ЭТОГО ЖЕ дня с временем окажется
// лексикографически больше границы и будет случайно исключена. Поэтому для
// сравнения по дате-времени берём начало СЛЕДУЮЩЕГО календарного дня.
function exclusiveEndDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().split("T")[0];
}

const today = () => new Date().toISOString().split("T")[0];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{6}$/; // MMYYYY

// Месяцы периода в формате MMYYYY
function monthsBetween(from, to) {
  let [y, m] = from.split("-").map(Number);
  const [ey, em] = to.split("-").map(Number);
  const months = [];
  while (y < ey || (y === ey && m <= em)) {
    months.push(String(m).padStart(2, "0") + y);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return months;
}

// MMYYYY → { from: 'YYYY-MM-01', to: первое число следующего месяца, next: MMYYYY }
function monthRange(mmyyyy) {
  const m = Number(mmyyyy.slice(0, 2));
  const y = Number(mmyyyy.slice(2));
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return {
    from: `${y}-${String(m).padStart(2, "0")}-01`,
    to: `${ny}-${String(nm).padStart(2, "0")}-01`,
    next: String(nm).padStart(2, "0") + ny,
  };
}

// from/to из query (поддерживаются оба варианта имён) → границы периода
function period(query) {
  const from = query.from || query.startDate;
  const to = query.to || query.endDate || today();
  if (!from || !DAY_RE.test(from) || !DAY_RE.test(to)) {
    throw bad("Укажите период в формате YYYY-MM-DD");
  }
  const months = monthsBetween(from, to);
  if (months.length === 0) throw bad("Некорректный период");
  return { from, to, exclusiveTo: exclusiveEndDate(to), months };
}
const marks = (arr) => arr.map(() => "?").join(",");

// ---------- Валидация ----------

const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;

function parseDateTime(date, { required = false } = {}) {
  if (!date) {
    if (required) throw bad("Не все обязательные поля заполнены");
    return new Date().toISOString().slice(0, 19).replace("T", " ");
  }
  if (!DATE_TIME_RE.test(date)) {
    throw bad(
      "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    );
  }
  return date.replace("T", " ");
}

function parseAmount(amount, { positive = false } = {}) {
  const n = parseFloat(amount);
  if (isNaN(n) || n < 0 || (positive && n === 0)) {
    throw bad("Сумма должна быть положительным числом");
  }
  return n;
}

function parseComment(comment) {
  const c = comment ? String(comment).trim() : "";
  if (c.length > 255) {
    throw bad("Комментарий слишком длинный (максимум 255 символов)");
  }
  return c;
}

function parseName(name, what) {
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 50) {
    throw bad(`Некорректное название ${what}`);
  }
  return name.trim();
}

function parseMonth(month) {
  if (!MONTH_RE.test(month || "")) {
    throw bad("Неверный формат месяца (ожидается ММГГГГ)");
  }
  return month;
}

const isBlank = (v) => v === null || v === undefined || v === "";

// ---------- Расчёты ----------

// Движение денег по счетам за период. Долги считаются по дате возникновения,
// погашения — по своей дате, поэтому прошлые периоды не меняются задним числом.
async function accountsWithBalance(username, months, from, exclusiveTo) {
  const rows = await q.all(
    `
    SELECT
      a.*,
      COALESCE(o.sumIn, 0)
      - COALESCE(o.sumExpense, 0)
      + COALESCE(d.sumDebt, 0)
      + COALESCE(p.sumPay, 0)
      - COALESCE(t1.sumOut, 0)
      + COALESCE(t2.sumIn, 0) AS balanceDiff
    FROM accounts a
    LEFT JOIN (
      SELECT accountId,
        SUM(CASE WHEN type IN ('income', 'inflow') THEN amount END) AS sumIn,
        SUM(CASE WHEN type = 'expense' THEN amount END) AS sumExpense
      FROM operations
      WHERE date >= ? AND date < ? AND user = ?
      GROUP BY accountId
    ) o ON o.accountId = a.id
    LEFT JOIN (
      SELECT accountId,
        SUM(CASE WHEN direction = 'lent' THEN -amount ELSE amount END) AS sumDebt
      FROM debts
      WHERE date >= ? AND date < ? AND user = ?
      GROUP BY accountId
    ) d ON d.accountId = a.id
    LEFT JOIN (
      SELECT dp.accountId,
        SUM(CASE WHEN dd.direction = 'lent' THEN dp.amount ELSE -dp.amount END) AS sumPay
      FROM debt_payments dp
      JOIN debts dd ON dd.id = dp.debtId
      WHERE dp.date >= ? AND dp.date < ? AND dp.user = ? AND dp.forgiven = 0
      GROUP BY dp.accountId
    ) p ON p.accountId = a.id
    LEFT JOIN (
      SELECT accountId, SUM(amount) AS sumOut
      FROM transfers
      WHERE date >= ? AND date < ? AND user = ?
      GROUP BY accountId
    ) t1 ON t1.accountId = a.id
    LEFT JOIN (
      SELECT accountToId, SUM(amount) AS sumIn
      FROM transfers
      WHERE date >= ? AND date < ? AND user = ?
      GROUP BY accountToId
    ) t2 ON t2.accountToId = a.id
    WHERE a.month IN (${marks(months)}) AND a.isDeleted = 0 AND a.user = ?
    `,
    [
      ...[from, exclusiveTo, username],
      ...[from, exclusiveTo, username],
      ...[from, exclusiveTo, username],
      ...[from, exclusiveTo, username],
      ...[from, exclusiveTo, username],
      ...months,
      username,
    ],
  );
  rows.sort((a, b) => parseInt(a.month) - parseInt(b.month) || a.id - b.id);
  return rows;
}

// ---------- Авторизация ----------

router.get("/verify-token", authenticate, (_req, res) => {
  res.status(200).json({ message: "OK" });
});

router.post("/login", (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: "Укажите логин и пароль" });
  }

  if (!Object.hasOwn(users, username) || !verifyPassword(users[username], password)) {
    return res.status(401).json({ error: "Неверные учетные данные" });
  }

  const token = jwt.sign({ username }, SECRET_KEY, { expiresIn: "1d" });

  res.json({ token, username });
});

// ---------- Итоги ----------

router.get(
  "/totals",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo, months } = period(req.query);

    const ops = await q.get(
      `
      SELECT
        COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS totalIncome,
        COALESCE(SUM(CASE WHEN type = 'inflow' THEN amount END), 0) AS totalInflow,
        COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS totalExpense
      FROM operations
      WHERE date >= ? AND date < ? AND user = ?
      `,
      [from, exclusiveTo, username],
    );

    // Движение денег из-за долгов за период (займы и погашения)
    const debtIn = await q.get(
      `SELECT COALESCE(SUM(CASE WHEN direction = 'lent' THEN -amount ELSE amount END), 0) AS v
       FROM debts WHERE date >= ? AND date < ? AND user = ?`,
      [from, exclusiveTo, username],
    );
    const debtPay = await q.get(
      `SELECT COALESCE(SUM(CASE WHEN d.direction = 'lent' THEN p.amount ELSE -p.amount END), 0) AS v
       FROM debt_payments p JOIN debts d ON d.id = p.debtId
       WHERE p.date >= ? AND p.date < ? AND p.user = ? AND p.forgiven = 0`,
      [from, exclusiveTo, username],
    );

    // Непогашенный остаток долгов на конец периода
    const outstanding = await q.all(
      `
      SELECT d.direction, SUM(MAX(d.amount - COALESCE(p.paid, 0), 0)) AS rest
      FROM debts d
      LEFT JOIN (
        SELECT debtId, SUM(amount) AS paid FROM debt_payments
        WHERE date < ? AND user = ? GROUP BY debtId
      ) p ON p.debtId = d.id
      WHERE d.date < ? AND d.user = ?
      GROUP BY d.direction
      `,
      [exclusiveTo, username, exclusiveTo, username],
    );
    const rest = (dir) => outstanding.find((r) => r.direction === dir)?.rest || 0;

    const limits = await q.get(
      `SELECT COALESCE(SUM(amount), 0) AS totalLimits FROM limits
       WHERE month IN (${marks(months)}) AND isDeleted = 0 AND user = ?`,
      [...months, username],
    );
    const accounts = await q.get(
      `SELECT COALESCE(SUM(opening), 0) AS totalOpenings FROM accounts
       WHERE month IN (${marks(months)}) AND isDeleted = 0 AND user = ?`,
      [...months, username],
    );

    return {
      ...ops,
      totalOpenings: accounts.totalOpenings,
      totalLimits: limits.totalLimits,
      // поток денег по долгам за период: входит в баланс
      totalDebt: debtIn.v + debtPay.v,
      // сколько я должен / сколько должны мне на конец периода
      debtOwe: rest("borrowed"),
      debtOwed: rest("lent"),
    };
  }),
);

// ---------- Планы ----------

router.get(
  "/limits",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo, months } = period(req.query);
    const rows = await q.all(
      `
      SELECT l.*, COALESCE(SUM(o.amount), 0) AS totalSpent
      FROM limits l
      LEFT JOIN operations o ON o.limitId = l.id AND o.type = 'expense'
        AND o.date >= ? AND o.date < ?
      WHERE l.month IN (${marks(months)}) AND l.isDeleted = 0 AND l.user = ?
      GROUP BY l.id
      `,
      [from, exclusiveTo, ...months, username],
    );
    rows.sort((a, b) => parseInt(a.month) - parseInt(b.month));
    return rows;
  }),
);

function limitBody(body) {
  const { name, amount, month, recurring } = body;
  if (!name || isBlank(amount) || !month) throw bad("Не все поля заполнены");
  return {
    name: parseName(name, "категории"),
    amount: parseAmount(amount),
    month: parseMonth(month),
    recurring: recurring ? 1 : 0,
  };
}

router.post(
  "/limits",
  authenticate,
  handle(async (req) => {
    const l = limitBody(req.body);
    const r = await q.run(
      "INSERT INTO limits (name, amount, month, recurring, isDeleted, user) VALUES (?, ?, ?, ?, 0, ?)",
      [l.name, l.amount, l.month, l.recurring, req.user.username],
    );
    return { id: r.lastID, ...l, isDeleted: 0 };
  }),
);

router.put(
  "/limits/:id",
  authenticate,
  handle(async (req) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID");
    const l = limitBody(req.body);
    const r = await q.run(
      "UPDATE limits SET name = ?, amount = ?, month = ?, recurring = ? WHERE id = ? AND user = ?",
      [l.name, l.amount, l.month, l.recurring, id, req.user.username],
    );
    if (r.changes === 0) throw new HttpError(404, "План с таким ID не найден");
    return { message: "План обновлен", id, ...l };
  }),
);

router.delete(
  "/limits/:id",
  authenticate,
  handle(async (req) => {
    await q.run("UPDATE limits SET isDeleted = 1 WHERE id = ? AND user = ?", [
      req.params.id,
      req.user.username,
    ]);
    return { message: "План удален" };
  }),
);

// ---------- Счета ----------

router.get(
  "/accounts",
  authenticate,
  handle(async (req) => {
    const { from, exclusiveTo, months } = period(req.query);
    return accountsWithBalance(req.user.username, months, from, exclusiveTo);
  }),
);

function accountBody(body) {
  const { name, month, opening } = body;
  if (!name || !month || isBlank(opening)) throw bad("Не все поля заполнены");
  const n = parseFloat(opening);
  if (isNaN(n)) throw bad("Остаток должен быть числом");
  return { name: parseName(name, "счета"), month: parseMonth(month), opening: n };
}

router.post(
  "/accounts",
  authenticate,
  handle(async (req) => {
    const a = accountBody(req.body);
    const r = await q.run(
      "INSERT INTO accounts (name, opening, month, isDeleted, user) VALUES (?, ?, ?, 0, ?)",
      [a.name, a.opening, a.month, req.user.username],
    );
    return { id: r.lastID, ...a, isDeleted: 0 };
  }),
);

router.put(
  "/accounts/:id",
  authenticate,
  handle(async (req) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID");
    const a = accountBody(req.body);
    const r = await q.run(
      "UPDATE accounts SET name = ?, opening = ?, month = ? WHERE id = ? AND user = ?",
      [a.name, a.opening, a.month, id, req.user.username],
    );
    if (r.changes === 0) throw new HttpError(404, "Счет с таким ID не найден");
    return { message: "Счет обновлен", id, ...a };
  }),
);

router.delete(
  "/accounts/:id",
  authenticate,
  handle(async (req) => {
    await q.run("UPDATE accounts SET isDeleted = 1 WHERE id = ? AND user = ?", [
      req.params.id,
      req.user.username,
    ]);
    return { message: "Счет удален" };
  }),
);

// ---------- Операции (доходы, расходы, поступления) ----------

router.get(
  "/operations",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo } = period(req.query);
    return q.all(
      `
      SELECT
        operations.*,
        limits.name AS limitName,
        limits.amount AS limitAmount,
        limits.month AS limitMonth,
        accounts.name AS accountName,
        accounts.month AS accountMonth
      FROM operations
      LEFT JOIN limits ON operations.limitId = limits.id AND limits.user = ?
      LEFT JOIN accounts ON operations.accountId = accounts.id AND accounts.user = ?
      WHERE operations.date >= ? AND operations.date < ? AND operations.user = ?
      `,
      [username, username, from, exclusiveTo, username],
    );
  }),
);

const OPERATION_TYPES = ["income", "expense", "inflow"];

function operationBody(body, { dateRequired }) {
  const { type, category, limitId, accountId, amount, date, comment } = body;
  if (!type || isBlank(amount) || !accountId) {
    throw bad("Не все обязательные поля заполнены");
  }
  if (!OPERATION_TYPES.includes(type)) {
    throw bad("Некорректный тип операции (ожидается 'income', 'expense' или 'inflow')");
  }
  const cat = typeof category === "string" ? category.trim() : "";
  if (type === "income" && !cat) {
    throw bad("Для доходов необходимо указать категорию");
  }
  if (type === "expense" && (!limitId || isNaN(parseInt(limitId)))) {
    throw bad("Для расходов необходимо указать категорию");
  }
  return {
    type,
    category: type === "expense" ? null : cat || null,
    limitId: type === "expense" ? limitId : null,
    accountId,
    amount: parseAmount(amount),
    date: parseDateTime(date, { required: dateRequired }),
    comment: parseComment(comment),
  };
}

router.post(
  "/operations",
  authenticate,
  handle(async (req) => {
    const o = operationBody(req.body, { dateRequired: false });
    const r = await q.run(
      "INSERT INTO operations (type, category, limitId, accountId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [o.type, o.category, o.limitId, o.accountId, o.amount, o.date, o.comment, req.user.username],
    );
    return { id: r.lastID, ...o };
  }),
);

router.put(
  "/operations/:id",
  authenticate,
  handle(async (req) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID операции");
    const o = operationBody(req.body, { dateRequired: true });
    const r = await q.run(
      "UPDATE operations SET type = ?, category = ?, limitId = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [o.type, o.category, o.limitId, o.accountId, o.amount, o.date, o.comment, id, req.user.username],
    );
    if (r.changes === 0) throw new HttpError(404, "Операция не найдена");
    return { message: "Операция обновлена" };
  }),
);

router.delete(
  "/operations/:id",
  authenticate,
  handle(async (req) => {
    await q.run("DELETE FROM operations WHERE id = ? AND user = ?", [
      req.params.id,
      req.user.username,
    ]);
    return { message: "Операция удалена" };
  }),
);

// ---------- Переводы ----------

router.get(
  "/transfers",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo } = period(req.query);
    return q.all(
      `
      SELECT
        transfers.*,
        accounts.name AS accountName,
        accounts.month AS accountMonth,
        accountsTo.name AS accountToName,
        accountsTo.month AS accountToMonth
      FROM transfers
      LEFT JOIN accounts ON transfers.accountId = accounts.id AND accounts.user = ?
      LEFT JOIN accounts accountsTo ON transfers.accountToId = accountsTo.id AND accountsTo.user = ?
      WHERE transfers.date >= ? AND transfers.date < ? AND transfers.user = ?
      `,
      [username, username, from, exclusiveTo, username],
    );
  }),
);

function transferBody(body, { dateRequired }) {
  const { accountId, accountToId, amount, date, comment } = body;
  if (!accountId || !accountToId || isBlank(amount)) {
    throw bad("Не все обязательные поля заполнены");
  }
  return {
    accountId,
    accountToId,
    amount: parseAmount(amount),
    date: parseDateTime(date, { required: dateRequired }),
    comment: parseComment(comment),
  };
}

router.post(
  "/transfers",
  authenticate,
  handle(async (req) => {
    const t = transferBody(req.body, { dateRequired: false });
    const r = await q.run(
      "INSERT INTO transfers (accountId, accountToId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?)",
      [t.accountId, t.accountToId, t.amount, t.date, t.comment, req.user.username],
    );
    return { id: r.lastID, ...t };
  }),
);

router.put(
  "/transfers/:id",
  authenticate,
  handle(async (req) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID операции");
    const t = transferBody(req.body, { dateRequired: true });
    const r = await q.run(
      "UPDATE transfers SET accountToId = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [t.accountToId, t.accountId, t.amount, t.date, t.comment, id, req.user.username],
    );
    if (r.changes === 0) throw new HttpError(404, "Операция не найдена");
    return { message: "Операция обновлена" };
  }),
);

router.delete(
  "/transfers/:id",
  authenticate,
  handle(async (req) => {
    await q.run("DELETE FROM transfers WHERE id = ? AND user = ?", [
      req.params.id,
      req.user.username,
    ]);
    return { message: "Операция удалена" };
  }),
);

// ---------- Долги ----------

// Долги периода + непогашенные долги прошлых периодов (переносятся сами).
// remaining — остаток на конец периода, payments — все погашения долга.
router.get(
  "/debts",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo } = period(req.query);
    const debts = await q.all(
      `
      SELECT
        d.*,
        a.name AS accountName,
        a.month AS accountMonth,
        COALESCE(pt.paid, 0) AS paidTotal,
        COALESCE(pb.paid, 0) AS paidBefore
      FROM debts d
      LEFT JOIN accounts a ON d.accountId = a.id AND a.user = ?
      LEFT JOIN (
        SELECT debtId, SUM(amount) AS paid FROM debt_payments
        WHERE date < ? AND user = ? GROUP BY debtId
      ) pt ON pt.debtId = d.id
      LEFT JOIN (
        SELECT debtId, SUM(amount) AS paid FROM debt_payments
        WHERE date < ? AND user = ? GROUP BY debtId
      ) pb ON pb.debtId = d.id
      WHERE d.user = ? AND d.date < ?
        AND (d.date >= ? OR d.amount - COALESCE(pb.paid, 0) > 0.005)
      `,
      [username, exclusiveTo, username, from, username, username, exclusiveTo, from],
    );
    if (debts.length === 0) return [];

    const ids = debts.map((d) => d.id);
    const payments = await q.all(
      `
      SELECT p.*, a.name AS accountName
      FROM debt_payments p
      LEFT JOIN accounts a ON p.accountId = a.id AND a.user = ?
      WHERE p.user = ? AND p.debtId IN (${marks(ids)})
      ORDER BY p.date, p.id
      `,
      [username, username, ...ids],
    );

    return debts.map((d) => {
      const remaining = Math.max(0, Math.round((d.amount - d.paidTotal) * 100) / 100);
      return {
        ...d,
        remaining,
        paid: remaining <= 0.005 ? 1 : 0,
        carried: d.date < from ? 1 : 0,
        payments: payments.filter((p) => p.debtId === d.id),
      };
    });
  }),
);

function debtBody(body, { dateRequired }) {
  const { debtFrom, direction = "borrowed", accountId, amount, date, comment } = body;
  if (
    isBlank(amount) ||
    !accountId ||
    typeof debtFrom !== "string" ||
    debtFrom.trim().length === 0 ||
    !["borrowed", "lent"].includes(direction)
  ) {
    throw bad("Не все обязательные поля заполнены");
  }
  return {
    debtFrom: debtFrom.trim(),
    direction,
    accountId,
    amount: parseAmount(amount),
    date: parseDateTime(date, { required: dateRequired }),
    comment: parseComment(comment),
  };
}

router.post(
  "/debts",
  authenticate,
  handle(async (req) => {
    const d = debtBody(req.body, { dateRequired: false });
    const r = await q.run(
      "INSERT INTO debts (paid, direction, debtFrom, accountId, amount, date, comment, user) VALUES (0, ?, ?, ?, ?, ?, ?, ?)",
      [d.direction, d.debtFrom, d.accountId, d.amount, d.date, d.comment, req.user.username],
    );
    return { id: r.lastID, ...d };
  }),
);

router.put(
  "/debts/:id",
  authenticate,
  handle(async (req) => {
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID операции");
    const d = debtBody(req.body, { dateRequired: true });
    const r = await q.run(
      "UPDATE debts SET direction = ?, debtFrom = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [d.direction, d.debtFrom, d.accountId, d.amount, d.date, d.comment, id, req.user.username],
    );
    if (r.changes === 0) throw new HttpError(404, "Операция не найдена");
    return { message: "Операция обновлена" };
  }),
);

router.delete(
  "/debts/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    await q.run("DELETE FROM debt_payments WHERE debtId = ? AND user = ?", [req.params.id, username]);
    await q.run("DELETE FROM debts WHERE id = ? AND user = ?", [req.params.id, username]);
    return { message: "Операция удалена" };
  }),
);

// ---------- Погашения долгов ----------

// Погашения за период — для списка операций
router.get(
  "/debt-payments",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo } = period(req.query);
    return q.all(
      `
      SELECT p.*, a.name AS accountName, d.debtFrom, d.direction, d.amount AS debtAmount
      FROM debt_payments p
      JOIN debts d ON d.id = p.debtId AND d.user = ?
      LEFT JOIN accounts a ON p.accountId = a.id AND a.user = ?
      WHERE p.date >= ? AND p.date < ? AND p.user = ?
      `,
      [username, username, from, exclusiveTo, username],
    );
  }),
);

async function checkPayment(username, debtId, amount, excludePaymentId = null) {
  const debt = await q.get("SELECT * FROM debts WHERE id = ? AND user = ?", [debtId, username]);
  if (!debt) throw new HttpError(404, "Долг не найден");
  const { paid } = await q.get(
    "SELECT COALESCE(SUM(amount), 0) AS paid FROM debt_payments WHERE debtId = ? AND user = ? AND id IS NOT ?",
    [debtId, username, excludePaymentId],
  );
  const left = Math.round((debt.amount - paid) * 100) / 100;
  if (amount - left > 0.005) {
    throw bad(`Сумма больше остатка долга (${left.toLocaleString("ru-RU")} ₸)`);
  }
}

function paymentBody(body, { dateRequired }) {
  const { accountId, amount, date, comment } = body;
  if (!accountId || isBlank(amount)) throw bad("Не все обязательные поля заполнены");
  return {
    accountId,
    amount: parseAmount(amount, { positive: true }),
    date: parseDateTime(date, { required: dateRequired }),
    comment: parseComment(comment),
  };
}

router.post(
  "/debts/:id/payments",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const debtId = parseInt(req.params.id);
    if (isNaN(debtId)) throw bad("Некорректный ID долга");
    const p = paymentBody(req.body, { dateRequired: false });
    await checkPayment(username, debtId, p.amount);
    const r = await q.run(
      "INSERT INTO debt_payments (debtId, accountId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?)",
      [debtId, p.accountId, p.amount, p.date, p.comment, username],
    );
    return { id: r.lastID, debtId, ...p };
  }),
);

// Простить долг: остаток закрывается без движения денег
router.post(
  "/debts/:id/forgive",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const debtId = parseInt(req.params.id);
    if (isNaN(debtId)) throw bad("Некорректный ID долга");
    const debt = await q.get("SELECT * FROM debts WHERE id = ? AND user = ?", [debtId, username]);
    if (!debt) throw new HttpError(404, "Долг не найден");
    const { paid } = await q.get(
      "SELECT COALESCE(SUM(amount), 0) AS paid FROM debt_payments WHERE debtId = ? AND user = ?",
      [debtId, username],
    );
    const left = Math.round((debt.amount - paid) * 100) / 100;
    if (left <= 0.005) throw bad("Долг уже закрыт");
    const date = parseDateTime(req.body?.date, { required: false });
    if (date < debt.date.replace("T", " ")) throw bad("Дата раньше даты долга");
    const comment = parseComment(req.body?.comment);
    const r = await q.run(
      "INSERT INTO debt_payments (debtId, accountId, amount, date, comment, user, forgiven) VALUES (?, NULL, ?, ?, ?, ?, 1)",
      [debtId, left, date, comment, username],
    );
    return { id: r.lastID, debtId, amount: left, date, comment, forgiven: 1 };
  }),
);

router.put(
  "/debt-payments/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID погашения");
    const existing = await q.get("SELECT * FROM debt_payments WHERE id = ? AND user = ?", [id, username]);
    if (!existing) throw new HttpError(404, "Погашение не найдено");
    if (existing.forgiven) throw bad("Прощение нельзя изменить — удалите его");
    const p = paymentBody(req.body, { dateRequired: true });
    await checkPayment(username, existing.debtId, p.amount, id);
    await q.run(
      "UPDATE debt_payments SET accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [p.accountId, p.amount, p.date, p.comment, id, username],
    );
    return { message: "Погашение обновлено" };
  }),
);

router.delete(
  "/debt-payments/:id",
  authenticate,
  handle(async (req) => {
    await q.run("DELETE FROM debt_payments WHERE id = ? AND user = ?", [
      req.params.id,
      req.user.username,
    ]);
    return { message: "Погашение удалено" };
  }),
);

// ---------- Перенос месяца ----------

// Что будет перенесено из месяца month (MMYYYY) в следующий
async function rolloverPlan(username, month) {
  const { from, to, next } = monthRange(month);
  const accounts = await accountsWithBalance(username, [month], from, to);
  const targetAccounts = await q.all(
    "SELECT * FROM accounts WHERE month = ? AND isDeleted = 0 AND user = ?",
    [next, username],
  );
  const plans = await q.all(
    "SELECT * FROM limits WHERE month = ? AND isDeleted = 0 AND recurring = 1 AND user = ? ORDER BY id",
    [month, username],
  );
  const targetPlans = await q.all(
    "SELECT * FROM limits WHERE month = ? AND isDeleted = 0 AND user = ?",
    [next, username],
  );
  const key = (s) => s.trim().toLowerCase();

  return {
    month,
    next,
    accounts: accounts.map((a) => {
      const target = targetAccounts.find((t) => key(t.name) === key(a.name));
      return {
        id: a.id,
        name: a.name,
        closing: Math.round((a.opening + a.balanceDiff) * 100) / 100,
        targetId: target?.id ?? null,
        targetOpening: target?.opening ?? null,
      };
    }),
    plans: plans.map((p) => ({
      id: p.id,
      name: p.name,
      amount: p.amount,
      exists: targetPlans.some((t) => key(t.name) === key(p.name)),
    })),
  };
}

router.get(
  "/rollover",
  authenticate,
  handle(async (req) => rolloverPlan(req.user.username, parseMonth(req.query.month))),
);

router.post(
  "/rollover",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const month = parseMonth(req.body.month);
    // accountIds / planIds — что именно переносить (по умолчанию всё)
    const pick = (ids) => (item) => !Array.isArray(ids) || ids.includes(item.id);
    const plan = await rolloverPlan(username, month);
    const accounts = plan.accounts.filter(pick(req.body.accountIds));
    const plans = plan.plans.filter(pick(req.body.planIds));
    const result = { createdAccounts: 0, updatedAccounts: 0, createdPlans: 0 };

    await q.exec("BEGIN");
    try {
      for (const a of accounts) {
        if (a.targetId) {
          await q.run("UPDATE accounts SET opening = ? WHERE id = ? AND user = ?", [
            a.closing,
            a.targetId,
            username,
          ]);
          result.updatedAccounts++;
        } else {
          await q.run(
            "INSERT INTO accounts (name, opening, month, isDeleted, user) VALUES (?, ?, ?, 0, ?)",
            [a.name, a.closing, plan.next, username],
          );
          result.createdAccounts++;
        }
      }
      for (const p of plans) {
        if (p.exists) continue;
        await q.run(
          "INSERT INTO limits (name, amount, month, recurring, isDeleted, user) VALUES (?, ?, ?, 1, 0, ?)",
          [p.name, p.amount, plan.next, username],
        );
        result.createdPlans++;
      }
      await q.exec("COMMIT");
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
    return { ...result, next: plan.next };
  }),
);

app.use("/api", router);

const PORT = Number(process.env.PORT) || 4242;
const HOST = process.env.HOST || "0.0.0.0";

ready
  .then(() =>
    app.listen(PORT, HOST, () =>
      console.log(`Сервис запущен: http://localhost:${PORT}`),
    ),
  )
  .catch((e) => {
    console.error("Не удалось подготовить БД:", e);
    process.exit(1);
  });
