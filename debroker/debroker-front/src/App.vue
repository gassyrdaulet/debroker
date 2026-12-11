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
                :title="PAGES[currentPage].title"
                :show-period="currentPage !== 'refs'"
                @changeDates="showDateModal = true"
                @shift="shiftMonth"
                @setIsAuth="setIsAuth"
                @updateAll="updateAll(undefined, undefined, true)"
                :loading="refreshing"
              />

              <template v-if="currentPage === 'home'">
                <StatsPanel :totals="totals" />

                <!-- Новый месяц без плана: предложить перенос категорий -->
                <div v-if="loaded && limits.length === 0" class="start-month">
                  <div>
                    <b>Плана на этот месяц ещё нет</b>
                    <span>Перенесите категории и источники дохода из {{ prevMonthLabel }}</span>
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
                />

                <div class="gap"></div>

                <LimitsScroll
                  :limits="limits"
                  :incomes="incomes"
                  :fees="totals.totalFees || 0"
                  :accounts="accounts"
                  @edit="
                    (v) => {
                      limitsModal = true;
                      limit = v;
                    }
                  "
                  @add="openAddToMonth"
                  @rollover="openRollover(currentMonth)"
                />
              </template>

              <TransactionsTabs
                v-else-if="currentPage === 'ops'"
                :accounts="accounts"
                :limits="limits"
                :expenses="expenses"
                :incomes="incomes"
                :transfers="transfers"
                :debts="debts"
                :debtPayments="debtPayments"
                :preset="opsPreset"
                @tab="(t) => (opsType = t)"
                @setModalOpen="openTransaction"
              />

              <AnalyticsScreen
                v-else-if="currentPage === 'analytics'"
                :startDate="startDate"
                :endDate="endDate"
              />

              <RegistryScreen
                v-else
                :categories="categories"
                :people="people"
                :initial="registryTarget"
                :data-version="dataVersion"
                @initialUsed="registryTarget = null"
                @changed="onRegistryChanged"
                @openDebt="(d) => openTransaction(d)"
                @openOp="(op) => openTransaction(op)"
                @openMonth="openMonthFromRegistry"
              />

              <!-- Новая операция -->
              <button
                v-if="currentPage === 'home' || currentPage === 'ops'"
                class="fab"
                title="Новая операция"
                @click="openTransaction(null, currentPage === 'ops' ? opsType : 'expense')"
              >
                <Ic name="plus" :size="26" />
              </button>

              <nav class="bottom-nav">
                <button
                  v-for="(p, key) in PAGES"
                  :key="key"
                  class="bottom-nav-item"
                  :class="{ active: currentPage === key }"
                  @click="currentPage = key"
                >
                  <Ic :name="p.icon" :size="22" />
                  <span>{{ p.label }}</span>
                </button>
              </nav>
            </template>
          </div>
          <PeriodModal
            v-model:show="showDateModal"
            :startDate="startDate"
            :endDate="endDate"
            @apply="applyPeriod"
          />
          <AccountsModal
            v-model:show="accountsModal"
            :account="account"
            :period-end="endDate"
            @updateAll="updateAll"
          />
          <LimitsModal
            v-model:show="limitsModal"
            :limit="limit"
            @updateAll="updateAll"
            @openRegistry="openRegistryFor"
          />
          <AddToMonthModal
            v-model:show="addModal"
            :kind="addKind"
            :month="currentMonth"
            :limits="limits"
            :categories="categories"
            @updateAll="onRegistryChanged"
            @registryChanged="loadRegistries"
          />
          <TransactionsModal
            v-model:show="transactionsModal"
            :transaction="transaction"
            :default-type="defaultType"
            :accounts="accounts"
            :limits="limits"
            :debts="debts"
            :categories="categories"
            :people="people"
            :month="currentMonth"
            @updateAll="updateAll"
            @registryChanged="loadRegistries"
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
  getCategories,
  getPeople,
} from "./api";
import { ruRU, dateRuRU, createDiscreteApi } from "naive-ui";
import { msToMMyyyy, formatMonthYear } from "./utils";

import PeriodModal from "./components/PeriodModal.vue";
import RegistryScreen from "./components/RegistryScreen.vue";
import AddToMonthModal from "./components/AddToMonthModal.vue";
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

const PAGES = {
  home: { label: "Главная", title: "Финансы", icon: "home" },
  ops: { label: "Операции", title: "Операции", icon: "receipt" },
  analytics: { label: "Аналитика", title: "Аналитика", icon: "chart" },
  refs: { label: "Справочники", title: "Справочники", icon: "book" },
};
const currentPage = ref(localStorage.getItem("page") || "home");
if (!PAGES[currentPage.value]) currentPage.value = "home";
watch(currentPage, (v) => {
  localStorage.setItem("page", v);
  window.scrollTo({ top: 0 });
});
const opsType = ref("expense");
// фильтр, с которым открыть вкладку «Операции» (из справочника)
const opsPreset = ref(null);
// растёт после каждой загрузки данных — чтобы открытые экраны обновились
const dataVersion = ref(0);
function openMonthFromRegistry({ month, kind, categoryId, name }) {
  const m = Number(month.slice(0, 2)) - 1;
  const y = Number(month.slice(2));
  applyPeriod(new Date(y, m, 1).valueOf(), new Date(y, m + 1, 0).valueOf());
  opsPreset.value = { tab: kind === "income" ? "income" : "expenses", categoryId, name, at: Date.now() };
  currentPage.value = "ops";
}

// ---------- Справочники ----------
const categories = ref([]);
const people = ref([]);
async function loadRegistries() {
  try {
    [categories.value, people.value] = await Promise.all([getCategories(), getPeople()]);
  } catch (e) {
    if (e?.response?.status !== 404) throw e; // старый сервер без справочников
  }
}
function onRegistryChanged() {
  loadRegistries();
  updateAll();
}
const registryTarget = ref(null);
function openRegistryFor(l) {
  registryTarget.value = { tab: l.kind === "income" ? "income" : "expense", id: l.categoryId };
  currentPage.value = "refs";
}

// ---------- Добавление категорий в месяц ----------
const addModal = ref(false);
const addKind = ref("expense");
function openAddToMonth(kind) {
  addKind.value = kind;
  loadRegistries();
  addModal.value = true;
}

function openTransaction(t, type) {
  transaction.value = t;
  defaultType.value = type || "expense";
  transactionsModal.value = true;
}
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
    dataVersion.value++;
    if (manual || people.value.length) loadRegistries(); // балансы людей меняются с долгами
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
  if (newIsAuth) {
    updateAll();
    loadRegistries();
  }
});

watch([startDate, endDate], async ([startDateNew, endDateNew]) => {
  loaded.value = false;
  updateAll(startDateNew, endDateNew);
});

const setIsAuth = (bool) => (isAuth.value = bool);

function applyPeriod(start, end) {
  startDate.value = start;
  endDate.value = end;
}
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
  padding: 0 16px calc(170px + env(safe-area-inset-bottom, 0px)) 16px;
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
  justify-content: space-around;
  gap: 4px;
  padding-left: 8px !important;
  padding-right: 8px !important;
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
  flex: 1;
  min-width: 0;
  max-width: 100px;
  padding: 6px 0;
  border: 0;
  border-radius: 14px;
  background: transparent;
  font: inherit;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  white-space: nowrap;
}
/* Кнопка новой операции */
.fab {
  position: fixed;
  right: max(16px, calc(50% - 230px + 16px));
  bottom: calc(84px + env(safe-area-inset-bottom, 0px));
  z-index: 11;
  width: 58px;
  height: 58px;
  border: 0;
  border-radius: 20px;
  background: var(--ink);
  color: #fff;
  display: grid;
  place-items: center;
  box-shadow: 0 12px 28px -10px rgba(17, 18, 22, 0.7);
  cursor: pointer;
  transition: transform 0.15s;
}
.fab:active {
  transform: scale(0.94);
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
</style>
