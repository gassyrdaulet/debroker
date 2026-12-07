<template>
  <n-config-provider :locale="ruRU" :date-locale="dateRuRU" :theme-overrides="themeOverrides">
    <n-message-provider>
      <n-dialog-provider>
        <n-loading-bar-provider>
          <div v-if="authLoading" class="center-spin">
            <n-spin size="large" />
          </div>
          <div v-else class="app">
            <LoginForm v-if="!isAuth" @setIsAuth="setIsAuth" />

            <template v-else>
              <HeaderBar
                :startDate="startDate"
                :endDate="endDate"
                @changeDates="showDateModal = true"
                @shift="shiftMonth"
                @setIsAuth="setIsAuth"
                @updateAll="updateAll(undefined, undefined, true)"
                :loading="refreshing"
              />

              <template v-if="currentPage === 'home'">
                <StatsPanel :totals="totals" />

                <div class="gap"></div>

                <AccountsScroll
                  :accounts="accounts"
                  @setModalOpen="
                    (v) => {
                      accountsModal = true;
                      account = v;
                    }
                  "
                />

                <div class="gap"></div>

                <LimitsScroll
                  :totals="totals"
                  :limits="limits"
                  @setModalOpen="
                    (v) => {
                      limitsModal = true;
                      limit = v;
                    }
                  "
                />

                <div class="gap"></div>

                <TransactionsTabs
                  :accounts="accounts"
                  :limits="limits"
                  :expenses="expenses"
                  :incomes="incomes"
                  :transfers="transfers"
                  :debts="debts"
                  @setModalOpen="
                    (v, defaultTypeValue) => {
                      transactionsModal = true;
                      transaction = v;
                      defaultType = defaultTypeValue || 'expense';
                    }
                  "
                />
              </template>

              <AnalyticsScreen v-else :startDate="startDate" :endDate="endDate" />

              <div class="bottom-nav">
                <div
                  class="bottom-nav-item"
                  :class="{ active: currentPage === 'home' }"
                  @click="currentPage = 'home'"
                >
                  <Ic name="home" :size="23" />
                  <n-text depth="3">Главная</n-text>
                </div>
                <div
                  class="bottom-nav-item"
                  :class="{ active: currentPage === 'analytics' }"
                  @click="currentPage = 'analytics'"
                >
                  <Ic name="chart" :size="23" />
                  <n-text depth="3">Аналитика</n-text>
                </div>
              </div>
            </template>
          </div>
          <n-modal v-model:show="showDateModal">
            <n-card class="modal" title="Период" closable @close="showDateModal = false">
              <MonthGrid :modelValue="monthInput" @update:modelValue="handleMonthChange" />
              <div class="until">
                <span>Учитывать по</span>
                <n-select
                  size="small"
                  style="width: 90px"
                  :value="untilDay"
                  :options="dayOptions"
                  @update:value="setUntil"
                />
                <span class="muted">число</span>
              </div>
              <template #footer>
                <n-space justify="end">
                  <n-button @click="showDateModal = false">Отмена</n-button>
                  <n-button @click="savePeriodAndUpdate" type="primary">Применить</n-button>
                </n-space>
              </template>
            </n-card>
          </n-modal>
          <AccountsModal
            v-model:show="accountsModal"
            :account="account"
            @updateAll="updateAll"
          />
          <LimitsModal
            v-model:show="limitsModal"
            :limit="limit"
            @updateAll="updateAll"
          />
          <TransactionsModal
            v-model:show="transactionsModal"
            :transaction="transaction"
            :default-type="defaultType"
            :accounts="accounts"
            :limits="limits"
            @updateAll="updateAll"
          />
        </n-loading-bar-provider>
      </n-dialog-provider>
    </n-message-provider>
  </n-config-provider>
</template>

<script setup>
import { ref, computed, onBeforeMount, watch } from "vue";
import {
  getOperations,
  getLimits,
  getAccounts,
  getTotals,
  verifyToken,
  getTransfers,
  getDebts,
} from "./api";
import { ruRU, dateRuRU, createDiscreteApi } from "naive-ui";

import MonthGrid from "./components/MonthGrid.vue";
import LoginForm from "./components/LoginForm.vue";
import HeaderBar from "./components/HeaderBar.vue";
import StatsPanel from "./components/StatsPanel.vue";
import AccountsScroll from "./components/AccountsScroll.vue";
import LimitsScroll from "./components/LimitsScroll.vue";
import TransactionsTabs from "./components/TransactionsTabs.vue";
import AnalyticsScreen from "./components/AnalyticsScreen.vue";
import LimitsModal from "./components/LimitsModal.vue";
import AccountsModal from "./components/AccountsModal.vue";
import TransactionsModal from "./components/TransactionsModal.vue";

const themeOverrides = {
  common: {
    primaryColor: "#16171b",
    primaryColorHover: "#33353d",
    primaryColorPressed: "#000000",
    primaryColorSuppl: "#16171b",
    borderRadius: "12px",
    fontFamily: "'Manrope', system-ui, -apple-system, 'Segoe UI', sans-serif",
    inputColor: "#f1f1ed",
    inputColorDisabled: "#f1f1ed",
    borderColor: "transparent",
    fontWeightStrong: "600",
  },
  Button: { borderRadiusMedium: "12px", fontWeight: "600" },
  Card: { borderRadius: "22px" },
  Input: {
    color: "#f1f1ed",
    colorFocus: "#ffffff",
    border: "1px solid transparent",
    borderHover: "1px solid #cfcfc8",
    borderFocus: "1px solid #16171b",
    boxShadowFocus: "none",
    heightMedium: "44px",
    borderRadius: "12px",
  },
  InternalSelection: {
    color: "#f1f1ed",
    colorActive: "#ffffff",
    border: "1px solid transparent",
    borderHover: "1px solid #cfcfc8",
    borderActive: "1px solid #16171b",
    borderFocus: "1px solid #16171b",
    boxShadowActive: "none",
    boxShadowFocus: "none",
    heightMedium: "44px",
    borderRadius: "12px",
  },
  Tabs: { tabBorderRadius: "12px" },
};

const currentPage = ref("home");
const totals = ref({
  totalIncome: 0,
  totalExpense: 0,
  totalOpenings: 0,
  totalDebt: 0,
  totalLimits: 0,
});
const account = ref(null);
const accounts = ref([]);
const accountsModal = ref(false);
const limit = ref(null);
const limits = ref([]);
const limitsModal = ref(false);
const transaction = ref(null);
const defaultType = ref("expense");
const expenses = ref([]);
const incomes = ref([]);
const transfers = ref([]);
const debts = ref([]);
const transactionsModal = ref(false);
const authLoading = ref(true);
const isAuth = ref(false);
const showDateModal = ref(false);
const today = new Date();
const startDate = ref(
  new Date(today.getFullYear(), today.getMonth(), 1).valueOf(),
);
const endDate = ref(
  new Date(today.getFullYear(), today.getMonth() + 1, 0).valueOf(),
);
const endDateInput = ref(endDate.value);
const monthInput = ref(
  new Date(today.getFullYear(), today.getMonth(), 1).valueOf(),
);

const lastDayOf = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};
const untilDay = computed(() => new Date(endDateInput.value).getDate());
const dayOptions = computed(() =>
  Array.from({ length: lastDayOf(monthInput.value) }, (_, i) => ({ label: String(i + 1), value: i + 1 })),
);
function setUntil(day) {
  const d = new Date(monthInput.value);
  endDateInput.value = new Date(d.getFullYear(), d.getMonth(), day).valueOf();
}
function handleMonthChange(v) {
  monthInput.value = v;
  const d = new Date(v);
  endDateInput.value = new Date(d.getFullYear(), d.getMonth() + 1, 0).valueOf();
}
function shiftMonth(delta) {
  const d = new Date(startDate.value);
  startDate.value = new Date(d.getFullYear(), d.getMonth() + delta, 1).valueOf();
  endDate.value = new Date(d.getFullYear(), d.getMonth() + delta + 1, 0).valueOf();
}

onBeforeMount(async () => {
  authLoading.value = true;
  try {
    const token = localStorage.getItem("token");
    const username = localStorage.getItem("username");

    if (token && username) {
      await verifyToken(token);
    } else {
      throw new Error("Unauthozied");
    }
    isAuth.value = true;
  } catch (e) {
    localStorage.clear();
  } finally {
    authLoading.value = false;
  }
});

watch([showDateModal], () => {
  endDateInput.value = endDate.value;
  const d = new Date(endDate.value);
  monthInput.value = new Date(d.getFullYear(), d.getMonth(), 1).valueOf();
});

const { message } = createDiscreteApi(["message"]);
const refreshing = ref(false);
let refreshSeq = 0;

function errorText(e) {
  if (e?.response) {
    return e.response.data?.error || e.response.data?.message || `Ошибка сервера (${e.response.status})`;
  }
  if (e?.code === "ECONNABORTED") return "Сервер не ответил вовремя";
  if (e?.request) return "Нет связи с сервером";
  return e?.message || "Неизвестная ошибка";
}
const showError = (e, prefix = "") =>
  message.error(prefix + errorText(e), { closable: true, duration: 6000 });

const ymd = (ms) => new Date(ms + 5 * 60 * 60 * 1000).toISOString().split("T")[0];

const updateAll = async (start = startDate.value, end = endDate.value, manual = false) => {
  if (typeof start !== "number") start = startDate.value;
  if (typeof end !== "number") end = endDate.value;
  const seq = ++refreshSeq;
  const from = ymd(start);
  const to = ymd(end);
  refreshing.value = true;
  try {
    const [t, acc, lim, ops, tr, db] = await Promise.all([
      getTotals(from, to),
      getAccounts(from, to),
      getLimits(from, to),
      getOperations(from, to),
      getTransfers(from, to),
      getDebts(from, to),
    ]);
    if (seq !== refreshSeq) return; // пришёл более новый запрос
    totals.value = t;
    accounts.value = acc;
    limits.value = lim;
    expenses.value = ops.filter(({ type }) => type === "expense");
    incomes.value = ops.filter(({ type }) => type === "income");
    transfers.value = tr.map((v) => Object.assign({}, v, { type: "transfer" }));
    debts.value = db.map((v) => Object.assign({}, v, { type: "debt" }));
    if (manual) message.success("Данные обновлены", { duration: 1500 });
  } catch (e) {
    if (seq !== refreshSeq) return;
    if (e?.response?.status === 401) {
      localStorage.clear();
      isAuth.value = false;
      message.warning("Сессия истекла, войдите снова");
    } else {
      showError(e, "Не удалось загрузить данные: ");
    }
  } finally {
    if (seq === refreshSeq) refreshing.value = false;
  }
};

window.addEventListener("unhandledrejection", (ev) => {
  showError(ev.reason);
});

updateAll(startDate.value, endDate.value);

watch([isAuth], ([newIsAuth]) => {
  if (newIsAuth) updateAll();
});

watch([startDate, endDate], async ([startDateNew, endDateNew]) => {
  updateAll(startDateNew, endDateNew);
});

const setIsAuth = (bool) => (isAuth.value = bool);

const savePeriodAndUpdate = () => {
  const d = new Date(endDateInput.value);
  startDate.value = new Date(d.getFullYear(), d.getMonth(), 1).valueOf();
  endDate.value = endDateInput.value;
  showDateModal.value = false;
};
</script>

<style>
:root {
  --bg: #f6f6f3;
  --surface: #ffffff;
  --ink: #16171b;
  --muted: #8b8d94;
  --line: #ececE7;
  --field: #f1f1ed;
  --line-strong: #cfcfc8;
  --pos: #1f8a5b;
  --neg: #c8372d;
  --warn: #d98a00;
}
html {
  overflow-y: scroll; /* без прыжка вёрстки при блокировке скролла модалкой */
  scrollbar-gutter: stable;
}
html,
body {
  background: var(--bg);
  color: var(--ink);
  font-family: "Manrope", system-ui, -apple-system, "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
}
.num {
  font-variant-numeric: tabular-nums;
}
.app {
  max-width: 460px;
  margin: auto;
  padding: 0 20px 96px 20px;
}
.gap {
  height: 30px;
}
.center-spin {
  height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
}
.login-form {
  padding-top: 90px;
}
.modal {
  width: 420px;
  max-width: calc(100vw - 32px);
}
.center {
  display: flex;
  justify-content: center;
  align-items: center;
}

/* Заголовки секций */
.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.sec-head h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
.sec-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.ghost-btn {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}
.ghost-btn:hover {
  background: rgba(22, 23, 27, 0.06);
}

/* Нижняя навигация */
.bottom-nav {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  bottom: 0;
  width: 100%;
  max-width: 460px;
  display: flex;
  justify-content: space-evenly;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-top: 1px solid var(--line);
  padding: 8px 0 calc(8px + env(safe-area-inset-bottom, 0px)) 0;
  z-index: 10;
}
.bottom-nav-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 72px;
  font-size: 12px;
  cursor: pointer;
  opacity: 0.5;
  transition: opacity 0.15s;
}
.bottom-nav-item.active {
  opacity: 1;
}
</style>

<style>
/* Naive при блокировке скролла прячет скроллбар и добавляет html margin-right —
   из-за этого всё дёргалось. Место под скроллбар резервирует scrollbar-gutter. */
html {
  margin-right: 0 !important;
  scrollbar-gutter: stable;
}

/* Модалки: мягкий подъём вместо масштабирования */
.n-fade-in-scale-up-transition-enter-active {
  transition: opacity 0.22s ease, transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1) !important;
}
.n-fade-in-scale-up-transition-leave-active {
  transition: opacity 0.14s ease, transform 0.18s ease !important;
}
.n-fade-in-scale-up-transition-enter-from {
  opacity: 0 !important;
  transform: translateY(28px) !important;
}
.n-fade-in-scale-up-transition-leave-to {
  opacity: 0 !important;
  transform: translateY(12px) !important;
}
.n-modal-mask {
  background: rgba(22, 23, 27, 0.38) !important;
  backdrop-filter: blur(3px);
}
.until {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  font-size: 14px;
}
.until .muted {
  color: var(--muted);
}
</style>
