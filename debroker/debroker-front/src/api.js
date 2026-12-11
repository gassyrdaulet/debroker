import axios from "axios";

const api = axios.create({
  timeout: 10000,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token");

    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
  },
  (error) => Promise.reject(error),
);

// Защита от двойного нажатия: тот же POST (адрес + тело) в течение
// нескольких секунд не уходит на сервер повторно — возвращается первый ответ.
const POST_DEDUP_MS = 4000;
const recentPosts = new Map();
const rawPost = api.post.bind(api);
api.post = (url, body, config) => {
  const now = Date.now();
  for (const [k, v] of recentPosts) if (now - v.at > POST_DEDUP_MS) recentPosts.delete(k);
  const key = url + "|" + JSON.stringify(body ?? null);
  const hit = recentPosts.get(key);
  if (hit) return hit.promise;
  const promise = rawPost(url, body, config);
  recentPosts.set(key, { promise, at: now });
  promise.catch(() => recentPosts.delete(key));
  return promise;
};

export const login = async (username, password) => {
  const { data } = await axios.post("/api/login", {
    username,
    password,
  });
  return data;
};

export const verifyToken = async (token) => {
  await axios.get("/api/verify-token", {
    headers: {
      Authorization: "Bearer " + token,
    },
  });
};

export const getTotals = async (from, to) => {
  const { data } = await api.get("/api/totals", {
    params: {
      from,
      to,
    },
  });
  return data;
};

export const getAccounts = async (from, to) => {
  const { data } = await api.get("/api/accounts", {
    params: {
      from,
      to,
    },
  });
  return data;
};

export const getAccount = async (id) => {
  const { data } = await api.get("/api/accounts/" + id);
  return data;
};

// { name, color, isDefault, balance, date } — balance: начальный остаток
export const createAccount = async (account) => {
  const { data } = await api.post("/api/accounts", account);
  return data;
};

// balance (необязательно) — фактический остаток на момент date, разница станет корректировкой
export const editAccount = async (id, account) => {
  const { data } = await api.put("/api/accounts/" + id, account);
  return data;
};

// Без записей — удаляется, с записями — уходит в архив
export const deleteAccount = async (id, date) => {
  const { data } = await api.delete("/api/accounts/" + id, { params: { date } });
  return data;
};

export const mergeAccount = async (id, into) => {
  const { data } = await api.post("/api/accounts/" + id + "/merge", { into });
  return data;
};

export const deleteAdjustment = async (id) => {
  await api.delete("/api/adjustments/" + id);
};

export const getLimits = async (from, to) => {
  const { data } = await api.get("/api/limits", {
    params: {
      from,
      to,
    },
  });
  return data;
};

export const createLimit = async (limit) => {
  const { data } = await api.post("/api/limits", limit);
  return data;
};

export const editLimit = async (id, limit) => {
  await api.put("/api/limits/" + id, limit);
};

export const deleteLimit = async (id) => {
  await api.delete("/api/limits/" + id);
};

export const getOperations = async (startDate, endDate) => {
  const { data } = await api.get("/api/operations", {
    params: {
      startDate,
      endDate,
    },
  });
  return data;
};

export const getTransfers = async (startDate, endDate) => {
  const { data } = await api.get("/api/transfers", {
    params: {
      startDate,
      endDate,
    },
  });
  return data;
};

export const getDebts = async (startDate, endDate) => {
  const { data } = await api.get("/api/debts", {
    params: {
      startDate,
      endDate,
    },
  });
  return data;
};

export const createOperation = async (operation) => {
  await api.post("/api/operations", operation);
};

export const createTransfer = async (transfers) => {
  await api.post("/api/transfers", transfers);
};

export const createDebt = async (debt) => {
  await api.post("/api/debts", debt);
};

export const editOperation = async (id, operation) => {
  await api.put("/api/operations/" + id, operation);
};

export const editTransfer = async (id, transfers) => {
  await api.put("/api/transfers/" + id, transfers);
};

export const editDebt = async (id, debt) => {
  await api.put("/api/debts/" + id, debt);
};

export const deleteOperation = async (id) => {
  await api.delete("/api/operations/" + id);
};

export const deleteTransfer = async (id) => {
  await api.delete("/api/transfers/" + id);
};

export const deleteDebt = async (id) => {
  await api.delete("/api/debts/" + id);
};

// ---------- Погашения долгов ----------

export const getDebtPayments = async (startDate, endDate) => {
  try {
    const { data } = await api.get("/api/debt-payments", {
      params: {
        startDate,
        endDate,
      },
    });
    return data;
  } catch (e) {
    // старый сервер без погашений — не ломаем загрузку остальных данных
    if (e?.response?.status === 404) return [];
    throw e;
  }
};

export const createDebtPayment = async (debtId, payment) => {
  await api.post(`/api/debts/${debtId}/payments`, payment);
};

export const forgiveDebt = async (debtId, body = {}) => {
  await api.post(`/api/debts/${debtId}/forgive`, body);
};

export const deleteDebtPayment = async (id) => {
  await api.delete("/api/debt-payments/" + id);
};

// ---------- Перенос месяца ----------

export const getRollover = async (month) => {
  const { data } = await api.get("/api/rollover", { params: { month } });
  return data;
};

export const doRollover = async (payload) => {
  const { data } = await api.post("/api/rollover", payload);
  return data;
};

// ---------- Справочники ----------

export const getCategories = async () => (await api.get("/api/categories")).data;
export const getCategoryHistory = async (id) => (await api.get(`/api/categories/${id}/history`)).data;
export const createCategory = async (body) => (await api.post("/api/categories", body)).data;
export const editCategory = async (id, body) => (await api.put(`/api/categories/${id}`, body)).data;
export const deleteCategory = async (id) => (await api.delete(`/api/categories/${id}`)).data;
export const deletePerson = async (id) => (await api.delete(`/api/people/${id}`)).data;
export const mergeCategory = async (id, intoId) =>
  (await api.post(`/api/categories/${id}/merge`, { intoId })).data;

export const addLimitsBulk = async (month, items) =>
  (await api.post("/api/limits/bulk", { month, items })).data;

export const getPeople = async () => (await api.get("/api/people")).data;
export const getPersonDebts = async (id) => (await api.get(`/api/people/${id}/debts`)).data;
export const createPerson = async (body) => (await api.post("/api/people", body)).data;
export const editPerson = async (id, body) => (await api.put(`/api/people/${id}`, body)).data;
export const mergePerson = async (id, intoId) =>
  (await api.post(`/api/people/${id}/merge`, { intoId })).data;
