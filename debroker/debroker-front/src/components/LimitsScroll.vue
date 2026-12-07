<template>
  <section>
    <div class="sec-head">
      <h3>Планы</h3>
      <div class="sec-actions">
        <button
          class="ghost-btn"
          title="Вид"
          @click="viewMode = viewMode === 'list' ? 'scroll' : 'list'"
        >
          <Ic :name="viewMode === 'scroll' ? 'list' : 'grid'" :size="18" />
        </button>
        <button class="ghost-btn" title="Добавить план" @click="setModalOpen(null)">
          <Ic name="plus" :size="20" />
        </button>
      </div>
    </div>

    <!-- Общий план -->
    <div v-if="totals.totalLimits > 0" class="total">
      <div class="total-top">
        <span>Общий план</span>
        <span class="num">
          <b>{{ fmtMoney(planSpent) }}</b>
          <span class="muted"> из {{ fmtMoney(totals.totalLimits) }}</span>
        </span>
      </div>
      <div class="bar">
        <span
          :style="{
            width: barWidth(planSpent, totals.totalLimits),
            background: barColor(planSpent, totals.totalLimits),
          }"
        ></span>
      </div>
      <div class="total-bottom" :class="{ over: totals.totalLimits < planSpent }">
        {{ totals.totalLimits < planSpent ? "Перерасход" : "Осталось" }}
        <b class="num">{{ fmtMoney(Math.abs(totals.totalLimits - planSpent)) }}</b>
      </div>
    </div>

    <div v-if="!limits || limits.length === 0" class="empty">Нет планов</div>

    <template v-else-if="viewMode === 'list'">
      <div class="sort-row">
        <n-select :options="sortFields" v-model:value="sortField" size="small" />
        <button
          class="ghost-btn"
          @click="sortOrder = sortOrder === 'asc' ? 'desc' : 'asc'"
        >
          <Ic :name="sortOrder === 'asc' ? 'up' : 'down'" :size="18" />
        </button>
      </div>

      <div class="rows">
        <div
          v-for="p in sortedLimits"
          :key="p.id"
          class="plan-row"
          @click="setModalOpen(p)"
        >
          <div class="plan-row-top">
            <div class="plan-row-name">
              {{ p.name }}
              <small>{{ formatMonthYear(p.month) }}</small>
            </div>
            <div class="num plan-row-amt">
              {{ fmtMoney(p.totalSpent) }}
              <span v-if="tracked(p)" class="muted">/ {{ fmtMoney(p.amount) }}</span>
            </div>
          </div>
          <template v-if="tracked(p)">
            <div class="bar thin">
              <span
                :style="{
                  width: barWidth(p.totalSpent, p.amount),
                  background: barColor(p.totalSpent, p.amount),
                }"
              ></span>
            </div>
            <div class="plan-row-left" :class="{ over: p.totalSpent > p.amount }">
              {{ p.totalSpent > p.amount ? "Перерасход" : "Осталось" }}
              {{ fmtMoney(Math.abs(p.amount - p.totalSpent)) }}
            </div>
          </template>
        </div>
      </div>
    </template>

    <div v-else class="plans">
      <div class="plan" v-for="p in limits" :key="p.id" @click="setModalOpen(p)">
        <div class="plan-head">
          <span class="plan-month">{{ formatMonthYear(p.month) }}</span>
          <Ic name="edit" :size="15" class="plan-edit" />
        </div>
        <div class="plan-name">{{ p.name }}</div>

        <div class="plan-label">Потрачено</div>
        <div class="plan-spent num">{{ fmtMoney(p.totalSpent) }}</div>

        <template v-if="tracked(p)">
          <div class="bar">
            <span
              :style="{
                width: barWidth(p.totalSpent, p.amount),
                background: barColor(p.totalSpent, p.amount),
              }"
            ></span>
          </div>
          <div class="plan-foot">
            <span class="num" :class="{ over: p.totalSpent > p.amount }">
              {{ p.totalSpent > p.amount ? "Перерасход " : "Осталось " }}
              <b>{{ fmtMoney(Math.abs(p.amount - p.totalSpent)) }}</b>
            </span>
          </div>
          <div class="plan-of num">из {{ fmtMoney(p.amount) }}</div>
        </template>
        <div v-else class="plan-of">без лимита суммы</div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { formatMonthYear, monthYearToMs, fmtMoney } from "../utils";

const emit = defineEmits(["setModalOpen"]);

const props = defineProps({
  totals: {
    type: Object,
    default: () => ({
      totalExpense: 0,
      totalLimits: 0,
    }),
  },
  limits: {
    type: Array,
    default: () => [],
  },
});

function setModalOpen(limit) {
  emit("setModalOpen", limit);
}

// amount <= 1 — «план без реальной суммы», просто учёт трат: процент не показываем
// Трата только по существующим планам (расходы без плана сюда не входят)
const planSpent = computed(() => props.limits.reduce((a, l) => a + l.totalSpent, 0));

const tracked = (p) => p.amount > 1;

const barWidth = (spent, amount) =>
  amount > 0 ? Math.min(100, (spent / amount) * 100) + "%" : "0%";

function barColor(spent, amount) {
  const r = amount > 0 ? spent / amount : 0;
  if (r > 1) return "var(--neg)";
  if (r >= 0.75) return "var(--warn)";
  return "var(--ink)";
}

const VIEW_MODE_KEY = "limitsViewMode";
const viewMode = ref(localStorage.getItem(VIEW_MODE_KEY) || "scroll");
watch(viewMode, (v) => localStorage.setItem(VIEW_MODE_KEY, v));

const sortField = ref("month");
const sortOrder = ref("desc");

const sortFields = [
  { label: "Название", value: "name" },
  { label: "Сумма плана", value: "amount" },
  { label: "Потрачено", value: "totalSpent" },
  { label: "Остаток", value: "remaining" },
  { label: "Месяц", value: "month" },
];

const sortedLimits = computed(() => {
  const data = [...props.limits];

  data.sort((a, b) => {
    let res = 0;

    if (sortField.value === "name") {
      res = a.name.localeCompare(b.name);
    } else if (sortField.value === "amount") {
      res = a.amount - b.amount;
    } else if (sortField.value === "totalSpent") {
      res = a.totalSpent - b.totalSpent;
    } else if (sortField.value === "remaining") {
      res = a.amount - a.totalSpent - (b.amount - b.totalSpent);
    } else {
      res = monthYearToMs(a.month) - monthYearToMs(b.month);
    }

    return sortOrder.value === "asc" ? res : -res;
  });

  return data;
});
</script>

<style scoped>
.bar {
  height: 6px;
  border-radius: 99px;
  background: var(--line);
  overflow: hidden;
}
.bar.thin {
  height: 4px;
}
.bar > span {
  display: block;
  height: 100%;
  border-radius: 99px;
  transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.muted {
  color: var(--muted);
}
.over {
  color: var(--neg);
}

/* Общий план */
.total {
  margin-bottom: 14px;
}
.total-top,
.total-bottom {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}
.total-top {
  margin-bottom: 8px;
}
.total-bottom {
  margin-top: 8px;
  justify-content: flex-start;
  gap: 6px;
  color: var(--muted);
}
.total-bottom.over b {
  color: var(--neg);
}

/* Карточки планов */
.plans {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scroll-snap-type: x proximity;
  scroll-padding: 0 20px;
  margin: 0 -20px;
  padding: 2px 20px 6px;
  scrollbar-width: none;
}
.plans::-webkit-scrollbar {
  display: none;
}
.plan {
  flex: 0 0 210px;
  scroll-snap-align: start;
  padding: 14px 16px 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 16px;
  box-shadow: 0 1px 2px rgba(20, 20, 30, 0.04), 0 6px 16px -10px rgba(20, 20, 30, 0.18);
  cursor: pointer;
  transition: transform 0.15s, border-color 0.15s;
}
.plan:hover {
  transform: translateY(-2px);
  border-color: var(--line-strong);
}
.plan-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.plan-month {
  font-size: 11px;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.plan-edit {
  color: var(--muted);
}
.plan-name {
  font-weight: 600;
  font-size: 15px;
  margin: 4px 0 14px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-label {
  font-size: 12px;
  color: var(--muted);
}
.plan-spent {
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
  margin-bottom: 10px;
}
.plan-foot {
  margin-top: 8px;
  font-size: 13px;
}
.plan-foot b {
  font-weight: 700;
}
.plan-of {
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}

/* Список */
.sort-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.sort-row :deep(.n-select) {
  flex: 1;
  min-width: 0;
}
.rows {
  border-top: 1px solid var(--line);
}
.plan-row {
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
.plan-row-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
}
.plan-row-name {
  font-weight: 600;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.plan-row-name small {
  margin-left: 6px;
  font-weight: 400;
  font-size: 12px;
  color: var(--muted);
}
.plan-row-amt {
  font-weight: 600;
  white-space: nowrap;
  font-size: 14px;
}
.plan-row-left {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted);
}
.plan-row-left.over {
  color: var(--neg);
}
.empty {
  padding: 24px 0;
  color: var(--muted);
  text-align: center;
}
</style>
