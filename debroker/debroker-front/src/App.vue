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

                <!-- Новый месяц без счетов: предложить перенос -->
                <div v-if="loaded && accounts.length === 0" class="start-month">
                  <div>
                    <b>Счетов в этом месяце нет</b>
                    <span>Перенесите остатки и постоянные категории из {{ prevMonthLabel }}</span>
                  </div>
                  <button class="btn-dark" @click="openRollover(prevMonth)">
                    Перенести
                  </button>
                </div>

                <div class="gap"></div>

                <AccountsScroll
                  :accounts="accounts"
                  @setModalOpen="
                    (v) => {
                      accountsModal = true;
                      account = v;
                    }
                  "
                  @rollover="openRollover(currentMonth)"
                />

                <div class="gap"></div>

                <LimitsScroll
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
                  :debtPayments="debtPayments"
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

              <nav class="bottom-nav">
                <button
                  class="bottom-nav-item"
                  :class="{ active: currentPage === 'home' }"
                  @click="currentPage = 'home'"
                >
                  <Ic name="home" :size="22" />
                  <span>Главная</span>
                </button>
                <button
                  class="bottom-nav-item"
                  :class="{ active: currentPage === 'analytics' }"
                  @click="currentPage = 'analytics'"
                >
                  <Ic name="chart" :size="22" />
                  <span>Аналитика</span>
                </button>
              </nav>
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
                <div class="modal-actions">
                  <n-button @click="showDateModal = false">Отмена</n-button>
                  <n-button @click="savePeriodAndUpdate" type="primary">Применить</n-button>
                </div>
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
            :debts="debts"
            @updateAll="updateAll"
          />
          <RolloverModal
            v-model:show="rolloverModal"
            :month="rolloverMonth"
            @done="onRolloverDone"
          />
          <ConfirmDialog />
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
  getDebtPayments,
} from "./api";
import { ruRU, dateRuRU, createDiscreteApi } from "naive-ui";
import { msToMMyyyy, formatMonthYear } from "./utils";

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
import RolloverModal from "./components/RolloverModal.vue";
import ConfirmDialog from "./components/ConfirmDialog.vue";

// Палитра — те же значения, что и CSS-переменные ниже
const C = {
  ink: "#111216",
  muted: "#5c5e66",
  placeholder: "#8a8c93",
  line: "#d9d7cf",
  lineStrong: "#b3b1a8",
  field: "#f1f0eb",
  pos: "#13703f",
  neg: "#c42b1c",
  warn: "#b06500",
};

const fieldTheme = {
  color: C.field,
  colorFocus: "#ffffff",
  border: `1px solid ${C.line}`,
  borderHover: `1px solid ${C.lineStrong}`,
  borderFocus: `1px solid ${C.ink}`,
  boxShadowFocus: `0 0 0 3px rgba(17, 18, 22, 0.08)`,
  placeholderColor: C.placeholder,
  heightMedium: "46px",
  borderRadius: "12px",
};

const themeOverrides = {
  common: {
    primaryColor: C.ink,
    primaryColorHover: "#2b2d35",
    primaryColorPressed: "#000000",
    primaryColorSuppl: C.ink,
    errorColor: C.neg,
    errorColorHover: "#d63a2a",
    errorColorPressed: "#a32416",
    successColor: C.pos,
    warningColor: C.warn,
    textColorBase: C.ink,
    textColor1: C.ink,
    textColor2: "#2c2e35",
    textColor3: C.muted,
    placeholderColor: C.placeholder,
    borderRadius: "12px",
    fontFamily: "'Manrope', system-ui, -apple-system, 'Segoe UI', sans-serif",
    inputColor: C.field,
    inputColorDisabled: "#e9e8e2",
    borderColor: C.line,
    dividerColor: C.line,
    fontWeightStrong: "700",
  },
  Button: {
    borderRadiusMedium: "12px",
    heightMedium: "44px",
    paddingMedium: "0 20px",
    fontWeight: "700",
    border: `1px solid ${C.line}`,
    color: C.field,
    colorHover: "#e8e7e1",
  },
  Card: {
    borderRadius: "24px",
    titleFontSizeMedium: "19px",
    titleFontWeight: "800",
    paddingMedium: "22px 22px 20px",
    borderColor: C.line,
  },
  Input: fieldTheme,
  InputNumber: { peers: { Input: fieldTheme } },
  InternalSelection: {
    ...fieldTheme,
    colorActive: "#ffffff",
    borderActive: `1px solid ${C.ink}`,
    boxShadowActive: `0 0 0 3px rgba(17, 18, 22, 0.08)`,
  },
  Tabs: {
    tabBorderRadius: "10px",
    colorSegment: "#e5e3dc",
    tabColorSegment: "#ffffff",
    tabTextColorSegment: C.muted,
    tabTextColorActiveSegment: C.ink,
    tabTextColorHoverSegment: C.ink,
    tabFontWeightActive: "700",
    tabFontWeight: "600",
  },
  Checkbox: { colorChecked: C.ink, borderChecked: `1px solid ${C.ink}`, border: `1px solid ${C.lineStrong}` },
  Switch: { railColorActive: C.ink },
};

const currentPage = ref("home");
const totals = ref({
  totalIncome: 0,
  totalInflow: 0,
  totalExpense: 0,
  totalOpenings: 0,
  totalDebt: 0,
  totalLimits: 0,
  debtOwe: 0,
  debtOwed: 0,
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
const debtPayments = ref([]);
const transactionsModal = ref(false);
const authLoading = ref(true);
const isAuth = ref(false);
const loaded = ref(false);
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

// ---------- Перенос месяца ----------
const rolloverModal = ref(false);
const rolloverMonth = ref(null);
const currentMonth = computed(() => msToMMyyyy(startDate.value));
const prevMonth = computed(() => {
  const d = new Date(startDate.value);
  return msToMMyyyy(new Date(d.getFullYear(), d.getMonth() - 1, 1).valueOf());
});
const prevMonthLabel = computed(() => {
  const [name, year] = formatMonthYear(prevMonth.value).split(" ");
  const genitive = {
    Январь: "января", Февраль: "февраля", Март: "марта", Апрель: "апреля",
    Май: "мая", Июнь: "июня", Июль: "июля", Август: "августа",
    Сентябрь: "сентября", Октябрь: "октября", Ноябрь: "ноября", Декабрь: "декабря",
  };
  return `${genitive[name] || name} ${year}`;
});
function openRollover(month) {
  rolloverMonth.value = month;
  rolloverModal.value = true;
}
function onRolloverDone(sourceMonth) {
  // перенесли текущий месяц → переходим в следующий, иначе просто обновляем
  if (sourceMonth === currentMonth.value) shiftMonth(1);
  else updateAll();
}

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
    const [t, acc, lim, ops, tr, db, pays] = await Promise.all([
      getTotals(from, to),
      getAccounts(from, to),
      getLimits(from, to),
      getOperations(from, to),
      getTransfers(from, to),
      getDebts(from, to),
      getDebtPayments(from, to),
    ]);
    if (seq !== refreshSeq) return; // пришёл более новый запрос
    totals.value = t;
    accounts.value = acc;
    limits.value = lim;
    expenses.value = ops.filter(({ type }) => type === "expense");
    incomes.value = ops.filter(({ type }) => type === "income" || type === "inflow");
    transfers.value = tr.map((v) => Object.assign({}, v, { type: "transfer" }));
    debts.value = db.map((v) => Object.assign({}, v, { type: "debt" }));
    debtPayments.value = pays.map((v) => Object.assign({}, v, { type: "debtPayment" }));
    loaded.value = true;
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

// первая загрузка — после проверки токена (watch ниже), иначе ложное «сессия истекла»
watch([isAuth], ([newIsAuth]) => {
  if (newIsAuth) updateAll();
});

watch([startDate, endDate], async ([startDateNew, endDateNew]) => {
  loaded.value = false;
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
  --bg: #e9e7e1;
  --surface: #ffffff;
  --ink: #111216;
  --ink-2: #2c2e35;
  --muted: #5c5e66;
  --faint: #8a8c93;
  --line: #d9d7cf;
  --line-soft: #e8e6e0;
  --line-strong: #b3b1a8;
  --field: #f1f0eb;
  --pos: #13703f;
  --pos-soft: #dcefe3;
  --neg: #c42b1c;
  --neg-soft: #fbe3df;
  --warn: #b06500;
  --warn-soft: #fbecd6;
  --info: #2457c5;
  --info-soft: #e0e8fa;
  --shadow: 0 1px 2px rgba(17, 18, 22, 0.06), 0 8px 24px -14px rgba(17, 18, 22, 0.28);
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
  padding: 0 16px 100px 16px;
}
.gap {
  height: 22px;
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
  width: 440px;
  max-width: calc(100vw - 24px);
  box-sizing: border-box;
  overflow: hidden;
  box-shadow: 0 24px 60px -12px rgba(0, 0, 0, 0.45) !important;
}
.modal .n-card__content {
  min-width: 0;
}
.modal-actions {
  display: flex;
  gap: 10px;
  justify-content: flex-end;
}
.modal-actions .grow {
  flex: 1;
}
.center {
  display: flex;
  justify-content: center;
  align-items: center;
}
.muted {
  color: var(--muted);
}

/* Формы в модалках */
.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.fld {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.fld > span {
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-2);
  letter-spacing: 0.01em;
}
.fld > span .opt {
  font-style: normal;
  font-weight: 500;
  color: var(--faint);
  margin-left: 4px;
}
.fld-row {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.fld-row.two {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--field);
  border: 1px solid var(--line);
  cursor: pointer;
}
.switch-row b {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}
.switch-row small {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted);
}

/* Белая панель-секция */
.panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 22px;
  padding: 16px;
  box-shadow: var(--shadow);
}

/* Заголовки секций */
.sec-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
  min-height: 36px;
}
.sec-head h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.sec-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.ghost-btn {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--line);
  border-radius: 11px;
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.ghost-btn:hover {
  border-color: var(--ink);
}
.ghost-btn.dark {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
}
.ghost-btn.dark:hover {
  background: #2b2d35;
}
.btn-dark {
  height: 40px;
  padding: 0 16px;
  border: 0;
  border-radius: 12px;
  background: var(--ink);
  color: #fff;
  font: inherit;
  font-weight: 700;
  font-size: 14px;
  cursor: pointer;
  white-space: nowrap;
}
.btn-dark:hover {
  background: #2b2d35;
}

/* Метки */
.tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  background: var(--field);
  color: var(--ink-2);
  box-shadow: inset 0 0 0 1px var(--line);
}
.tag.info {
  background: var(--info-soft);
  color: var(--info);
  box-shadow: none;
}
.tag.pos {
  background: var(--pos-soft);
  color: var(--pos);
  box-shadow: none;
}
.tag.neg {
  background: var(--neg-soft);
  color: var(--neg);
  box-shadow: none;
}
.tag.warn {
  background: var(--warn-soft);
  color: var(--warn);
  box-shadow: none;
}

/* Баннер нового месяца */
.start-month {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  padding: 14px 14px 14px 16px;
  border-radius: 18px;
  background: var(--warn-soft);
  border: 1px solid #efcf9f;
}
.start-month > div {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: #6b4300;
}
.start-month b {
  display: block;
  font-size: 14px;
  color: var(--ink);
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
  justify-content: center;
  gap: 8px;
  background: rgba(255, 255, 255, 0.94);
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
  min-width: 96px;
  padding: 6px 0;
  border: 0;
  border-radius: 14px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.bottom-nav-item.active {
  color: var(--ink);
  background: var(--field);
  font-weight: 800;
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
  background: rgba(17, 18, 22, 0.55) !important;
  backdrop-filter: blur(4px);
}
.n-modal-body-wrapper .n-modal-scroll-content {
  padding: 16px 0;
}
.until {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  font-size: 14px;
}
</style>
