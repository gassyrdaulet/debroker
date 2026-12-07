<template>
  <section>
    <div class="sec-head">
      <h3>Операции</h3>
      <div class="sec-actions">
        <button class="ghost-btn" title="Добавить" @click="setModalOpen(null)">
          <Ic name="plus" :size="20" />
        </button>
      </div>
    </div>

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
          placeholder="План"
          :options="limits.map(({ id, name }) => ({ label: name, value: id }))"
          v-model:value="selectedLimit"
          clearable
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

    <div v-if="!filteredOperations || filteredOperations.length === 0" class="empty">
      Нет операций
    </div>

    <n-virtual-list
      v-else
      class="list"
      style="max-height: 560px"
      :items="filteredOperations"
      :item-size="64"
      item-resizable
      key-field="id"
    >
      <template #default="{ item: op }">
        <div class="tx" @click="setModalOpen(op)">
          <div class="tx-main">
            <div class="tx-title">{{ title(op) }}</div>
            <div class="tx-sub">{{ subtitle(op) }}</div>
          </div>
          <div class="tx-right">
            <div class="tx-amt num" :class="amountClass(op)">
              {{ sign(op) }}{{ fmtMoney(op.amount) }}
            </div>
            <div v-if="op.paid" class="tx-paid">оплачено</div>
          </div>
        </div>
      </template>
    </n-virtual-list>
  </section>
</template>

<script setup>
import { ref, computed } from "vue";
import { fmtMoney } from "../utils";

const currentTab = ref("expenses");

const tabTypeMap = {
  expenses: "expense",
  income: "income",
  transfers: "transfer",
  debts: "debt",
};

const filter = ref("");
const selectedAccount = ref(null);
const selectedLimit = ref(null);

const sortField = ref("date");
const sortOrder = ref("desc");

const emit = defineEmits(["setModalOpen"]);

function setModalOpen(transaction) {
  emit("setModalOpen", transaction, tabTypeMap[currentTab.value]);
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
});

const sortFields = [
  { label: "Дата", value: "date" },
  { label: "Сумма", value: "amount" },
];

const sortOrderOptions = [
  { label: "По убыванию", value: "desc" },
  { label: "По возрастанию", value: "asc" },
];

// ---- отображение строки ----
const parseDate = (s) => new Date(String(s).replace(" ", "T"));

function title(op) {
  if (op.type === "expense") return op.limitName || "Без плана";
  if (op.type === "income") return op.category;
  if (op.type === "transfer") return `${op.accountName} → ${op.accountToName}`;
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

const sign = (op) =>
  op.type === "income" ? "+" : op.type === "expense" ? "−" : "";
const amountClass = (op) => ({
  pos: op.type === "income",
  neutral: op.type === "transfer" || op.type === "debt",
});

const operations = computed(() => {
  if (currentTab.value === "expenses") return props.expenses;
  if (currentTab.value === "income") return props.incomes;
  if (currentTab.value === "transfers") return props.transfers;
  if (currentTab.value === "debts") return props.debts;
  return [];
});

const filteredOperations = computed(() => {
  let data = [...operations.value];

  if (filter.value) {
    data = data.filter((o) =>
      JSON.stringify(o).toLowerCase().includes(filter.value.toLowerCase()),
    );
  }

  if (selectedAccount.value) {
    data = data.filter((o) => o.accountId === selectedAccount.value);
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
.tx {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 64px;
  padding: 0 2px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
.tx:hover .tx-title {
  text-decoration: underline;
  text-decoration-color: var(--line-strong);
  text-underline-offset: 3px;
}
.tx-main {
  flex: 1;
  min-width: 0;
}
.tx-title {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tx-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tx-right {
  text-align: right;
}
.tx-amt {
  font-weight: 600;
  white-space: nowrap;
}
.tx-amt.pos {
  color: var(--pos);
}
.tx-amt.neutral {
  color: var(--muted);
}
.tx-paid {
  font-size: 11px;
  color: var(--muted);
}
.empty {
  padding: 28px 0;
  text-align: center;
  color: var(--muted);
}
</style>
