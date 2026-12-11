<template>
  <section>
    <div class="sec-head">
      <h3>План месяца</h3>
      <div class="sec-actions">
        <button
          v-if="limits.length"
          class="ghost-btn"
          title="Перенести план в следующий месяц"
          @click="emit('rollover')"
        >
          <Ic name="forward" :size="18" />
        </button>
        <button
          class="ghost-btn"
          title="Вид"
          @click="viewMode = viewMode === 'list' ? 'scroll' : 'list'"
        >
          <Ic :name="viewMode === 'scroll' ? 'list' : 'grid'" :size="18" />
        </button>
        <button class="ghost-btn dark" :title="kind === 'income' ? 'Добавить источник' : 'Добавить категорию'" @click="emit('add', kind)">
          <Ic name="plus" :size="20" />
        </button>
      </div>
    </div>

    <!-- Общий план: доходы, расходы и сколько остаётся свободным -->
    <div v-if="hasAnything" class="total panel">
      <div class="free" :class="{ neg: free.total < 0 }">
        <div class="free-main">
          <span>Свободно</span>
          <b class="num">{{ fmtMoney(free.total) }}</b>
        </div>
        <div class="free-calc">
          <div><span>На счетах сейчас</span><b class="num">{{ fmtMoney(free.balance) }}</b></div>
          <div v-if="free.expected > 0"><span>+ ещё ожидается доходов</span><b class="num">{{ fmtMoney(free.expected) }}</b></div>
          <div v-if="free.left > 0"><span>− ещё потратить по плану</span><b class="num">{{ fmtMoney(free.left) }}</b></div>
        </div>
      </div>

      <div class="block">
        <div class="total-top">
          <span class="total-title"><i class="kdot pos"></i>Доходы</span>
          <span class="num">
            <b>{{ fmtMoney(inc.received) }}</b>
            <span v-if="inc.amount > 0" class="muted"> из {{ fmtMoney(inc.amount) }}</span>
          </span>
        </div>
        <div v-if="inc.amount > 0" class="bar">
          <span :style="{ width: barWidth(inc.receivedPlanned, inc.amount), background: 'var(--pos)' }"></span>
        </div>
        <div v-if="inc.amount > 0" class="total-bottom">
          <span>
            Ожидается ещё
            <b class="num">{{ fmtMoney(Math.max(0, inc.amount - inc.receivedPlanned)) }}</b>
          </span>
          <span v-if="inc.unplanned > 0" class="muted">+ {{ fmtMoney(inc.unplanned) }} вне плана</span>
        </div>
        <div v-else class="total-bottom muted">Плана доходов нет — добавьте источники во вкладке «Доходы»</div>
      </div>

      <div class="block">
        <div class="total-top">
          <span class="total-title"><i class="kdot neg"></i>Расходы по плану</span>
          <span class="num">
            <b>{{ fmtMoney(exp.spent) }}</b>
            <span class="muted"> из {{ fmtMoney(exp.amount) }}</span>
          </span>
        </div>
        <div class="bar">
          <span :style="{ width: barWidth(exp.spent, exp.amount), background: barColor(exp.spent, exp.amount) }"></span>
        </div>
        <div class="total-bottom">
          <span>
            Осталось
            <b class="num">{{ fmtMoney(exp.amount - exp.spent) }}</b>
          </span>
          <span class="muted">
            {{ exp.count }} {{ plural(exp.count, "категория", "категории", "категорий") }} с планом
          </span>
        </div>

        <div v-if="exp.over > 0 || exp.freeSpent > 0 || fees > 0" class="total-extra">
          <div v-if="exp.over > 0" class="extra-row neg">
            <span class="extra-ic"><Ic name="arrowUp" :size="14" /></span>
            <span class="extra-label">
              Сверх плана
              <small>{{ exp.overCount }} {{ plural(exp.overCount, "категория", "категории", "категорий") }}</small>
            </span>
            <b class="num">{{ fmtMoney(exp.over) }}</b>
          </div>
          <div v-if="exp.freeSpent > 0" class="extra-row">
            <span class="extra-ic"><Ic name="list" :size="14" /></span>
            <span class="extra-label">
              Без плана
              <small>{{ exp.freeCount }} {{ plural(exp.freeCount, "категория", "категории", "категорий") }}</small>
            </span>
            <b class="num">{{ fmtMoney(exp.freeSpent) }}</b>
          </div>
          <div v-if="fees > 0" class="extra-row">
            <span class="extra-ic"><Ic name="swap" :size="14" /></span>
            <span class="extra-label">
              Комиссии
              <small>за переводы</small>
            </span>
            <b class="num">{{ fmtMoney(fees) }}</b>
          </div>
          <div class="extra-row total-all">
            <span class="extra-label">Всего потрачено</span>
            <b class="num">{{ fmtMoney(exp.spent + exp.over + exp.freeSpent + fees) }}</b>
          </div>
        </div>
      </div>
    </div>

    <div class="seg">
      <button type="button" :class="{ on: kind === 'expense' }" @click="kind = 'expense'">
        Расходы <small>{{ expenseRows.length }}</small>
      </button>
      <button type="button" :class="{ on: kind === 'income' }" @click="kind = 'income'">
        Доходы <small>{{ incomeRows.length }}</small>
      </button>
    </div>

    <div v-if="!rows.length" class="empty panel">
      <p>{{ kind === "income" ? "Источников дохода в этом месяце нет" : "Категорий в этом месяце нет" }}</p>
      <button class="btn-dark" @click="emit('add', kind)">
        {{ kind === "income" ? "Добавить источники" : "Добавить категории" }}
      </button>
    </div>

    <!-- Сортировка — для обоих видов -->
    <div v-if="rows.length" class="sort-row">
      <n-select :options="sortFields" v-model:value="sortField" size="small" />
      <button
        class="ghost-btn"
        :title="sortOrder === 'asc' ? 'По возрастанию' : 'По убыванию'"
        @click="sortOrder = sortOrder === 'asc' ? 'desc' : 'asc'"
      >
        <Ic :name="sortOrder === 'asc' ? 'up' : 'down'" :size="18" />
      </button>
    </div>

    <div v-if="!rows.length"></div>
    <div v-else-if="viewMode === 'list'" class="panel list-panel">
      <div class="rows">
        <div v-for="p in sortedRows" :key="p.id" class="plan-row" @click="emit('edit', p)">
          <div class="plan-row-top">
            <div class="plan-row-name">
              {{ p.name }}
              <Ic v-if="p.recurring" name="repeat" :size="13" class="rec" />
            </div>
            <div class="num plan-row-amt">
              {{ fmtMoney(p.totalSpent) }}
              <span v-if="tracked(p)" class="muted">/ {{ fmtMoney(p.amount) }}</span>
            </div>
          </div>
          <template v-if="tracked(p)">
            <div class="bar thin">
              <span :style="{ width: barWidth(p.totalSpent, p.amount), background: rowColor(p) }"></span>
            </div>
            <div class="plan-row-left" :class="{ over: isOver(p), good: isIncome && p.totalSpent >= p.amount }">
              {{ statusText(p) }}
            </div>
          </template>
        </div>
      </div>
    </div>

    <div v-else class="plans">
      <div
        v-for="p in sortedRows"
        :key="p.id"
        class="plan"
        :class="{ 'is-over': isOver(p), 'is-done': isIncome && tracked(p) && p.totalSpent >= p.amount }"
        @click="emit('edit', p)"
      >
        <div class="plan-head">
          <span class="plan-kind">{{ isIncome ? "Источник" : "Категория" }}</span>
          <span v-if="p.recurring" class="tag" title="Постоянная — предлагается в каждом месяце">
            <Ic name="repeat" :size="12" />
          </span>
        </div>
        <div class="plan-name">{{ p.name }}</div>

        <div class="plan-label">{{ isIncome ? "Получено" : "Потрачено" }}</div>
        <div class="plan-spent num">{{ fmtMoney(p.totalSpent) }}</div>

        <template v-if="tracked(p)">
          <div class="bar">
            <span :style="{ width: barWidth(p.totalSpent, p.amount), background: rowColor(p) }"></span>
          </div>
          <div class="plan-foot" :class="{ over: isOver(p), good: isIncome && p.totalSpent >= p.amount }">
            {{ statusText(p) }}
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
import { fmtMoney } from "../utils";

const emit = defineEmits(["edit", "add", "rollover"]);

const props = defineProps({
  limits: { type: Array, default: () => [] },
  incomes: { type: Array, default: () => [] }, // операции дохода за период
  fees: { type: Number, default: 0 },
  accounts: { type: Array, default: () => [] },
});

const kind = ref(localStorage.getItem("planKind") || "expense");
watch(kind, (v) => localStorage.setItem("planKind", v));
const isIncome = computed(() => kind.value === "income");

const expenseRows = computed(() => props.limits.filter((l) => (l.kind || "expense") === "expense"));
const incomeRows = computed(() => props.limits.filter((l) => l.kind === "income"));
const rows = computed(() => (isIncome.value ? incomeRows.value : expenseRows.value));

// amount <= 1 — без плана, просто учёт: в общий план не входит
const tracked = (p) => p.amount > 1;
const isOver = (p) => !isIncome.value && tracked(p) && p.totalSpent > p.amount;

// Расходы: трата по категории учитывается не больше её плана —
// перерасход одной категории не «съедает» остальные
const exp = computed(() => {
  const s = { amount: 0, spent: 0, over: 0, count: 0, overCount: 0, freeSpent: 0, freeCount: 0 };
  for (const p of expenseRows.value) {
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

// Доходы: план и полученное; доход из источников без плана — отдельно
const inc = computed(() => {
  const s = { amount: 0, received: 0, receivedPlanned: 0, unplanned: 0, extra: 0 };
  const planned = new Set();
  for (const p of incomeRows.value) {
    if (tracked(p)) {
      planned.add(p.categoryId);
      s.amount += p.amount;
      s.receivedPlanned += Math.min(p.totalSpent, p.amount);
      s.extra += Math.max(0, p.totalSpent - p.amount);
    }
  }
  for (const o of props.incomes) {
    if (o.type !== "income") continue;
    s.received += o.amount;
    if (!planned.has(o.categoryId)) s.unplanned += o.amount;
  }
  return s;
});

// Свободно: деньги на счетах + доходы, которые ещё придут по плану,
// − то, что ещё предстоит потратить по плану (уже потраченное в балансе)
const free = computed(() => {
  const balance = props.accounts.reduce((s, a) => s + a.opening + a.balanceDiff, 0);
  const expected = Math.max(0, inc.value.amount - inc.value.receivedPlanned);
  const left = Math.max(0, exp.value.amount - exp.value.spent);
  return { balance, expected, left, total: balance + expected - left };
});

const hasAnything = computed(
  () => exp.value.amount > 0 || exp.value.freeSpent > 0 || inc.value.amount > 0 || inc.value.received > 0,
);

function statusText(p) {
  if (isIncome.value) {
    return p.totalSpent >= p.amount
      ? `Получено полностью${p.totalSpent > p.amount ? " · +" + fmtMoney(p.totalSpent - p.amount) : ""}`
      : `Ожидается ещё ${fmtMoney(p.amount - p.totalSpent)}`;
  }
  return p.totalSpent > p.amount
    ? `Перерасход ${fmtMoney(p.totalSpent - p.amount)}`
    : `Осталось ${fmtMoney(p.amount - p.totalSpent)}`;
}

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
const rowColor = (p) => (isIncome.value ? "var(--pos)" : barColor(p.totalSpent, p.amount));

const VIEW_MODE_KEY = "limitsViewMode";
const viewMode = ref(localStorage.getItem(VIEW_MODE_KEY) || "scroll");
watch(viewMode, (v) => localStorage.setItem(VIEW_MODE_KEY, v));

const sortField = ref(localStorage.getItem("planSortField") || "totalSpent");
const sortOrder = ref(localStorage.getItem("planSortOrder") || "desc");
watch(sortField, (v) => localStorage.setItem("planSortField", v));
watch(sortOrder, (v) => localStorage.setItem("planSortOrder", v));

const sortFields = computed(() => [
  { label: isIncome.value ? "Получено" : "Потрачено", value: "totalSpent" },
  { label: "План", value: "amount" },
  { label: isIncome.value ? "Ожидается" : "Остаток", value: "remaining" },
  { label: "Название", value: "name" },
  { label: isIncome.value ? "% получено" : "% от плана", value: "ratio" },
]);

// без плана — в конце при сортировке по проценту
const ratio = (p) => (tracked(p) ? p.totalSpent / p.amount : -1);

const sortedRows = computed(() => {
  const data = [...rows.value];
  data.sort((a, b) => {
    let res = 0;
    if (sortField.value === "name") res = a.name.localeCompare(b.name, "ru");
    else if (sortField.value === "amount") res = a.amount - b.amount;
    else if (sortField.value === "remaining") res = a.amount - a.totalSpent - (b.amount - b.totalSpent);
    else if (sortField.value === "ratio") res = ratio(a) - ratio(b);
    else res = a.totalSpent - b.totalSpent;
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
.good {
  color: var(--pos);
}

/* Общий план */
.total {
  margin-bottom: 12px;
  padding: 0;
  overflow: hidden;
}
.free {
  padding: 16px;
  background: var(--ink);
  color: #fff;
}
.free.neg {
  background: #5b1810;
}
.free-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.free-main span {
  font-size: 13px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.75);
}
.free-main b {
  font-size: 22px;
  font-weight: 800;
  letter-spacing: -0.02em;
  white-space: nowrap;
}
.free-calc {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, 0.14);
}
.free-calc div {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: rgba(255, 255, 255, 0.65);
}
.free-calc b {
  font-weight: 700;
  color: rgba(255, 255, 255, 0.9);
  white-space: nowrap;
}
.block {
  padding: 14px 16px;
  border-top: 1px solid var(--line-soft);
}
.block:nth-child(2) {
  border-top: 0;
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
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 700;
  white-space: nowrap;
}
.kdot {
  width: 8px;
  height: 8px;
  border-radius: 3px;
}
.kdot.pos {
  background: var(--pos);
}
.kdot.neg {
  background: var(--neg);
}
.total-top {
  margin-bottom: 10px;
}
.total-top .num {
  text-align: right;
}
.total-top b,
.total-bottom b {
  font-weight: 800;
}
.total-bottom {
  margin-top: 10px;
  font-size: 13px;
  flex-wrap: wrap;
}
.total-extra {
  margin-top: 12px;
  padding-top: 4px;
  border-top: 1px solid var(--line-soft);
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

/* Переключатель расходы/доходы */
.seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  margin-bottom: 12px;
  border-radius: 14px;
  background: #dedcd4;
}
.seg button {
  height: 38px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  font: inherit;
  font-weight: 700;
  font-size: 14px;
  color: var(--muted);
  cursor: pointer;
}
.seg button small {
  margin-left: 4px;
  font-size: 12px;
  opacity: 0.7;
}
.seg button.on {
  background: #fff;
  color: var(--ink);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}

/* Карточки */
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
.plan.is-done {
  box-shadow: inset 0 3px 0 var(--pos), var(--shadow);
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
.plan-kind {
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
  font-size: 12.5px;
  font-weight: 700;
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
  margin-bottom: 10px;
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
.plan-row-left.over,
.plan-row-left.good {
  font-weight: 600;
}
.plan-row-left.over {
  color: var(--neg);
}
.plan-row-left.good {
  color: var(--pos);
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 22px 16px;
  color: var(--muted);
  text-align: center;
}
.empty p {
  margin: 0;
}
</style>
