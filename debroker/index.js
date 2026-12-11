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

// STATIC_DIR — другая папка со сборкой (для тестов); по умолчанию .public
app.use(express.static(process.env.STATIC_DIR || path.join(__dirname, ".public")));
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
  return name.trim().replace(/\s+/g, " ");
}

function parseMonth(month) {
  if (!MONTH_RE.test(month || "")) {
    throw bad("Неверный формат месяца (ожидается ММГГГГ)");
  }
  return month;
}

const isBlank = (v) => v === null || v === undefined || v === "";

// ---------- Расчёты ----------

// Движения денег по счетам (дельты со знаком) — общий источник для остатков.
// Долги считаются по дате возникновения, погашения — по своей дате.
// Даты исторически бывают и с 'T', и с пробелом — приводим к одному виду,
// иначе '…-30T14:00' при сравнении строк окажется позже '…-30 23:59:59'.
const MOVES_SQL = `SELECT acc, REPLACE(date, 'T', ' ') AS date, delta, adj FROM (
  SELECT accountId AS acc, date, CASE WHEN type = 'expense' THEN -amount ELSE amount END AS delta, 0 AS adj
    FROM operations WHERE user = $u AND accountId IS NOT NULL
  UNION ALL SELECT accountId, date, -(amount + COALESCE(fee, 0)), 0 FROM transfers WHERE user = $u AND accountId IS NOT NULL
  UNION ALL SELECT accountToId, date, amount, 0 FROM transfers WHERE user = $u AND accountToId IS NOT NULL
  UNION ALL SELECT accountId, date, CASE WHEN direction = 'lent' THEN -amount ELSE amount END, 0
    FROM debts WHERE user = $u AND accountId IS NOT NULL
  UNION ALL SELECT p.accountId, p.date, CASE WHEN d.direction = 'lent' THEN p.amount ELSE -p.amount END, 0
    FROM debt_payments p JOIN debts d ON d.id = p.debtId
    WHERE p.user = $u AND p.accountId IS NOT NULL AND p.forgiven = 0
  UNION ALL SELECT accountId, date, amount, 1 FROM account_adjustments WHERE user = $u
)`;

// Корректировка, датированная ровно началом дня периода ("YYYY-MM-DD 00:00:00"),
// — это остаток на начало: она входит в opening, а не в движение периода.
const startStamp = (day) => day + " 00:00:00";

// Счета с остатком на начало периода (opening) и движением за период (balanceDiff).
// Архивные показываются, только если в периоде по ним что-то было.
async function accountsWithBalance(username, from, exclusiveTo) {
  const rows = await q.all(
    `
    WITH m AS (${MOVES_SQL})
    SELECT a.id, a.name, a.color, a.isDefault, a.isArchived, a.month AS since,
      COALESCE(SUM(CASE WHEN m.date < $from OR (m.adj = 1 AND m.date <= $fromStamp) THEN m.delta END), 0) AS opening,
      COALESCE(SUM(CASE WHEN m.date < $to AND NOT (m.date < $from OR (m.adj = 1 AND m.date <= $fromStamp)) THEN m.delta END), 0) AS balanceDiff,
      COUNT(m.acc) AS movesTotal,
      COUNT(CASE WHEN m.date < $to THEN 1 END) AS movesBefore
    FROM accounts a
    LEFT JOIN m ON m.acc = a.id
    WHERE a.user = $u AND a.isDeleted = 0
    GROUP BY a.id
    `,
    { $u: username, $from: from, $fromStamp: startStamp(from), $to: exclusiveTo },
  );
  const r2 = (n) => Math.round(n * 100) / 100;
  return rows
    .map((a) => ({ ...a, opening: r2(a.opening), balanceDiff: r2(a.balanceDiff) }))
    .filter((a) => {
      if (a.movesTotal > 0 && a.movesBefore === 0) return false; // счёт появился позже периода
      if (!a.isArchived) return true;
      return Math.abs(a.opening) >= 0.005 || Math.abs(a.balanceDiff) >= 0.005;
    })
    .sort((a, b) => a.isArchived - b.isArchived || a.id - b.id);
}

// Остаток счёта на момент date (включительно)
async function balanceAt(username, accountId, date) {
  const r = await q.get(
    `WITH m AS (${MOVES_SQL}) SELECT COALESCE(SUM(delta), 0) AS v FROM m WHERE acc = $a AND date <= $d`,
    { $u: username, $a: accountId, $d: date },
  );
  return Math.round(r.v * 100) / 100;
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

    // Комиссии за переводы — тоже расходы
    const fees = await q.get(
      "SELECT COALESCE(SUM(fee), 0) AS v FROM transfers WHERE date >= ? AND date < ? AND user = ?",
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
      `SELECT COALESCE(SUM(CASE WHEN kind = 'expense' THEN amount END), 0) AS totalLimits,
              COALESCE(SUM(CASE WHEN kind = 'income' THEN amount END), 0) AS totalIncomePlan
       FROM limits
       WHERE month IN (${marks(months)}) AND isDeleted = 0 AND user = ?`,
      [...months, username],
    );
    // остаток всех счетов на начало периода
    const accs = await accountsWithBalance(username, from, exclusiveTo);
    const totalOpenings = Math.round(accs.reduce((s, a) => s + a.opening, 0) * 100) / 100;
    // корректировки остатков внутри периода (не доход и не расход, но меняют баланс)
    const adjust = await q.get(
      `SELECT COALESCE(SUM(amount), 0) AS v FROM account_adjustments
       WHERE user = ? AND date > ? AND date < ?`,
      [username, startStamp(from), exclusiveTo],
    );

    return {
      ...ops,
      totalExpense: ops.totalExpense + fees.v,
      totalFees: fees.v,
      totalOpenings,
      totalAdjust: Math.round(adjust.v * 100) / 100,
      totalLimits: limits.totalLimits,
      totalIncomePlan: limits.totalIncomePlan,
      // поток денег по долгам за период: входит в баланс
      totalDebt: debtIn.v + debtPay.v,
      // сколько я должен / сколько должны мне на конец периода
      debtOwe: rest("borrowed"),
      debtOwed: rest("lent"),
    };
  }),
);

// ---------- Справочник категорий (расходы и источники дохода) ----------

const KINDS = ["expense", "income"];
const parseKind = (k) => {
  if (!KINDS.includes(k)) throw bad("Некорректный тип категории");
  return k;
};
const normName = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[«»“”„"']/g, '"')
    .replace(/\s+/g, " ")
    .trim();

// Категория по id или новая по названию (если такая уже есть в справочнике — она же)
async function ensureCategory(username, kind, { categoryId, name }) {
  if (categoryId) {
    const c = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [categoryId, username]);
    if (!c) throw bad("Категория не найдена");
    if (c.kind !== kind) throw bad("Категория другого типа");
    return c;
  }
  const n = parseName(name, kind === "income" ? "источника дохода" : "категории");
  const all = await q.all("SELECT * FROM categories WHERE kind = ? AND user = ?", [kind, username]);
  const same = all.find((c) => normName(c.name) === normName(n));
  if (same) {
    if (same.isArchived) await q.run("UPDATE categories SET isArchived = 0 WHERE id = ?", [same.id]);
    return { ...same, isArchived: 0 };
  }
  const r = await q.run("INSERT INTO categories (kind, name, user) VALUES (?, ?, ?)", [kind, n, username]);
  return { id: r.lastID, kind, name: n, recurring: 0, isArchived: 0, user: username };
}

// Список справочника + последняя сумма плана и сколько месяцев использовалась
router.get(
  "/categories",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const rows = await q.all(
      `
      SELECT c.*,
        (SELECT COUNT(*) FROM limits l WHERE l.categoryId = c.id AND l.isDeleted = 0) AS monthsCount,
        (SELECT l.amount FROM limits l WHERE l.categoryId = c.id AND l.isDeleted = 0 AND l.amount > 1
           ORDER BY CAST(substr(l.month, 3) AS INTEGER) DESC, CAST(substr(l.month, 1, 2) AS INTEGER) DESC LIMIT 1) AS lastAmount,
        (SELECT l.month FROM limits l WHERE l.categoryId = c.id AND l.isDeleted = 0
           ORDER BY CAST(substr(l.month, 3) AS INTEGER) DESC, CAST(substr(l.month, 1, 2) AS INTEGER) DESC LIMIT 1) AS lastMonth,
        (SELECT COUNT(*) FROM operations o WHERE o.categoryId = c.id) AS opsCount
      FROM categories c
      WHERE c.user = ?
      ORDER BY c.isArchived, c.name COLLATE NOCASE
      `,
      [username],
    );
    // Факт за последний месяц с записями — подсказка суммы плана, если плана ещё не было
    const facts = await q.all(
      `
      SELECT l.categoryId AS id, substr(o.date, 1, 7) AS ym, SUM(o.amount) AS total
      FROM operations o JOIN limits l ON l.id = o.limitId
      WHERE o.type = 'expense' AND o.user = ? AND l.categoryId IS NOT NULL
      GROUP BY l.categoryId, ym
      UNION ALL
      SELECT categoryId AS id, substr(date, 1, 7) AS ym, SUM(amount) AS total
      FROM operations
      WHERE type = 'income' AND user = ? AND categoryId IS NOT NULL
      GROUP BY categoryId, ym
      `,
      [username, username],
    );
    const thisYm = new Date().toISOString().slice(0, 7);
    const lastFact = new Map();
    for (const f of facts) {
      const prev = lastFact.get(f.id);
      // предпочитаем завершённые месяцы текущему
      const better = !prev || (prev.ym === thisYm && f.ym < thisYm) || (f.ym > prev.ym && (f.ym < thisYm || prev.ym === thisYm));
      if (better) lastFact.set(f.id, f);
    }
    for (const r of rows) r.lastFact = Math.round(lastFact.get(r.id)?.total || 0);
    return req.query.kind ? rows.filter((r) => r.kind === req.query.kind) : rows;
  }),
);

// История категории по месяцам: план и факт
router.get(
  "/categories/:id/history",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const c = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [req.params.id, username]);
    if (!c) throw new HttpError(404, "Категория не найдена");
    const months = await q.all(
      "SELECT month, SUM(amount) AS amount FROM limits WHERE categoryId = ? AND isDeleted = 0 AND user = ? GROUP BY month",
      [c.id, username],
    );
    const facts =
      c.kind === "expense"
        ? await q.all(
            `SELECT o.date, o.amount FROM operations o JOIN limits l ON l.id = o.limitId
             WHERE l.categoryId = ? AND o.type = 'expense' AND o.user = ?`,
            [c.id, username],
          )
        : await q.all(
            "SELECT date, amount FROM operations WHERE categoryId = ? AND type = 'income' AND user = ?",
            [c.id, username],
          );
    const map = new Map();
    const row = (m) => map.get(m) || map.set(m, { month: m, plan: 0, fact: 0, count: 0 }).get(m);
    for (const m of months) row(m.month).plan = m.amount;
    for (const o of facts) {
      const d = String(o.date);
      const r = row(d.slice(5, 7) + d.slice(0, 4));
      r.fact += o.amount;
      r.count++;
    }
    const key = (m) => Number(m.slice(2)) * 100 + Number(m.slice(0, 2));
    return { category: c, months: [...map.values()].sort((a, b) => key(b.month) - key(a.month)) };
  }),
);

router.post(
  "/categories",
  authenticate,
  handle(async (req) => {
    const c = await ensureCategory(req.user.username, parseKind(req.body.kind), { name: req.body.name });
    if (req.body.recurring !== undefined) {
      await q.run("UPDATE categories SET recurring = ? WHERE id = ?", [req.body.recurring ? 1 : 0, c.id]);
    }
    return c;
  }),
);

// Переименование меняет название во всех месяцах и операциях
router.put(
  "/categories/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const c = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [req.params.id, username]);
    if (!c) throw new HttpError(404, "Категория не найдена");
    const name = req.body.name !== undefined ? parseName(req.body.name, "категории") : c.name;
    if (normName(name) !== normName(c.name)) {
      const clash = (await q.all("SELECT * FROM categories WHERE kind = ? AND user = ? AND id != ?", [c.kind, username, c.id]))
        .find((x) => normName(x.name) === normName(name));
      if (clash) throw bad(`«${clash.name}» уже есть в справочнике`);
    }
    const recurring = req.body.recurring !== undefined ? (req.body.recurring ? 1 : 0) : c.recurring;
    const isArchived = req.body.isArchived !== undefined ? (req.body.isArchived ? 1 : 0) : c.isArchived;
    await q.exec("BEGIN");
    try {
      await q.run("UPDATE categories SET name = ?, recurring = ?, isArchived = ? WHERE id = ?", [name, recurring, isArchived, c.id]);
      await q.run("UPDATE limits SET name = ? WHERE categoryId = ?", [name, c.id]);
      await q.run("UPDATE operations SET category = ? WHERE categoryId = ?", [name, c.id]);
      await q.exec("COMMIT");
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
    return { ...c, name, recurring, isArchived };
  }),
);

// Удалить можно только запись без операций — иначе архив или объединение
router.delete(
  "/categories/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const c = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [req.params.id, username]);
    if (!c) throw new HttpError(404, "Категория не найдена");
    const { n } = await q.get(
      `SELECT (SELECT COUNT(*) FROM operations o JOIN limits l ON l.id = o.limitId WHERE l.categoryId = ? AND o.user = ?)
            + (SELECT COUNT(*) FROM operations WHERE categoryId = ? AND user = ?) AS n`,
      [c.id, username, c.id, username],
    );
    if (n > 0) throw bad("По этой записи есть операции — её можно только архивировать или объединить с другой");
    await q.run("DELETE FROM limits WHERE categoryId = ? AND user = ?", [c.id, username]);
    await q.run("DELETE FROM categories WHERE id = ?", [c.id]);
    return { ok: true };
  }),
);

// Объединить категорию с другой: все месяцы и операции переходят в target.
// Если в одном месяце есть обе — планы складываются, расходы переносятся.
router.post(
  "/categories/:id/merge",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const src = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [req.params.id, username]);
    const dst = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [req.body.intoId, username]);
    if (!src || !dst) throw new HttpError(404, "Категория не найдена");
    if (src.id === dst.id) throw bad("Нельзя объединить категорию саму с собой");
    if (src.kind !== dst.kind) throw bad("Категории разного типа");
    await q.exec("BEGIN");
    try {
      const rows = await q.all("SELECT * FROM limits WHERE categoryId = ? AND user = ?", [src.id, username]);
      for (const l of rows) {
        const twin = l.isDeleted
          ? null
          : await q.get(
              "SELECT * FROM limits WHERE categoryId = ? AND month = ? AND isDeleted = 0 AND user = ?",
              [dst.id, l.month, username],
            );
        if (twin) {
          await q.run("UPDATE limits SET amount = amount + ? WHERE id = ?", [l.amount, twin.id]);
          await q.run("UPDATE operations SET limitId = ? WHERE limitId = ?", [twin.id, l.id]);
          await q.run("UPDATE limits SET isDeleted = 1, categoryId = ?, name = ? WHERE id = ?", [dst.id, dst.name, l.id]);
        } else {
          await q.run("UPDATE limits SET categoryId = ?, name = ? WHERE id = ?", [dst.id, dst.name, l.id]);
        }
      }
      await q.run("UPDATE operations SET categoryId = ?, category = ? WHERE categoryId = ? AND user = ?", [dst.id, dst.name, src.id, username]);
      if (src.recurring && !dst.recurring) await q.run("UPDATE categories SET recurring = 1 WHERE id = ?", [dst.id]);
      await q.run("DELETE FROM categories WHERE id = ?", [src.id]);
      await q.exec("COMMIT");
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
    return { message: "Категории объединены", id: dst.id };
  }),
);

// ---------- Планы месяца (категории в месяце) ----------

// Для расходов totalSpent — траты по категории, для доходов — полученное по источнику
router.get(
  "/limits",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const { from, exclusiveTo, months } = period(req.query);
    const rows = await q.all(
      `
      SELECT l.*, COALESCE(c.name, l.name) AS name, COALESCE(c.recurring, l.recurring) AS recurring,
        COALESCE(sp.total, 0) + COALESCE(inc.total, 0) AS totalSpent,
        COALESCE(sp.cnt, 0) + COALESCE(inc.cnt, 0) AS opsCount
      FROM limits l
      LEFT JOIN categories c ON c.id = l.categoryId
      LEFT JOIN (
        SELECT limitId, SUM(amount) AS total, COUNT(*) AS cnt FROM operations
        WHERE type = 'expense' AND date >= ? AND date < ? AND user = ?
        GROUP BY limitId
      ) sp ON sp.limitId = l.id AND l.kind = 'expense'
      LEFT JOIN (
        SELECT categoryId, SUM(amount) AS total, COUNT(*) AS cnt FROM operations
        WHERE type = 'income' AND date >= ? AND date < ? AND user = ?
        GROUP BY categoryId
      ) inc ON inc.categoryId = l.categoryId AND l.kind = 'income'
      WHERE l.month IN (${marks(months)}) AND l.isDeleted = 0 AND l.user = ?
      `,
      [from, exclusiveTo, username, from, exclusiveTo, username, ...months, username],
    );
    rows.sort((a, b) => parseInt(a.month) - parseInt(b.month) || a.name.localeCompare(b.name, "ru"));
    return rows;
  }),
);

async function addLimit(username, { kind, categoryId, name, amount, month, recurring }) {
  const c = await ensureCategory(username, kind, { categoryId, name });
  const exists = await q.get(
    "SELECT id FROM limits WHERE categoryId = ? AND month = ? AND isDeleted = 0 AND user = ?",
    [c.id, month, username],
  );
  if (exists) throw bad(`«${c.name}» уже есть в этом месяце`);
  if (recurring !== undefined) {
    await q.run("UPDATE categories SET recurring = ? WHERE id = ?", [recurring ? 1 : 0, c.id]);
  }
  const r = await q.run(
    "INSERT INTO limits (name, amount, month, recurring, isDeleted, user, categoryId, kind) VALUES (?, ?, ?, 0, 0, ?, ?, ?)",
    [c.name, amount, month, username, c.id, kind],
  );
  return { id: r.lastID, categoryId: c.id, name: c.name, kind, amount, month };
}

const limitAmount = (a) => (isBlank(a) ? 0 : parseAmount(a));

router.post(
  "/limits",
  authenticate,
  handle(async (req) => {
    const { kind = "expense", categoryId, name, amount, month, recurring } = req.body;
    return addLimit(req.user.username, {
      kind: parseKind(kind),
      categoryId,
      name,
      amount: limitAmount(amount),
      month: parseMonth(month),
      recurring,
    });
  }),
);

// Добавить в месяц несколько категорий из справочника: items [{ categoryId, amount }]
router.post(
  "/limits/bulk",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const month = parseMonth(req.body.month);
    const items = Array.isArray(req.body.items) ? req.body.items : [];
    if (!items.length) throw bad("Ничего не выбрано");
    let created = 0;
    await q.exec("BEGIN");
    try {
      for (const it of items) {
        const c = await q.get("SELECT * FROM categories WHERE id = ? AND user = ?", [it.categoryId, username]);
        if (!c) throw bad("Категория не найдена");
        const exists = await q.get(
          "SELECT id FROM limits WHERE categoryId = ? AND month = ? AND isDeleted = 0 AND user = ?",
          [c.id, month, username],
        );
        if (exists) continue;
        await q.run(
          "INSERT INTO limits (name, amount, month, recurring, isDeleted, user, categoryId, kind) VALUES (?, ?, ?, 0, 0, ?, ?, ?)",
          [c.name, limitAmount(it.amount), month, username, c.id, c.kind],
        );
        if (c.isArchived) await q.run("UPDATE categories SET isArchived = 0 WHERE id = ?", [c.id]);
        created++;
      }
      await q.exec("COMMIT");
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
    return { created };
  }),
);

// Изменить сумму плана в месяце; recurring относится к категории
router.put(
  "/limits/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const id = parseInt(req.params.id);
    if (isNaN(id)) throw bad("Некорректный ID");
    const l = await q.get("SELECT * FROM limits WHERE id = ? AND user = ?", [id, username]);
    if (!l) throw new HttpError(404, "План с таким ID не найден");
    const amount = limitAmount(req.body.amount);
    await q.run("UPDATE limits SET amount = ? WHERE id = ?", [amount, id]);
    if (req.body.recurring !== undefined && l.categoryId) {
      await q.run("UPDATE categories SET recurring = ? WHERE id = ?", [req.body.recurring ? 1 : 0, l.categoryId]);
    }
    return { message: "План обновлен", id, amount };
  }),
);

// Убрать категорию из месяца (расходы по ней останутся)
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

// ---------- Справочник людей ----------

// Объединить человека с другим: все долги переходят к target
router.post(
  "/people/:id/merge",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const src = await q.get("SELECT * FROM people WHERE id = ? AND user = ?", [req.params.id, username]);
    const dst = await q.get("SELECT * FROM people WHERE id = ? AND user = ?", [req.body.intoId, username]);
    if (!src || !dst) throw new HttpError(404, "Человек не найден");
    if (src.id === dst.id) throw bad("Нельзя объединить человека с самим собой");
    await q.exec("BEGIN");
    try {
      await q.run("UPDATE debts SET personId = ?, debtFrom = ? WHERE personId = ? AND user = ?", [dst.id, dst.name, src.id, username]);
      await q.run("DELETE FROM people WHERE id = ?", [src.id]);
      await q.exec("COMMIT");
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
    return { message: "Объединено", id: dst.id };
  }),
);

async function ensurePerson(username, { personId, name }) {
  if (personId) {
    const p = await q.get("SELECT * FROM people WHERE id = ? AND user = ?", [personId, username]);
    if (!p) throw bad("Человек не найден");
    return p;
  }
  const n = parseName(name, "человека");
  const all = await q.all("SELECT * FROM people WHERE user = ?", [username]);
  const same = all.find((p) => normName(p.name) === normName(n));
  if (same) {
    if (same.isArchived) await q.run("UPDATE people SET isArchived = 0 WHERE id = ?", [same.id]);
    return same;
  }
  const r = await q.run("INSERT INTO people (name, user) VALUES (?, ?)", [n, username]);
  return { id: r.lastID, name: n, comment: null, isArchived: 0, user: username };
}

// Люди + сколько сейчас должен я / должны мне (на сегодня, по всем месяцам)
router.get(
  "/people",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    return q.all(
      `
      SELECT p.*,
        COUNT(d.id) AS debtsCount,
        MAX(d.date) AS lastDate,
        COALESCE(SUM(CASE WHEN d.direction = 'borrowed' THEN MAX(d.amount - COALESCE(pp.paid, 0), 0) END), 0) AS owe,
        COALESCE(SUM(CASE WHEN d.direction = 'lent' THEN MAX(d.amount - COALESCE(pp.paid, 0), 0) END), 0) AS owed
      FROM people p
      LEFT JOIN debts d ON d.personId = p.id AND d.user = p.user
      LEFT JOIN (SELECT debtId, SUM(amount) AS paid FROM debt_payments GROUP BY debtId) pp ON pp.debtId = d.id
      WHERE p.user = ?
      GROUP BY p.id
      ORDER BY p.isArchived, p.name COLLATE NOCASE
      `,
      [username],
    );
  }),
);

// Все долги человека с погашениями
router.get(
  "/people/:id/debts",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const person = await q.get("SELECT * FROM people WHERE id = ? AND user = ?", [req.params.id, username]);
    if (!person) throw new HttpError(404, "Человек не найден");
    const debts = await q.all(
      `SELECT d.*, a.name AS accountName, a.month AS accountMonth FROM debts d
       LEFT JOIN accounts a ON a.id = d.accountId
       WHERE d.personId = ? AND d.user = ? ORDER BY d.date DESC, d.id DESC`,
      [person.id, username],
    );
    const ids = debts.map((d) => d.id);
    const payments = ids.length
      ? await q.all(
          `SELECT p.*, a.name AS accountName FROM debt_payments p
           LEFT JOIN accounts a ON a.id = p.accountId
           WHERE p.debtId IN (${marks(ids)}) AND p.user = ? ORDER BY p.date, p.id`,
          [...ids, username],
        )
      : [];
    return {
      person,
      debts: debts.map((d) => {
        const own = payments.filter((p) => p.debtId === d.id);
        const paidTotal = own.reduce((s, p) => s + p.amount, 0);
        const remaining = Math.max(0, Math.round((d.amount - paidTotal) * 100) / 100);
        return { ...d, type: "debt", payments: own, paidTotal, remaining, paid: remaining <= 0.005 ? 1 : 0 };
      }),
    };
  }),
);

router.post(
  "/people",
  authenticate,
  handle(async (req) => ensurePerson(req.user.username, { name: req.body.name })),
);

// Переименование меняет имя во всех долгах
router.put(
  "/people/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const p = await q.get("SELECT * FROM people WHERE id = ? AND user = ?", [req.params.id, username]);
    if (!p) throw new HttpError(404, "Человек не найден");
    const name = req.body.name !== undefined ? parseName(req.body.name, "человека") : p.name;
    if (normName(name) !== normName(p.name)) {
      const clash = (await q.all("SELECT * FROM people WHERE user = ? AND id != ?", [username, p.id]))
        .find((x) => normName(x.name) === normName(name));
      if (clash) throw bad(`«${clash.name}» уже есть в справочнике`);
    }
    const comment = req.body.comment !== undefined ? parseComment(req.body.comment) : p.comment;
    const isArchived = req.body.isArchived !== undefined ? (req.body.isArchived ? 1 : 0) : p.isArchived;
    await q.run("UPDATE people SET name = ?, comment = ?, isArchived = ? WHERE id = ?", [name, comment, isArchived, p.id]);
    await q.run("UPDATE debts SET debtFrom = ? WHERE personId = ?", [name, p.id]);
    return { ...p, name, comment, isArchived };
  }),
);

router.delete(
  "/people/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const p = await q.get("SELECT * FROM people WHERE id = ? AND user = ?", [req.params.id, username]);
    if (!p) throw new HttpError(404, "Человек не найден");
    const { n } = await q.get("SELECT COUNT(*) AS n FROM debts WHERE personId = ? AND user = ?", [p.id, username]);
    if (n > 0) throw bad("У этого человека есть долги — его можно только архивировать или объединить");
    await q.run("DELETE FROM people WHERE id = ?", [p.id]);
    return { ok: true };
  }),
);

// ---------- Счета ----------

router.get(
  "/accounts",
  authenticate,
  handle(async (req) => {
    const { from, exclusiveTo } = period(req.query);
    return accountsWithBalance(req.user.username, from, exclusiveTo);
  }),
);

// Местное время сервера в формате БД
const localStamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const r2 = (n) => Math.round(n * 100) / 100;

async function getAccount(username, id) {
  const a = await q.get("SELECT * FROM accounts WHERE id = ? AND user = ? AND isDeleted = 0", [id, username]);
  if (!a) throw new HttpError(404, "Счёт не найден");
  return a;
}
const accountId = (v) => {
  const id = parseInt(v);
  if (isNaN(id)) throw bad("Некорректный ID");
  return id;
};
const parseColor = (color) => {
  if (color && !/^[a-z]{2,16}$/.test(color)) throw bad("Некорректный цвет");
  return color || null;
};
const parseBalance = (v) => {
  if (isBlank(v)) return null;
  const n = parseFloat(v);
  if (isNaN(n)) throw bad("Остаток должен быть числом");
  return r2(n);
};

async function setDefault(username, id, flag) {
  if (flag === undefined) return;
  if (flag) await q.run("UPDATE accounts SET isDefault = 0 WHERE user = ?", [username]);
  await q.run("UPDATE accounts SET isDefault = ? WHERE id = ? AND user = ?", [flag ? 1 : 0, id, username]);
}

// Привести остаток счёта на момент date к сумме balance корректировкой
async function adjustTo(username, id, balance, date, kind, comment) {
  const current = await balanceAt(username, id, date);
  const diff = r2(balance - current);
  if (Math.abs(diff) < 0.005) return 0;
  await q.run(
    "INSERT INTO account_adjustments (accountId, amount, date, kind, comment, user) VALUES (?, ?, ?, ?, ?, ?)",
    [id, diff, date, kind, comment, username],
  );
  return diff;
}

// Сколько записей ссылается на счёт
async function accountRefs(id) {
  const r = await q.get(
    `SELECT
      (SELECT COUNT(*) FROM operations WHERE accountId = $id) +
      (SELECT COUNT(*) FROM transfers WHERE accountId = $id OR accountToId = $id) +
      (SELECT COUNT(*) FROM debts WHERE accountId = $id) +
      (SELECT COUNT(*) FROM debt_payments WHERE accountId = $id) AS n`,
    { $id: id },
  );
  return r.n;
}

// Карточка счёта: остаток сейчас, корректировки, все счета для объединения
router.get(
  "/accounts/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const a = await getAccount(username, accountId(req.params.id));
    const adjustments = await q.all(
      "SELECT id, amount, date, kind, comment FROM account_adjustments WHERE accountId = ? AND user = ? ORDER BY date DESC, id DESC",
      [a.id, username],
    );
    const others = await q.all(
      "SELECT id, name, isArchived FROM accounts WHERE user = ? AND isDeleted = 0 AND id <> ? ORDER BY isArchived, name COLLATE NOCASE",
      [username, a.id],
    );
    return {
      ...a,
      balanceNow: await balanceAt(username, a.id, localStamp()),
      refs: await accountRefs(a.id),
      adjustments,
      others,
    };
  }),
);

router.post(
  "/accounts",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const name = parseName(req.body.name, "счета");
    const color = parseColor(req.body.color);
    const balance = parseBalance(req.body.balance) ?? 0;
    const date = req.body.date ? parseDateTime(req.body.date) : localStamp();
    const month = date.slice(5, 7) + date.slice(0, 4);
    const r = await q.run(
      "INSERT INTO accounts (name, opening, month, color, isDefault, isArchived, isDeleted, user) VALUES (?, 0, ?, ?, 0, 0, 0, ?)",
      [name, month, color, username],
    );
    if (balance) await adjustTo(username, r.lastID, balance, date, "initial", "Начальный остаток");
    await setDefault(username, r.lastID, req.body.isDefault);
    return { id: r.lastID, name, color };
  }),
);

// Изменение счёта. balance (необязательно) — фактический остаток на момент date:
// разница с расчётным запишется корректировкой.
router.put(
  "/accounts/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const a = await getAccount(username, accountId(req.params.id));
    const name = parseName(req.body.name ?? a.name, "счета");
    const color = req.body.color === undefined ? a.color : parseColor(req.body.color);
    const isArchived = req.body.isArchived === undefined ? a.isArchived : req.body.isArchived ? 1 : 0;
    const balance = parseBalance(req.body.balance);
    const date = req.body.date ? parseDateTime(req.body.date) : localStamp();
    await q.exec("BEGIN");
    try {
      await q.run("UPDATE accounts SET name = ?, color = ?, isArchived = ? WHERE id = ?", [name, color, isArchived, a.id]);
      if (isArchived) await q.run("UPDATE accounts SET isDefault = 0 WHERE id = ?", [a.id]);
      else await setDefault(username, a.id, req.body.isDefault);
      let adjusted = 0;
      if (balance !== null) {
        adjusted = await adjustTo(username, a.id, balance, date, "manual", parseComment(req.body.comment) || "Корректировка остатка");
      }
      await q.exec("COMMIT");
      return { id: a.id, name, color, isArchived, adjusted };
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
  }),
);

// Удаление: счёт без записей удаляется совсем, со записями — уходит в архив,
// а ненулевой остаток списывается корректировкой (история не меняется).
router.delete(
  "/accounts/:id",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const a = await getAccount(username, accountId(req.params.id));
    if ((await accountRefs(a.id)) === 0) {
      await q.run("DELETE FROM account_adjustments WHERE accountId = ?", [a.id]);
      await q.run("DELETE FROM accounts WHERE id = ?", [a.id]);
      return { deleted: true };
    }
    const date = req.query.date ? parseDateTime(req.query.date) : localStamp();
    await q.exec("BEGIN");
    try {
      const written = await adjustTo(username, a.id, 0, date, "archive", "Списание остатка при архивации");
      await q.run("UPDATE accounts SET isArchived = 1, isDefault = 0 WHERE id = ?", [a.id]);
      await q.exec("COMMIT");
      return { archived: true, written };
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
  }),
);

// Объединение: все записи счёта переходят в другой счёт. Корректировки с одной и той
// же датой складываются (например, «Наличка» ушла, «Наличные» пришли — взаимно гасятся).
router.post(
  "/accounts/:id/merge",
  authenticate,
  handle(async (req) => {
    const { username } = req.user;
    const src = await getAccount(username, accountId(req.params.id));
    const dst = await getAccount(username, accountId(req.body.into));
    if (src.id === dst.id) throw bad("Нельзя объединить счёт сам с собой");
    await q.exec("BEGIN");
    try {
      for (const [t, c] of [
        ["operations", "accountId"],
        ["transfers", "accountId"],
        ["transfers", "accountToId"],
        ["debts", "accountId"],
        ["debt_payments", "accountId"],
        ["account_adjustments", "accountId"],
      ]) {
        await q.run(`UPDATE ${t} SET ${c} = ? WHERE ${c} = ? AND user = ?`, [dst.id, src.id, username]);
      }
      // переводы между этими двумя счетами стали переводами внутри одного — убираем,
      // комиссию сохраняем как расход
      const inner = await q.all("SELECT * FROM transfers WHERE accountId = ? AND accountToId = ? AND user = ?", [dst.id, dst.id, username]);
      for (const t of inner) {
        if (t.fee > 0) {
          await q.run(
            "INSERT INTO account_adjustments (accountId, amount, date, kind, comment, user) VALUES (?, ?, ?, 'manual', ?, ?)",
            [dst.id, -t.fee, t.date, "Комиссия перевода (счета объединены)", username],
          );
        }
        await q.run("DELETE FROM transfers WHERE id = ?", [t.id]);
      }
      // одинаковые даты корректировок — в одну запись
      const groups = await q.all(
        `SELECT date, SUM(amount) AS total, MIN(id) AS keep, COUNT(*) AS n FROM account_adjustments
         WHERE accountId = ? AND kind IN ('migration', 'initial') GROUP BY date HAVING n > 1`,
        [dst.id],
      );
      for (const g of groups) {
        await q.run(
          "DELETE FROM account_adjustments WHERE accountId = ? AND date = ? AND kind IN ('migration', 'initial') AND id <> ?",
          [dst.id, g.date, g.keep],
        );
        if (Math.abs(g.total) < 0.005) await q.run("DELETE FROM account_adjustments WHERE id = ?", [g.keep]);
        else await q.run("UPDATE account_adjustments SET amount = ? WHERE id = ?", [r2(g.total), g.keep]);
      }
      const since = [src.month, dst.month].sort((x, y) => Number(x.slice(2) + x.slice(0, 2)) - Number(y.slice(2) + y.slice(0, 2)))[0];
      await q.run("UPDATE accounts SET month = ?, isDefault = MAX(isDefault, ?), isArchived = CASE WHEN ? = 0 THEN 0 ELSE isArchived END WHERE id = ?", [
        since,
        src.isDefault,
        src.isArchived,
        dst.id,
      ]);
      await q.run("DELETE FROM accounts WHERE id = ?", [src.id]);
      await q.exec("COMMIT");
      return { id: dst.id };
    } catch (e) {
      await q.exec("ROLLBACK").catch(() => {});
      throw e;
    }
  }),
);

router.delete(
  "/adjustments/:id",
  authenticate,
  handle(async (req) => {
    const r = await q.run("DELETE FROM account_adjustments WHERE id = ? AND user = ?", [
      accountId(req.params.id),
      req.user.username,
    ]);
    if (!r.changes) throw new HttpError(404, "Корректировка не найдена");
    return { ok: true };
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
        o.id, o.type, o.limitId, o.accountId, o.amount, o.date, o.comment, o.user,
        CASE WHEN o.type = 'expense' THEN l.categoryId ELSE o.categoryId END AS categoryId,
        CASE WHEN o.type = 'inflow' THEN o.category ELSE COALESCE(c.name, o.category, l.name) END AS category,
        COALESCE(c.name, l.name) AS limitName,
        l.amount AS limitAmount,
        l.month AS limitMonth,
        a.name AS accountName,
        a.month AS accountMonth
      FROM operations o
      LEFT JOIN limits l ON o.limitId = l.id AND l.user = ?
      LEFT JOIN categories c ON c.id = (CASE WHEN o.type = 'expense' THEN l.categoryId ELSE o.categoryId END)
      LEFT JOIN accounts a ON o.accountId = a.id AND a.user = ?
      WHERE o.date >= ? AND o.date < ? AND o.user = ?
      `,
      [username, username, from, exclusiveTo, username],
    );
  }),
);

const OPERATION_TYPES = ["income", "expense", "inflow"];

async function operationBody(username, body, { dateRequired }) {
  const { type, category, categoryId, categoryName, limitId, accountId, amount, date, comment } = body;
  if (!type || isBlank(amount) || !accountId) {
    throw bad("Не все обязательные поля заполнены");
  }
  if (!OPERATION_TYPES.includes(type)) {
    throw bad("Некорректный тип операции (ожидается 'income', 'expense' или 'inflow')");
  }
  const cat = typeof category === "string" ? category.trim() : "";
  let source = null;
  if (type === "income") {
    // источник дохода — из справочника (или новый по названию)
    if (!categoryId && !categoryName && !cat) throw bad("Для доходов необходимо указать источник");
    source = await ensureCategory(username, "income", { categoryId, name: categoryName || cat });
  }
  if (type === "expense" && (!limitId || isNaN(parseInt(limitId)))) {
    throw bad("Для расходов необходимо указать категорию");
  }
  return {
    type,
    category: type === "expense" ? null : source ? source.name : cat || null,
    categoryId: source ? source.id : null,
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
    const o = await operationBody(req.user.username, req.body, { dateRequired: false });
    const r = await q.run(
      "INSERT INTO operations (type, category, categoryId, limitId, accountId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [o.type, o.category, o.categoryId, o.limitId, o.accountId, o.amount, o.date, o.comment, req.user.username],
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
    const o = await operationBody(req.user.username, req.body, { dateRequired: true });
    const r = await q.run(
      "UPDATE operations SET type = ?, category = ?, categoryId = ?, limitId = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [o.type, o.category, o.categoryId, o.limitId, o.accountId, o.amount, o.date, o.comment, id, req.user.username],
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
  const { accountId, accountToId, amount, fee, date, comment } = body;
  if (!accountId || !accountToId || isBlank(amount)) {
    throw bad("Не все обязательные поля заполнены");
  }
  if (String(accountId) === String(accountToId)) throw bad("Счета перевода должны различаться");
  return {
    accountId,
    accountToId,
    amount: parseAmount(amount),
    fee: isBlank(fee) ? 0 : parseAmount(fee),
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
      "INSERT INTO transfers (accountId, accountToId, amount, fee, date, comment, user) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [t.accountId, t.accountToId, t.amount, t.fee, t.date, t.comment, req.user.username],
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
      "UPDATE transfers SET accountToId = ?, accountId = ?, amount = ?, fee = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [t.accountToId, t.accountId, t.amount, t.fee, t.date, t.comment, id, req.user.username],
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

async function debtBody(username, body, { dateRequired }) {
  const { debtFrom, personId, direction = "borrowed", accountId, amount, date, comment } = body;
  const hasName = typeof debtFrom === "string" && debtFrom.trim().length > 0;
  if (isBlank(amount) || !accountId || (!personId && !hasName) || !["borrowed", "lent"].includes(direction)) {
    throw bad("Не все обязательные поля заполнены");
  }
  const person = await ensurePerson(username, { personId, name: debtFrom });
  return {
    debtFrom: person.name,
    personId: person.id,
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
    const d = await debtBody(req.user.username, req.body, { dateRequired: false });
    const r = await q.run(
      "INSERT INTO debts (paid, direction, debtFrom, personId, accountId, amount, date, comment, user) VALUES (0, ?, ?, ?, ?, ?, ?, ?, ?)",
      [d.direction, d.debtFrom, d.personId, d.accountId, d.amount, d.date, d.comment, req.user.username],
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
    const d = await debtBody(req.user.username, req.body, { dateRequired: true });
    const r = await q.run(
      "UPDATE debts SET direction = ?, debtFrom = ?, personId = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
      [d.direction, d.debtFrom, d.personId, d.accountId, d.amount, d.date, d.comment, id, req.user.username],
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
    // можно простить часть: amount не больше остатка
    const amount = isBlank(req.body?.amount) ? left : parseAmount(req.body.amount, { positive: true });
    if (amount - left > 0.005) throw bad(`Сумма больше остатка долга (${left.toLocaleString("ru-RU")} ₸)`);
    const date = parseDateTime(req.body?.date, { required: false });
    if (date < debt.date.replace("T", " ")) throw bad("Дата раньше даты долга");
    const comment = parseComment(req.body?.comment);
    const r = await q.run(
      "INSERT INTO debt_payments (debtId, accountId, amount, date, comment, user, forgiven) VALUES (?, NULL, ?, ?, ?, ?, 1)",
      [debtId, amount, date, comment, username],
    );
    return { id: r.lastID, debtId, amount, date, comment, forgiven: 1 };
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

// Какие категории плана можно перенести из месяца month (MMYYYY) в следующий.
// Счета переносить не нужно: они общие для всех месяцев.
async function rolloverPlan(username, month) {
  const { next } = monthRange(month);
  // все категории месяца (расходы и доходы); постоянные предлагаются отмеченными
  const plans = await q.all(
    `SELECT l.*, COALESCE(c.name, l.name) AS name, COALESCE(c.recurring, 0) AS recurring
     FROM limits l LEFT JOIN categories c ON c.id = l.categoryId
     WHERE l.month = ? AND l.isDeleted = 0 AND l.user = ? ORDER BY l.kind, COALESCE(c.name, l.name) COLLATE NOCASE`,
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
    plans: plans.map((p) => ({
      id: p.id,
      categoryId: p.categoryId,
      kind: p.kind,
      name: p.name,
      amount: p.amount,
      recurring: p.recurring,
      exists: targetPlans.some((t) =>
        p.categoryId ? t.categoryId === p.categoryId : key(t.name) === key(p.name),
      ),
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
    // planIds — какие категории переносить
    const pick = (ids) => (item) => !Array.isArray(ids) || ids.includes(item.id);
    const plan = await rolloverPlan(username, month);
    // по умолчанию переносим только постоянные категории
    const plans = plan.plans.filter(
      Array.isArray(req.body.planIds) ? pick(req.body.planIds) : (p) => p.recurring,
    );
    const result = { createdPlans: 0 };

    await q.exec("BEGIN");
    try {
      for (const p of plans) {
        if (p.exists) continue;
        await q.run(
          "INSERT INTO limits (name, amount, month, recurring, isDeleted, user, categoryId, kind) VALUES (?, ?, ?, 0, 0, ?, ?, ?)",
          [p.name, p.amount, plan.next, username, p.categoryId, p.kind],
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
