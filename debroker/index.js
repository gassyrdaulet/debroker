import "./shim.js";
import "./env.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import db from "./db/database.js";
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

// Даты в БД хранятся как строки ("YYYY-MM-DDTHH:mm:ss" или "YYYY-MM-DD HH:mm:ss" —
// формат исторически не всегда одинаковый). Если использовать голую "YYYY-MM-DD"
// как верхнюю границу в BETWEEN, любая запись ЭТОГО ЖЕ дня с временем окажется
// лексикографически больше границы и будет случайно исключена. Поэтому для
// сравнения по дате-времени берём начало СЛЕДУЮЩЕГО календарного дня — это
// однозначно больше любой временной метки внутри выбранного дня.
function exclusiveEndDate(dateStr) {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + 1);
  return d.toISOString().split("T")[0];
}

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

router.get("/totals", authenticate, (req, res) => {
  const { username } = req.user;
  const { from, to } = req.query;

  if (!from) {
    return res.status(400).json({ error: "Укажите дату начала периода" });
  }

  const toDate = to || new Date().toISOString().split("T")[0];

  const months = [];
  let current = new Date(from);
  const end = new Date(toDate);
  current.setDate(1);
  end.setDate(1);

  while (current <= end) {
    let formattedMonth = current.toISOString().slice(0, 7).replace("-", ""); // YYYYMM
    let formatted = formattedMonth.slice(4, 6) + formattedMonth.slice(0, 4); // MMYYYY
    months.push(formatted);
    current.setMonth(current.getMonth() + 1);
  }

  if (months.length === 0) {
    return res.status(400).json({ error: "Некорректный период" });
  }

  const placeholders = months.map(() => "?").join(",");
  const exclusiveTo = exclusiveEndDate(toDate);

  db.get(
    `
    SELECT
      COALESCE(SUM(CASE WHEN type = 'income' THEN amount END), 0) AS totalIncome,
      COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS totalExpense
    FROM operations
    WHERE date >= ? AND date < ? AND user = ?
    `,
    [from, exclusiveTo, username],
    (err, row) => {
      if (err) return res.status(500).json({ error: err.message });
      db.get(
        `
        SELECT
          COALESCE(SUM(CASE
            WHEN paid = 0 AND direction = 'lent' THEN -amount
            WHEN paid = 0 THEN amount
            ELSE 0 END), 0) AS totalDebt
        FROM debts
        WHERE date >= ? AND date < ? AND user = ?
        `,
        [from, exclusiveTo, username],
        (err, debtsRow) => {
          if (err) return res.status(500).json({ error: err.message });

          db.get(
            `
            SELECT COALESCE(SUM(amount), 0) AS totalLimits
            FROM limits
            WHERE month IN (${placeholders}) AND isDeleted = 0 AND user = ?
            `,
            [...months, username],

            (err2, limitRow) => {
              if (err2) return res.status(500).json({ error: err2.message });

              db.get(
                `
                SELECT COALESCE(SUM(opening), 0) AS totalOpenings
                FROM accounts
                WHERE month IN (${placeholders}) AND isDeleted = 0 AND user = ?
                `,
                [...months, username],
                (err2, accountRow) => {
                  if (err2)
                    return res.status(500).json({ error: err2.message });

                  res.json({
                    ...row,
                    totalOpenings: accountRow.totalOpenings,
                    totalLimits: limitRow.totalLimits,
                    totalDebt: debtsRow.totalDebt,
                  });
                },
              );
            },
          );
        },
      );
    },
  );
});

router.get("/limits", authenticate, (req, res) => {
  const { username } = req.user;
  const { from, to } = req.query;
  const toDate = to || new Date().toISOString().split("T")[0];
  const months = [];
  let current = new Date(from);
  const end = new Date(toDate);
  current.setDate(1);
  end.setDate(1);
  while (current <= end) {
    let formattedMonth = current.toISOString().slice(0, 7).replace("-", "");
    let formatted = formattedMonth.slice(4, 6) + formattedMonth.slice(0, 4);
    months.push(formatted);
    current.setMonth(current.getMonth() + 1);
  }
  if (months.length === 0) {
    return res.status(400).json({ error: "Некорректный период" });
  }
  const placeholders = months.map(() => "?").join(",");
  const exclusiveTo = exclusiveEndDate(toDate);
  db.all(
    `
    SELECT
      l.*,
      COALESCE(SUM(o.amount), 0) AS totalSpent
    FROM limits l
    LEFT JOIN operations o ON o.limitId = l.id AND o.type = 'expense'
      AND o.date >= ? AND o.date < ?
    WHERE l.month IN (${placeholders}) AND l.isDeleted = 0 AND l.user = ?
    GROUP BY l.id
    `,
    [from, exclusiveTo, ...months, username],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      rows.sort((a, b) => parseInt(a.month) - parseInt(b.month));
      res.json(rows);
    },
  );
});

router.get("/accounts", authenticate, (req, res) => {
  const { username } = req.user;
  const { from, to } = req.query;
  const toDate = to || new Date().toISOString().split("T")[0];
  const months = [];
  let current = new Date(from);
  const end = new Date(toDate);
  current.setDate(1);
  end.setDate(1);
  while (current <= end) {
    let formattedMonth = current.toISOString().slice(0, 7).replace("-", "");
    let formatted = formattedMonth.slice(4, 6) + formattedMonth.slice(0, 4);
    months.push(formatted);
    current.setMonth(current.getMonth() + 1);
  }
  if (months.length === 0) {
    return res.status(400).json({ error: "Некорректный период" });
  }
  const placeholders = months.map(() => "?").join(",");
  const exclusiveTo = exclusiveEndDate(toDate);
  db.all(
    `
    SELECT
      a.*,
      COALESCE(o.sumIncome,0)
      - COALESCE(o.sumExpense,0)
      + COALESCE(d.sumDebt,0)
      - COALESCE(t1.sumTransferOut,0)
      + COALESCE(t2.sumTransferIn,0) AS balanceDiff
    FROM accounts a
    LEFT JOIN (
      SELECT accountId,
        SUM(CASE WHEN type='income' THEN amount END) AS sumIncome,
        SUM(CASE WHEN type='expense' THEN amount END) AS sumExpense
      FROM operations
      WHERE date >= ? AND date < ?
      GROUP BY accountId
    ) o ON o.accountId = a.id
    LEFT JOIN (
      SELECT accountId,
        SUM(CASE
          WHEN paid=0 AND direction='lent' THEN -amount
          WHEN paid=0 THEN amount
          ELSE 0 END) AS sumDebt
      FROM debts
      WHERE date >= ? AND date < ?
      GROUP BY accountId
    ) d ON d.accountId = a.id
    LEFT JOIN (
      SELECT accountId,
        SUM(amount) AS sumTransferOut
      FROM transfers
      WHERE date >= ? AND date < ?
      GROUP BY accountId
    ) t1 ON t1.accountId = a.id
    LEFT JOIN (
      SELECT accountToId,
        SUM(amount) AS sumTransferIn
      FROM transfers
      WHERE date >= ? AND date < ?
      GROUP BY accountToId
    ) t2 ON t2.accountToId = a.id
    WHERE a.month IN (${placeholders}) AND a.isDeleted = 0 AND a.user = ?
    `,
    [
      from, exclusiveTo,
      from, exclusiveTo,
      from, exclusiveTo,
      from, exclusiveTo,
      ...months,
      username,
    ],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }

      rows.sort((a, b) => parseInt(a.month) - parseInt(b.month));
      res.json(rows);
    },
  );
});

router.get("/operations", authenticate, (req, res) => {
  const { username } = req.user;
  const { startDate, endDate } = req.query;
  const currentDate = new Date().toISOString().split("T")[0];
  const finalEndDate = endDate || currentDate;
  if (!startDate) {
    return res
      .status(400)
      .json({ error: "Укажите startDate в формате YYYY-MM-DD" });
  }
  const query = `
    SELECT 
      operations.*, 
      limits.name AS limitName, 
      limits.amount AS limitAmount, 
      limits.month AS limitMonth,
      accounts.name AS accountName, 
      accounts.month AS accountMonth
    FROM operations
    LEFT JOIN limits ON operations.limitId = limits.id and limits.user = ?
    LEFT JOIN accounts ON operations.accountId = accounts.id and accounts.user = ?
    WHERE operations.date >= ? AND operations.date < ? AND operations.user = ?
  `;
  db.all(
    query,
    [username, username, startDate, exclusiveEndDate(finalEndDate), username],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    },
  );
});

router.get("/transfers", authenticate, (req, res) => {
  const { username } = req.user;
  const { startDate, endDate } = req.query;
  const currentDate = new Date().toISOString().split("T")[0];
  const finalEndDate = endDate || currentDate;
  if (!startDate) {
    return res
      .status(400)
      .json({ error: "Укажите startDate в формате YYYY-MM-DD" });
  }
  const query = `
    SELECT 
      transfers.*,
      accounts.name AS accountName, 
      accounts.month AS accountMonth,
      accountsTo.name AS accountToName, 
      accountsTo.month AS accountToMonth
    FROM transfers
    LEFT JOIN accounts ON transfers.accountId = accounts.id and accounts.user = ?
    LEFT JOIN accounts accountsTo ON transfers.accountToId = accountsTo.id and accountsTo.user = ?
    WHERE transfers.date >= ? AND transfers.date < ? AND transfers.user = ?
  `;
  db.all(
    query,
    [username, username, startDate, exclusiveEndDate(finalEndDate), username],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows);
    },
  );
});

router.get("/debts", authenticate, (req, res) => {
  const { username } = req.user;
  const { startDate, endDate } = req.query;
  const currentDate = new Date().toISOString().split("T")[0];
  const finalEndDate = endDate || currentDate;
  if (!startDate) {
    return res
      .status(400)
      .json({ error: "Укажите startDate в формате YYYY-MM-DD" });
  }
  const query = `
    SELECT 
      debts.*, 
      accounts.name AS accountName, 
      accounts.month AS accountMonth
    FROM debts
    LEFT JOIN accounts ON debts.accountId = accounts.id and accounts.user = ?
    WHERE debts.date >= ? AND debts.date < ? AND debts.user = ?
  `;
  db.all(query, [username, startDate, exclusiveEndDate(finalEndDate), username], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

router.post("/limits", authenticate, (req, res) => {
  const { username } = req.user;
  const { name, amount, month } = req.body;
  if (!name || (!amount && amount !== 0) || !month) {
    return res.status(400).json({ error: "Не все поля заполнены" });
  }
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > 50
  ) {
    return res.status(400).json({ error: "Некорректное название лимита" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  if (!/^\d{6}$/.test(month)) {
    return res
      .status(400)
      .json({ error: "Неверный формат месяца (ожидается ММГГГГ)" });
  }
  db.run(
    "INSERT INTO limits (name, amount, month, isDeleted, user) VALUES (?, ?, ?, 0, ?)",
    [name.trim(), parsedAmount, month, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        id: this.lastID,
        name: name.trim(),
        amount: parsedAmount,
        month,
        isDeleted: 0,
      });
    },
  );
});

router.put("/limits/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  const { name, amount, month } = req.body;
  if (!id || isNaN(parseInt(id))) {
    return res.status(400).json({ error: "Некорректный ID" });
  }
  if (!name || (!amount && amount !== 0) || !month) {
    return res.status(400).json({ error: "Не все поля заполнены" });
  }
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > 50
  ) {
    return res.status(400).json({ error: "Некорректное название лимита" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  if (!/^\d{6}$/.test(month)) {
    return res
      .status(400)
      .json({ error: "Неверный формат месяца (ожидается ММГГГГ)" });
  }
  db.run(
    "UPDATE limits SET name = ?, amount = ?, month = ? WHERE id = ? AND user = ?",
    [name.trim(), parsedAmount, month, id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) {
        return res.status(404).json({ error: "Лимит с таким ID не найден" });
      }
      res.json({
        message: "Лимит обновлен",
        id,
        name: name.trim(),
        amount: parsedAmount,
        month,
      });
    },
  );
});

router.delete("/limits/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  db.run(
    "UPDATE limits SET isDeleted = 1 WHERE id = ? AND user = ?",
    [id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "Лимит удален" });
    },
  );
});

router.post("/accounts", authenticate, (req, res) => {
  const { username } = req.user;
  const { name, month, opening } = req.body;
  if (
    !name ||
    !month ||
    opening === null ||
    opening === undefined ||
    opening === ""
  ) {
    return res.status(400).json({ error: "Не все поля заполнены" });
  }
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > 50
  ) {
    return res.status(400).json({ error: "Некорректное название счета" });
  }
  const openingAmount = parseFloat(opening);
  if (isNaN(openingAmount)) {
    return res.status(400).json({ error: "Остаток должен быть числом" });
  }
  if (!/^\d{6}$/.test(month)) {
    return res
      .status(400)
      .json({ error: "Неверный формат месяца (ожидается ММГГГГ)" });
  }
  db.run(
    "INSERT INTO accounts (name, opening, month, isDeleted, user) VALUES (?, ?, ?, 0, ?)",
    [name.trim(), openingAmount, month, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        id: this.lastID,
        name: name.trim(),
        opening: openingAmount,
        month,
        isDeleted: 0,
      });
    },
  );
});

router.put("/accounts/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  const { name, month, opening } = req.body;
  if (!id || isNaN(parseInt(id))) {
    return res.status(400).json({ error: "Некорректный ID" });
  }
  if (
    !name ||
    !month ||
    opening === null ||
    opening === undefined ||
    opening === ""
  ) {
    return res.status(400).json({ error: "Не все поля заполнены" });
  }
  if (
    typeof name !== "string" ||
    name.trim().length === 0 ||
    name.length > 50
  ) {
    return res.status(400).json({ error: "Некорректное название счета" });
  }
  const openingAmount = parseFloat(opening);
  if (isNaN(openingAmount)) {
    return res.status(400).json({ error: "Остаток должен быть числом" });
  }
  if (!/^\d{6}$/.test(month)) {
    return res
      .status(400)
      .json({ error: "Неверный формат месяца (ожидается ММГГГГ)" });
  }
  db.run(
    "UPDATE accounts SET name = ?, opening = ?, month = ? WHERE id = ? AND user = ?",
    [name.trim(), openingAmount, month, id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) {
        return res.status(404).json({ error: "Счет с таким ID не найден" });
      }
      res.json({
        message: "Счет обновлен",
        id,
        name: name.trim(),
        amount: openingAmount,
        month,
      });
    },
  );
});

router.delete("/accounts/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  db.run(
    "UPDATE accounts SET isDeleted = 1 WHERE id = ? AND user = ?",
    [id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "Счет удален" });
    },
  );
});

router.post("/operations", authenticate, (req, res) => {
  const { username } = req.user;
  const { type, category, limitId, accountId, amount, date, comment } =
    req.body;
  let createdDate = date;
  if (!type || (!amount && amount !== 0) || !accountId) {
    return res
      .status(400)
      .json({ error: "Не все обязательные поля заполнены" });
  }
  if (type !== "income" && type !== "expense") {
    return res.status(400).json({
      error: "Некорректный тип операции (ожидается 'income' или 'expense')",
    });
  }
  if (
    type === "income" &&
    (!category || typeof category !== "string" || category.trim().length === 0)
  ) {
    return res
      .status(400)
      .json({ error: "Для доходов необходимо указать категорию" });
  }
  if (type === "expense" && (!limitId || isNaN(parseInt(limitId)))) {
    return res
      .status(400)
      .json({ error: "Для расходов необходимо указать корректный limitId" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  const currentDate = new Date().toISOString().slice(0, 19).replace("T", " "); // Получаем текущую дату в нужном формате
  if (!date) {
    createdDate = currentDate;
  } else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) {
    return res.status(400).json({
      error:
        "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    });
  }
  const trimmedComment = comment ? comment.trim() : "";
  if (trimmedComment.length > 255) {
    return res
      .status(400)
      .json({ error: "Комментарий слишком длинный (максимум 255 символов)" });
  }
  db.run(
    "INSERT INTO operations (type, category, limitId, accountId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [
      type,
      category || null,
      limitId || null,
      accountId,
      parsedAmount,
      createdDate,
      trimmedComment,
      username,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        id: this.lastID,
        type,
        category: category || null,
        limitId: limitId || null,
        accountId,
        amount: parsedAmount,
        date: createdDate,
        comment: trimmedComment,
      });
    },
  );
});

router.post("/transfers", authenticate, (req, res) => {
  const { username } = req.user;
  const { accountId, accountToId, amount, date, comment } = req.body;
  let createdDate = date;
  if (!accountToId || (!amount && amount !== 0) || !accountId) {
    return res
      .status(400)
      .json({ error: "Не все обязательные поля заполнены" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  const currentDate = new Date().toISOString().slice(0, 19).replace("T", " "); // Получаем текущую дату в нужном формате
  if (!date) {
    createdDate = currentDate;
  } else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) {
    return res.status(400).json({
      error:
        "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    });
  }
  const trimmedComment = comment ? comment.trim() : "";
  if (trimmedComment.length > 255) {
    return res
      .status(400)
      .json({ error: "Комментарий слишком длинный (максимум 255 символов)" });
  }
  db.run(
    "INSERT INTO transfers (accountId, accountToId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?)",
    [
      accountId,
      accountToId,
      parsedAmount,
      createdDate,
      trimmedComment,
      username,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        id: this.lastID,
        accountId,
        accountToId,
        amount: parsedAmount,
        date: createdDate,
        comment: trimmedComment,
      });
    },
  );
});

router.post("/debts", authenticate, (req, res) => {
  const { username } = req.user;
  const {
    debtFrom,
    paid = 0,
    direction = "borrowed",
    accountId,
    amount,
    date,
    comment,
  } = req.body;
  let createdDate = date;
  if (
    (!amount && amount !== 0) ||
    !accountId ||
    !debtFrom ||
    typeof debtFrom !== "string" ||
    debtFrom.trim().length === 0 ||
    ![0, 1].includes(paid) ||
    !["borrowed", "lent"].includes(direction)
  ) {
    return res
      .status(400)
      .json({ error: "Не все обязательные поля заполнены" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  const currentDate = new Date().toISOString().slice(0, 19).replace("T", " "); // Получаем текущую дату в нужном формате
  if (!date) {
    createdDate = currentDate;
  } else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) {
    return res.status(400).json({
      error:
        "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    });
  }
  const trimmedComment = comment ? comment.trim() : "";
  if (trimmedComment.length > 255) {
    return res
      .status(400)
      .json({ error: "Комментарий слишком длинный (максимум 255 символов)" });
  }
  db.run(
    "INSERT INTO debts (paid, direction, debtFrom, accountId, amount, date, comment, user) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [
      paid,
      direction,
      debtFrom,
      accountId,
      parsedAmount,
      createdDate.replace("T", " "),
      trimmedComment,
      username,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({
        id: this.lastID,
        paid,
        direction,
        debtFrom,
        accountId,
        amount: parsedAmount,
        date: createdDate,
        comment: trimmedComment,
      });
    },
  );
});

router.put("/operations/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  const { type, category, limitId, accountId, amount, date, comment } =
    req.body;
  if (!id || isNaN(parseInt(id))) {
    return res.status(400).json({ error: "Некорректный ID операции" });
  }
  if (!type || (!amount && amount !== 0) || !date || !accountId) {
    return res
      .status(400)
      .json({ error: "Не все обязательные поля заполнены" });
  }
  if (type !== "income" && type !== "expense") {
    return res.status(400).json({
      error: "Некорректный тип операции (ожидается 'income' или 'expense')",
    });
  }
  if (
    type === "income" &&
    (!category || typeof category !== "string" || category.trim().length === 0)
  ) {
    return res
      .status(400)
      .json({ error: "Для доходов необходимо указать категорию" });
  }
  if (type === "expense" && (!limitId || isNaN(parseInt(limitId)))) {
    return res
      .status(400)
      .json({ error: "Для расходов необходимо указать корректный limitId" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) {
    return res.status(400).json({
      error:
        "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    });
  }
  const trimmedComment = comment ? comment.trim() : "";
  if (trimmedComment.length > 255) {
    return res
      .status(400)
      .json({ error: "Комментарий слишком длинный (максимум 255 символов)" });
  }
  db.run(
    "UPDATE operations SET type = ?, category = ?, limitId = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
    [
      type,
      category || null,
      limitId || null,
      accountId,
      parsedAmount,
      date.replace("T", " "),
      trimmedComment,
      id,
      username,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) {
        return res.status(404).json({ error: "Операция не найдена" });
      }
      res.json({ message: "Операция обновлена" });
    },
  );
});

router.put("/transfers/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  const { accountToId, accountId, amount, date, comment } = req.body;
  if (!id || isNaN(parseInt(id))) {
    return res.status(400).json({ error: "Некорректный ID операции" });
  }
  if ((!amount && amount !== 0) || !date || !accountId || !accountToId) {
    return res
      .status(400)
      .json({ error: "Не все обязательные поля заполнены" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) {
    return res.status(400).json({
      error:
        "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    });
  }
  const trimmedComment = comment ? comment.trim() : "";
  if (trimmedComment.length > 255) {
    return res
      .status(400)
      .json({ error: "Комментарий слишком длинный (максимум 255 символов)" });
  }
  db.run(
    "UPDATE transfers SET accountToId = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
    [
      accountToId,
      accountId,
      parsedAmount,
      date.replace("T", " "),
      trimmedComment,
      id,
      username,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) {
        return res.status(404).json({ error: "Операция не найдена" });
      }
      res.json({ message: "Операция обновлена" });
    },
  );
});

router.put("/debts/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  const {
    paid = 0,
    direction = "borrowed",
    debtFrom,
    accountId,
    amount,
    date,
    comment,
  } = req.body;
  if (!id || isNaN(parseInt(id))) {
    return res.status(400).json({ error: "Некорректный ID операции" });
  }
  if (
    (!amount && amount !== 0) ||
    !date ||
    !accountId ||
    !debtFrom ||
    typeof debtFrom !== "string" ||
    debtFrom.trim().length === 0 ||
    ![0, 1].includes(paid) ||
    !["borrowed", "lent"].includes(direction)
  ) {
    return res
      .status(400)
      .json({ error: "Не все обязательные поля заполнены" });
  }
  const parsedAmount = parseFloat(amount);
  if (isNaN(parsedAmount) || parsedAmount < 0) {
    return res
      .status(400)
      .json({ error: "Сумма должна быть положительным числом" });
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(date)) {
    return res.status(400).json({
      error:
        "Некорректный формат даты (ожидается ГГГГ-ММ-ДДTHH:MM или ГГГГ-ММ-ДДTHH:MM:SS)",
    });
  }
  const trimmedComment = comment ? comment.trim() : "";
  if (trimmedComment.length > 255) {
    return res
      .status(400)
      .json({ error: "Комментарий слишком длинный (максимум 255 символов)" });
  }
  db.run(
    "UPDATE debts SET paid = ?, direction = ?, debtFrom = ?, accountId = ?, amount = ?, date = ?, comment = ? WHERE id = ? AND user = ?",
    [
      paid,
      direction,
      debtFrom,
      accountId,
      parsedAmount,
      date.replace("T", " "),
      trimmedComment,
      id,
      username,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      if (this.changes === 0) {
        return res.status(404).json({ error: "Операция не найдена" });
      }
      res.json({ message: "Операция обновлена" });
    },
  );
});

router.delete("/operations/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  db.run(
    "DELETE FROM operations WHERE id = ? AND user = ?",
    [id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "Операция удалена" });
    },
  );
});

router.delete("/transfers/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  db.run(
    "DELETE FROM transfers WHERE id = ? AND user = ?",
    [id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "Операция удалена" });
    },
  );
});

router.delete("/debts/:id", authenticate, (req, res) => {
  const { username } = req.user;
  const { id } = req.params;
  db.run(
    "DELETE FROM debts WHERE id = ? AND user = ?",
    [id, username],
    function (err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: "Операция удалена" });
    },
  );
});

app.use("/api", router);

const PORT = Number(process.env.PORT) || 4242;
const HOST = process.env.HOST || "0.0.0.0";
app.listen(PORT, HOST, () =>
  console.log(`Сервис запущен: http://localhost:${PORT}`),
);
