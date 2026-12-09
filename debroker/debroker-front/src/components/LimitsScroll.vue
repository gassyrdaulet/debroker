<template>
  <section>
    <div class="sec-head">
      <h3>Категории расходов</h3>
      <div class="sec-actions">
        <button
          class="ghost-btn"
          title="Вид"
          @click="viewMode = viewMode === 'list' ? 'scroll' : 'list'"
        >
          <Ic :name="viewMode === 'scroll' ? 'list' : 'grid'" :size="18" />
        </button>
        <button class="ghost-btn dark" title="Добавить категорию" @click="setModalOpen(null)">
          <Ic name="plus" :size="20" />
        </button>
      </div>
    </div>

    <!-- Общий план: только категории с планом; перерасход одной категории не съедает общий -->
    <div v-if="summary.amount > 0 || summary.freeSpent > 0" class="total panel">
      <template v-if="summary.amount > 0">
        <div class="total-top">
          <span class="total-title">Общий план</span>
          <span class="num">
            <b>{{ fmtMoney(summary.spent) }}</b>
            <span class="muted"> из {{ fmtMoney(summary.amount) }}</span>
          </span>
        </div>
        <div class="bar">
          <span
            :style="{
              width: barWidth(summary.spent, summary.amount),
              background: barColor(summary.spent, summary.amount),
            }"
          ></span>
        </div>
        <div class="total-bottom">
          <span>
            Осталось
            <b class="num">{{ fmtMoney(summary.amount - summary.spent) }}</b>
          </span>
          <span class="muted">
            {{ summary.count }} {{ plural(summary.count, "категория", "категории", "категорий") }} с планом
          </span>
        </div>
      </template>

      <div v-if="summary.over > 0 || summary.freeSpent > 0" class="total-extra" :class="{ solo: summary.amount === 0 }">
        <div v-if="summary.over > 0" class="extra-row neg">
          <span class="extra-ic"><Ic name="arrowUp" :size="14" /></span>
          <span class="extra-label">
            Сверх плана
            <small>{{ summary.overCount }} {{ plural(summary.overCount, "категория", "категории", "категорий") }}</small>
          </span>
          <b class="num">{{ fmtMoney(summary.over) }}</b>
        </div>
        <div v-if="summary.freeSpent > 0" class="extra-row">
          <span class="extra-ic"><Ic name="list" :size="14" /></span>
          <span class="extra-label">
            Без плана
            <small>{{ summary.freeCount }} {{ plural(summary.freeCount, "категория", "категории", "категорий") }}</small>
          </span>
          <b class="num">{{ fmtMoney(summary.freeSpent) }}</b>
        </div>
        <div class="extra-row total-all">
          <span class="extra-label">Всего потрачено</span>
          <b class="num">{{ fmtMoney(summary.spent + summary.over + summary.freeSpent) }}</b>
        </div>
      </div>
    </div>

    <div v-if="!limits || limits.length === 0" class="empty panel">Нет категорий</div>

    <div v-else-if="viewMode === 'list'" class="panel list-panel">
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
              <Ic v-if="p.recurring" name="repeat" :size="13" class="rec" />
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
    </div>

    <div v-else class="plans">
      <div
        class="plan"
        :class="{ 'is-over': tracked(p) && p.totalSpent > p.amount }"
        v-for="p in limits"
        :key="p.id"
        @click="setModalOpen(p)"
      >
        <div class="plan-head">
          <span class="plan-month">{{ formatMonthYear(p.month) }}</span>
          <span v-if="p.recurring" class="tag" title="Постоянная категория">
            <Ic name="repeat" :size="12" />
          </span>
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
        <div v-else class="plan-of">без плана — только учёт</div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { formatMonthYear, monthYearToMs, fmtMoney } from "../utils";

const emit = defineEmits(["setModalOpen"]);

const props = defineProps({
  limits: {
    type: Array,
    default: () => [],
  },
});

function setModalOpen(limit) {
  emit("setModalOpen", limit);
}

// amount <= 1 — категория без плана, просто учёт трат: в общий план не входит
const tracked = (p) => p.amount > 1;

// Общий план: суммы только планов с суммой. Трата по каждому плану учитывается
// не больше его суммы — перерасход в одном плане не «съедает» остальные.
const summary = computed(() => {
  const s = { amount: 0, spent: 0, over: 0, count: 0, overCount: 0, freeSpent: 0, freeCount: 0 };
  for (const p of props.limits) {
    if (!tracked(p)) {
      if (p.totalSpent > 0) {
        s.freeSpent += p.totalSpent;
        s.freeCount++;
      }
      continue;
    }
    s.count++;
    s.amount += p.amount;
    s.spent += Math.min(p.totalSpent, p.amount);
    if (p.totalSpent > p.amount) {
      s.over += p.totalSpent - p.amount;
      s.overCount++;
    }
  }
  return s;
});

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}

const barWidth = (spent, amount) =>
  amount > 0 ? Math.min(100, (spent / amount) * 100) + "%" : "0%";

function barColor(spent, amount) {
  const r = amount > 0 ? spent / amount : 0;
  if (r > 1) return "var(--neg)";
  if (r >= 0.85) return "var(--warn)";
  return "var(--pos)";
}

const VIEW_MODE_KEY = "limitsViewMode";
const viewMode = ref(localStorage.getItem(VIEW_MODE_KEY) || "scroll");
watch(viewMode, (v) => localStorage.setItem(VIEW_MODE_KEY, v));

const sortField = ref("month");
const sortOrder = ref("desc");

const sortFields = [
  { label: "Название", value: "name" },
  { label: "План", value: "amount" },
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
  height: 8px;
  border-radius: 99px;
  background: var(--line-soft);
  box-shadow: inset 0 0 0 1px var(--line);
  overflow: hidden;
}
.bar.thin {
  height: 6px;
}
.bar > span {
  display: block;
  height: 100%;
  border-radius: 99px;
  transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.over {
  color: var(--neg);
}

/* Общий план */
.total {
  margin-bottom: 12px;
}
.total-top,
.total-bottom {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
}
.total-title {
  font-weight: 700;
}
.total-top {
  margin-bottom: 10px;
}
.total-top b {
  font-weight: 800;
}
.total-bottom {
  margin-top: 10px;
  font-size: 13px;
}
.total-bottom b {
  font-weight: 800;
}
.total-extra {
  margin-top: 12px;
  padding-top: 4px;
  border-top: 1px solid var(--line-soft);
}
.total-extra.solo {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}
.extra-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 8px;
  font-size: 13px;
}
.extra-ic {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--info-soft);
  color: var(--info);
}
.extra-row.neg .extra-ic {
  background: var(--neg-soft);
  color: var(--neg);
}
.extra-row.neg b {
  color: var(--neg);
}
.extra-label {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}
.extra-label small {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}
.extra-row b {
  font-weight: 800;
  white-space: nowrap;
}
.total-all {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--line);
}
.total-all .extra-label {
  color: var(--muted);
}

/* Карточки категорий */
.plans {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scroll-snap-type: x proximity;
  scroll-padding: 0 16px;
  margin: 0 -16px;
  padding: 2px 16px 10px;
  scrollbar-width: none;
}
.plans::-webkit-scrollbar {
  display: none;
}
.plan {
  flex: 0 0 200px;
  scroll-snap-align: start;
  padding: 14px 16px 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: var(--shadow);
  cursor: pointer;
  transition: transform 0.15s, border-color 0.15s;
}
.plan.is-over {
  border-color: #eab0a8;
  box-shadow: inset 0 3px 0 var(--neg), var(--shadow);
}
.plan:hover {
  transform: translateY(-2px);
  border-color: var(--ink);
}
.plan-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 20px;
}
.plan-month {
  font-size: 11px;
  font-weight: 700;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.plan-name {
  font-weight: 700;
  font-size: 15px;
  margin: 4px 0 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.plan-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.plan-spent {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  margin-bottom: 10px;
}
.plan-foot {
  margin-top: 8px;
  font-size: 13px;
}
.plan-foot b {
  font-weight: 800;
}
.plan-of {
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}

/* Список */
.list-panel {
  padding-bottom: 4px;
}
.sort-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.sort-row :deep(.n-select) {
  flex: 1;
  min-width: 0;
}
.plan-row {
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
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
  font-weight: 700;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.plan-row-name .rec {
  margin-left: 4px;
  vertical-align: -2px;
  color: var(--muted);
}
.plan-row-name small {
  margin-left: 6px;
  font-weight: 500;
  font-size: 12px;
  color: var(--muted);
}
.plan-row-amt {
  font-weight: 700;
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
  font-weight: 600;
}
.empty {
  padding: 24px 0;
  color: var(--muted);
  text-align: center;
}
</style>
