<template>
  <section>
    <div class="panel">
      <n-tabs type="segment" animated v-model:value="currentTab">
        <n-tab name="expenses" tab="Расходы" />
        <n-tab name="income" tab="Доходы" />
        <n-tab name="transfers" tab="Переводы" />
        <n-tab name="debts" tab="Долги" />
      </n-tabs>

      <div class="filters">
        <n-input v-model:value="filter" placeholder="Поиск" clearable />

        <div class="filters-row">
          <n-select
            placeholder="Счёт"
            :options="accounts.map(({ id, name }) => ({ label: name, value: id }))"
            v-model:value="selectedAccount"
            clearable
          />
          <n-select
            v-if="currentTab === 'expenses'"
            placeholder="Категория"
            :options="limits.filter((l) => (l.kind || 'expense') === 'expense').map(({ id, name }) => ({ label: name, value: id }))"
            v-model:value="selectedLimit"
            clearable
          />
          <n-select
            v-if="currentTab === 'debts'"
            :options="debtFilterOptions"
            v-model:value="debtFilter"
          />
        </div>

        <div class="filters-row">
          <n-select
            placeholder="Сортировать"
            :options="sortFields"
            v-model:value="sortField"
          />
          <n-select
            placeholder="Порядок"
            :options="sortOrderOptions"
            v-model:value="sortOrder"
          />
        </div>
      </div>

      <div v-if="presetCategory && (currentTab === 'expenses' || currentTab === 'income')" class="preset">
        <span>{{ currentTab === "income" ? "Источник" : "Категория" }}: <b>{{ presetCategory.name }}</b></span>
        <button type="button" aria-label="Сбросить" @click="presetCategory = null"><Ic name="close" :size="14" /></button>
      </div>

      <div v-if="tabSum !== null" class="tab-sum">
        <span>{{ filteredOperations.length }} {{ plural(filteredOperations.length) }}</span>
        <b class="num">{{ fmtMoney(tabSum) }}</b>
      </div>

      <div v-if="!filteredOperations || filteredOperations.length === 0" class="empty">
        Нет операций
      </div>

      <div v-else class="list">
      <n-virtual-list
        style="max-height: 560px"
        :items="filteredOperations"
        :item-size="68"
        item-resizable
        key-field="_key"
      >
        <template #default="{ item: op }">
          <div class="tx" @click="open(op)">
            <div class="tx-ic" :class="kind(op)">
              <Ic :name="icon(op)" :size="18" />
            </div>
            <div class="tx-main">
              <div class="tx-title">
                <span class="tx-title-text">{{ title(op) }}</span>
                <span v-if="op.type === 'inflow'" class="tag info">не доход</span>
              </div>
              <div class="tx-sub">
                <span v-if="op.type === 'debt' && op.carried" class="carried">перенесён ·</span>
                {{ subtitle(op) }}
              </div>
            </div>
            <div class="tx-right">
              <div class="tx-amt num" :class="kind(op)">
                {{ sign(op) }}{{ fmtMoney(op.amount) }}
              </div>
              <div v-if="op.type === 'debt'" class="tx-note" :class="{ done: op.remaining <= 0 }">
                {{
                  op.remaining > 0
                    ? "осталось " + fmtMoney(op.remaining)
                    : op.payments?.some((p) => p.forgiven)
                      ? "прощён"
                      : "закрыт"
                }}
              </div>
              <div v-else-if="op.type === 'debtPayment' && op.forgiven" class="tx-note">без денег</div>
              <div v-else-if="op.type === 'transfer' && op.fee > 0" class="tx-note fee">+ комиссия {{ fmtMoney(op.fee) }}</div>
            </div>
          </div>
        </template>
      </n-virtual-list>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { fmtMoney } from "../utils";

const currentTab = ref("expenses");

const tabTypeMap = {
  expenses: "expense",
  income: "income",
  transfers: "transfer",
  debts: "debt",
};

const filter = ref("");
// категория из справочника — фильтр по её id, а не по названию
const presetCategory = ref(null);
const selectedAccount = ref(null);
const selectedLimit = ref(null);
const debtFilter = ref("all");

const sortField = ref("date");
const sortOrder = ref("desc");

const emit = defineEmits(["setModalOpen", "tab"]);
// текущая вкладка → тип новой операции для кнопки «+»
watch(currentTab, (v) => emit("tab", tabTypeMap[v]), { immediate: true });

function setModalOpen(transaction) {
  emit("setModalOpen", transaction, tabTypeMap[currentTab.value]);
}

// Клик по погашению открывает сам долг
function open(op) {
  if (op.type === "debtPayment") {
    const debt = props.debts.find((d) => d.id === op.debtId);
    if (debt) setModalOpen(debt);
    return;
  }
  setModalOpen(op);
}

const props = defineProps({
  limits: {
    type: Array,
    default: () => [],
  },
  accounts: {
    type: Array,
    default: () => [],
  },
  expenses: {
    type: Array,
    default: () => [],
  },
  incomes: {
    type: Array,
    default: () => [],
  },
  transfers: {
    type: Array,
    default: () => [],
  },
  debts: {
    type: Array,
    default: () => [],
  },
  debtPayments: {
    type: Array,
    default: () => [],
  },
  preset: { type: Object, default: null }, // { tab, categoryId, name }
});

watch(
  () => props.preset,
  (p) => {
    if (!p) return;
    currentTab.value = p.tab;
    filter.value = "";
    selectedLimit.value = null;
    presetCategory.value = p.categoryId ? { id: p.categoryId, name: p.name } : null;
  },
  { immediate: true },
);

const sortFields = [
  { label: "Дата", value: "date" },
  { label: "Сумма", value: "amount" },
];

const sortOrderOptions = [
  { label: "По убыванию", value: "desc" },
  { label: "По возрастанию", value: "asc" },
];

const debtFilterOptions = [
  { label: "Все долги", value: "all" },
  { label: "Открытые", value: "open" },
  { label: "Я должен", value: "borrowed" },
  { label: "Мне должны", value: "lent" },
  { label: "Погашения", value: "payments" },
];

function plural(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "операция";
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return "операции";
  return "операций";
}

// ---- отображение строки ----
const parseDate = (s) => new Date(String(s).replace(" ", "T"));

function title(op) {
  if (op.type === "expense") return op.limitName || "Без категории";
  if (op.type === "income") return op.category || "Без источника";
  if (op.type === "income") return op.category;
  if (op.type === "inflow") return op.category || "Поступление";
  if (op.type === "transfer") return `${op.accountName} → ${op.accountToName}`;
  if (op.type === "debtPayment" && op.forgiven) {
    return `${op.direction === "lent" ? "Простил" : "Мне простили"}: ${op.debtFrom}`;
  }
  if (op.type === "debtPayment") {
    return `${op.direction === "lent" ? "Возврат от" : "Вернул"}: ${op.debtFrom}`;
  }
  return `${op.direction === "lent" ? "Одолжил" : "Занял"}: ${op.debtFrom}`;
}

function subtitle(op) {
  const date = parseDate(op.date).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = [date];
  if (op.type !== "transfer" && op.accountName) parts.push(op.accountName);
  if (op.comment) parts.push(op.comment);
  return parts.join(" · ");
}

// направление денег для счёта: in / out / neutral
function kind(op) {
  switch (op.type) {
    case "income":
      return "pos";
    case "inflow":
      return "info";
    case "expense":
      return "neg";
    case "transfer":
      return "neutral";
    case "debt":
      return op.direction === "lent" ? "debt-out" : "debt-in";
    case "debtPayment":
      return op.forgiven ? "neutral" : "pay";
  }
  return "neutral";
}
function icon(op) {
  switch (op.type) {
    case "income":
      return "arrowDown";
    case "inflow":
      return "gift";
    case "expense":
      return "arrowUp";
    case "transfer":
      return "swap";
    case "debtPayment":
      return op.forgiven ? "handshake" : "check";
  }
  return "handshake";
}
function sign(op) {
  if (op.type === "income" || op.type === "inflow") return "+";
  if (op.type === "expense") return "−";
  if (op.type === "debt") return op.direction === "lent" ? "−" : "+";
  if (op.type === "debtPayment") return op.forgiven ? "" : op.direction === "lent" ? "+" : "−";
  return "";
}

const withKey = (arr) => arr.map((o) => ({ ...o, _key: `${o.type}-${o.id}` }));

const operations = computed(() => {
  if (currentTab.value === "expenses") return withKey(props.expenses);
  if (currentTab.value === "income") return withKey(props.incomes);
  if (currentTab.value === "transfers") return withKey(props.transfers);
  if (currentTab.value === "debts") {
    const f = debtFilter.value;
    if (f === "payments") return withKey(props.debtPayments);
    let debts = props.debts;
    if (f === "open") debts = debts.filter((d) => d.remaining > 0);
    if (f === "borrowed" || f === "lent") debts = debts.filter((d) => d.direction === f);
    const pays =
      f === "all"
        ? props.debtPayments
        : f === "borrowed" || f === "lent"
          ? props.debtPayments.filter((p) => p.direction === f)
          : [];
    return withKey([...debts, ...pays]);
  }
  return [];
});

const filteredOperations = computed(() => {
  let data = [...operations.value];

  if (filter.value) {
    const needle = filter.value.toLowerCase();
    data = data.filter((o) => JSON.stringify(o).toLowerCase().includes(needle));
  }

  if (selectedAccount.value) {
    data = data.filter((o) => o.accountId === selectedAccount.value);
  }

  if (presetCategory.value && (currentTab.value === "expenses" || currentTab.value === "income")) {
    data = data.filter((o) => o.categoryId === presetCategory.value.id);
  }

  if (selectedLimit.value && currentTab.value === "expenses") {
    data = data.filter((o) => o.limitId === selectedLimit.value);
  }

  data.sort((a, b) => {
    let res = 0;

    if (sortField.value === "amount") {
      res = a.amount - b.amount;
    } else {
      res = parseDate(a.date) - parseDate(b.date);
    }

    // При равенстве по выбранному полю (частый случай для date — пакетный импорт
    // пишет одинаковый таймстамп сразу нескольким операциям) — упорядочиваем по id
    if (res === 0) res = a.id - b.id;

    return sortOrder.value === "asc" ? res : -res;
  });

  return data;
});

// Сумма по вкладке (для расходов и доходов)
const tabSum = computed(() => {
  if (currentTab.value !== "expenses" && currentTab.value !== "income") return null;
  return filteredOperations.value.reduce((s, o) => s + o.amount, 0);
});
</script>

<style scoped>
.filters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 12px 0 8px;
}
.filters-row {
  display: flex;
  gap: 8px;
}
.filters-row > * {
  flex: 1;
  min-width: 0;
}
.tab-sum {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  padding: 6px 2px 8px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.tab-sum b {
  font-size: 14px;
  color: var(--ink);
}
.list {
  margin: 0 -16px -16px;
}
.tx {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 68px;
  padding: 0 16px;
  border-top: 1px solid var(--line-soft);
  cursor: pointer;
  transition: background 0.12s;
}
.tx:hover {
  background: #f7f6f2;
}
.tx-ic {
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--field);
  color: var(--ink-2);
}
.tx-ic.pos {
  background: var(--pos-soft);
  color: var(--pos);
}
.tx-ic.neg {
  background: #ecebe6;
  color: var(--ink);
}
.tx-ic.info {
  background: var(--info-soft);
  color: var(--info);
}
.tx-ic.debt-in,
.tx-ic.debt-out {
  background: var(--warn-soft);
  color: var(--warn);
}
.tx-ic.pay {
  background: var(--pos-soft);
  color: var(--pos);
}
.tx-main {
  flex: 1;
  min-width: 0;
}
.tx-title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.tx-title-text {
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.tx-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.carried {
  color: var(--warn);
  font-weight: 700;
}
.tx-right {
  text-align: right;
  flex-shrink: 0;
}
.tx-amt {
  font-weight: 800;
  white-space: nowrap;
  color: var(--ink);
}
.tx-amt.pos,
.tx-amt.pay {
  color: var(--pos);
}
.tx-amt.info {
  color: var(--info);
}
.tx-amt.neutral {
  color: var(--muted);
}
.tx-amt.debt-in,
.tx-amt.debt-out {
  color: var(--warn);
}
.tx-note {
  margin-top: 2px;
  font-size: 11px;
  font-weight: 700;
  color: var(--warn);
  white-space: nowrap;
}
.tx-note.fee {
  color: var(--neg);
}
.tx-note.done {
  color: var(--pos);
}
.empty {
  padding: 28px 0 12px;
  text-align: center;
  color: var(--muted);
}
.preset {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin: 0 0 10px;
  padding: 8px 8px 8px 14px;
  border-radius: 12px;
  background: var(--info-soft);
  color: var(--info);
  font-size: 13px;
  font-weight: 600;
}
.preset b {
  font-weight: 800;
}
.preset button {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.7);
  color: var(--info);
  cursor: pointer;
}
</style>
