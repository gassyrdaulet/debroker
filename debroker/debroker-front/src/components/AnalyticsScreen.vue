<template>
  <div class="an">
    <div class="an-head">
      <h2>Аналитика</h2>
      <span class="an-period">{{ monthLabel }}</span>
    </div>

    <div v-if="loading && !ops.length" class="panel an-empty">Загрузка…</div>

    <template v-else>
      <!-- Ключевые цифры -->
      <div class="kpis">
        <div class="kpi">
          <span class="kpi-label">Расходы</span>
          <b class="kpi-val num">{{ money(k.expense) }}</b>
          <span v-if="k.expenseDelta !== null" class="kpi-sub" :class="k.expenseDelta > 0 ? 'neg' : 'pos'">
            {{ arrow(k.expenseDelta) }} {{ Math.abs(k.expenseDelta) }}% к {{ prevLabel }}
          </span>
          <span v-else class="kpi-sub">нет данных за {{ prevLabel }}</span>
        </div>
        <div class="kpi">
          <span class="kpi-label">Доходы</span>
          <b class="kpi-val num">{{ money(k.income) }}</b>
          <span v-if="k.inflow > 0" class="kpi-sub">+ поступления {{ money(k.inflow) }}</span>
          <span v-else-if="k.incomeDelta !== null" class="kpi-sub" :class="k.incomeDelta >= 0 ? 'pos' : 'neg'">
            {{ arrow(k.incomeDelta) }} {{ Math.abs(k.incomeDelta) }}% к {{ prevLabel }}
          </span>
          <span v-else class="kpi-sub">нет данных за {{ prevLabel }}</span>
        </div>
        <div class="kpi">
          <span class="kpi-label">В среднем в день</span>
          <b class="kpi-val num">{{ money(k.perDay) }}</b>
          <span class="kpi-sub">за {{ elapsed }} {{ plural(elapsed, "день", "дня", "дней") }}</span>
        </div>
        <div class="kpi">
          <span class="kpi-label">Доходы − расходы</span>
          <b class="kpi-val num" :class="k.saved >= 0 ? 'pos' : 'neg'">
            {{ k.saved > 0 ? "+" : "" }}{{ money(k.saved) }}
          </b>
          <span v-if="k.income > 0 && k.saved >= 0" class="kpi-sub">
            отложено {{ Math.round((k.saved / k.income) * 100) }}% дохода
          </span>
          <span v-else-if="k.income > 0" class="kpi-sub neg">расходы больше доходов</span>
          <span v-else class="kpi-sub">доходов пока нет</span>
        </div>
      </div>

      <!-- Прогноз -->
      <div v-if="k.forecast !== null" class="forecast">
        <div class="forecast-ic"><Ic name="forward" :size="18" /></div>
        <div class="forecast-main">
          <span>При таком темпе к концу месяца</span>
          <b class="num">{{ money(k.forecast) }}</b>
        </div>
        <div v-if="k.prevFull > 0" class="forecast-cmp">
          <span>{{ prevLabelCap }}</span>
          <b class="num">{{ money(k.prevFull) }}</b>
        </div>
      </div>

      <!-- Структура расходов -->
      <section class="panel">
        <div class="card-head">
          <h3>Куда уходят деньги</h3>
          <span class="card-note">по категориям</span>
        </div>

        <div v-if="!categories.length" class="none">Расходов за период нет</div>
        <template v-else>
          <div class="donut">
            <Doughnut :data="donutData" :options="donutOptions" />
            <div class="donut-center">
              <span>всего</span>
              <b class="num">{{ money(k.expense) }}</b>
              <small>{{ k.expenseCount }} {{ plural(k.expenseCount, "покупка", "покупки", "покупок") }}</small>
            </div>
          </div>

          <div class="rows">
            <div v-for="(c, i) in shownCategories" :key="c.name" class="cat">
              <span class="dot" :style="{ background: color(i) }"></span>
              <div class="cat-main">
                <div class="line">
                  <span class="name">{{ c.name }}</span>
                  <b class="num amt">{{ money(c.total) }}</b>
                </div>
                <div class="share">
                  <span :style="{ width: c.share * 100 + '%', background: color(i) }"></span>
                </div>
                <div class="line sub">
                  <span>
                    {{ Math.round(c.share * 100) }}% · {{ c.count }}
                    {{ plural(c.count, "покупка", "покупки", "покупок") }} · ср. {{ money(c.total / c.count) }}
                  </span>
                  <span v-if="c.delta !== null" class="delta" :class="c.delta > 0 ? 'neg' : 'pos'">
                    {{ arrow(c.delta) }} {{ Math.abs(c.delta) }}%
                  </span>
                  <span v-else-if="c.prev === 0" class="delta new">новое</span>
                </div>
              </div>
            </div>
          </div>
          <button v-if="categories.length > CAT_LIMIT" class="more" @click="showAllCats = !showAllCats">
            {{ showAllCats ? "Свернуть" : `Ещё ${categories.length - CAT_LIMIT} ${plural(categories.length - CAT_LIMIT, "категория", "категории", "категорий")}` }}
            <Ic :name="showAllCats ? 'up' : 'down'" :size="15" />
          </button>
          <p class="foot-note">Проценты в плашках — изменение к тем же дням {{ prevLabelGen }}</p>
        </template>
      </section>

      <!-- Выполнение плана -->
      <section v-if="planRows.length" class="panel">
        <div class="card-head">
          <h3>Выполнение плана</h3>
          <span class="card-note" v-if="pace < 1">прошло {{ Math.round(pace * 100) }}% месяца</span>
        </div>

        <div class="plan-sum">
          <div>
            <span>Потрачено</span>
            <b class="num">{{ money(planSum.spent) }}</b>
          </div>
          <div>
            <span>План</span>
            <b class="num">{{ money(planSum.amount) }}</b>
          </div>
          <div>
            <span>{{ planSum.amount - planSum.spent >= 0 ? "Осталось" : "Сверх" }}</span>
            <b class="num" :class="{ neg: planSum.amount - planSum.spent < 0 }">
              {{ money(Math.abs(planSum.amount - planSum.spent)) }}
            </b>
          </div>
        </div>

        <div class="rows">
          <div v-for="p in planRows" :key="p.id" class="plan">
            <div class="line">
              <span class="name">{{ p.name }}</span>
              <span class="num amt">
                <b>{{ money(p.totalSpent) }}</b>
                <span class="of"> / {{ money(p.amount) }}</span>
              </span>
            </div>
            <div class="pbar">
              <span :class="p.status" :style="{ width: Math.min(100, p.ratio * 100) + '%' }"></span>
              <i v-if="pace < 1" class="pace" :style="{ left: pace * 100 + '%' }"></i>
            </div>
            <div class="line sub">
              <span class="status" :class="p.status">{{ p.statusText }}</span>
              <span>{{ Math.round(p.ratio * 100) }}%</span>
            </div>
          </div>
        </div>
        <p v-if="pace < 1" class="foot-note">Чёрная риска — где по графику должна быть трата сегодня</p>
      </section>

      <!-- По дням -->
      <section class="panel">
        <div class="card-head">
          <h3>По дням</h3>
          <div class="seg">
            <button :class="{ on: dailyMode === 'day' }" @click="dailyMode = 'day'">Каждый день</button>
            <button :class="{ on: dailyMode === 'cum' }" @click="dailyMode = 'cum'">Накопительно</button>
          </div>
        </div>

        <div v-if="k.expense === 0" class="none">Расходов за период нет</div>
        <template v-else>
          <div class="chart">
            <Bar v-if="dailyMode === 'day'" :data="dailyBarData" :options="dailyBarOptions" />
            <Line v-else :data="cumData" :options="cumOptions" />
          </div>
          <div v-if="dailyMode === 'cum'" class="legend">
            <span><i class="lg solid"></i>{{ monthName }}</span>
            <span><i class="lg dash"></i>{{ prevLabelCap }}</span>
          </div>
          <div class="facts">
            <div>
              <span>Пиковый день</span>
              <b class="num">{{ money(daily.maxSum) }}</b>
              <small>{{ daily.maxLabel }}</small>
            </div>
            <div>
              <span>Дней без трат</span>
              <b class="num">{{ daily.zeroDays }}</b>
              <small>из {{ elapsed }}</small>
            </div>
            <div>
              <span>Выходной</span>
              <b class="num">{{ money(daily.weekendAvg) }}</b>
              <small>в среднем</small>
            </div>
          </div>
        </template>
      </section>

      <!-- Динамика за полгода -->
      <section class="panel">
        <div class="card-head">
          <h3>По месяцам</h3>
          <span class="card-note">последние {{ trend.length }} мес.</span>
        </div>
        <div class="chart">
          <Bar :data="trendData" :options="trendOptions" />
        </div>
        <div class="legend">
          <span><i class="lg box" style="background: var(--pos)"></i>Доходы</span>
          <span><i class="lg box" style="background: var(--neg)"></i>Расходы</span>
        </div>
        <div class="table">
          <div class="tr th">
            <span>Месяц</span>
            <span>Доходы</span>
            <span>Расходы</span>
            <span>Итог</span>
          </div>
          <div v-for="m in trend" :key="m.key" class="tr" :class="{ cur: m.current }">
            <span>{{ m.label }}<small v-if="m.partial"> · по {{ endDay }}</small></span>
            <span class="num">{{ whole(m.income) }}</span>
            <span class="num">{{ whole(m.expense) }}</span>
            <span class="num" :class="m.income - m.expense >= 0 ? 'pos' : 'neg'">
              {{ m.income - m.expense > 0 ? "+" : "" }}{{ whole(m.income - m.expense) }}
            </span>
          </div>
        </div>
        <p v-if="trendAvg > 0" class="foot-note">
          В среднем за полный месяц уходит {{ money(trendAvg) }}
        </p>
      </section>

      <!-- Дни недели -->
      <section class="panel">
        <div class="card-head">
          <h3>Дни недели</h3>
          <span class="card-note">средний расход за день</span>
        </div>
        <div class="chart short">
          <Bar :data="weekdayData" :options="weekdayOptions" />
        </div>
        <p v-if="weekday.top" class="foot-note">
          Больше всего тратите {{ weekday.top }}, меньше всего — {{ weekday.low }}
        </p>
      </section>

      <!-- Крупные траты -->
      <section class="panel">
        <div class="card-head">
          <h3>Крупнейшие траты</h3>
          <span class="card-note" v-if="topShare > 0">{{ topShare }}% всех расходов</span>
        </div>
        <div v-if="!topExpenses.length" class="none">Расходов за период нет</div>
        <div v-else class="rows">
          <div v-for="(op, i) in topExpenses" :key="op.id" class="top">
            <span class="rank">{{ i + 1 }}</span>
            <div class="top-main">
              <span class="name">{{ op.comment || op.limitName || "Без категории" }}</span>
              <small>
                {{ shortDate(op._t) }}<template v-if="op.comment"> · {{ op.limitName || "Без категории" }}</template>
              </small>
            </div>
            <b class="num amt">{{ money(op.amount) }}</b>
          </div>
        </div>
      </section>

      <!-- Источники денег -->
      <section v-if="sources.length" class="panel">
        <div class="card-head">
          <h3>Откуда деньги</h3>
          <span class="card-note">{{ money(k.income + k.inflow) }}</span>
        </div>
        <div class="rows">
          <div v-for="s in sources" :key="s.name" class="cat">
            <span class="dot" :style="{ background: s.inflow ? 'var(--info)' : 'var(--pos)' }"></span>
            <div class="cat-main">
              <div class="line">
                <span class="name">{{ s.name }}</span>
                <b class="num amt">{{ money(s.total) }}</b>
              </div>
              <div class="share">
                <span
                  :style="{ width: s.share * 100 + '%', background: s.inflow ? 'var(--info)' : 'var(--pos)' }"
                ></span>
              </div>
              <div class="line sub">
                <span>{{ Math.round(s.share * 100) }}% · {{ s.count }} {{ plural(s.count, "запись", "записи", "записей") }}</span>
                <span v-if="s.inflow" class="delta new">не доход</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
} from "chart.js";
import { Doughnut, Bar, Line } from "vue-chartjs";
import { getLimits, getOperations } from "../api";
import { formatMonthYear, formatMonthYearShort, msToMMyyyy } from "../utils";

ChartJS.register(
  ArcElement,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
);
ChartJS.defaults.font.family = '"Manrope", system-ui, sans-serif';
ChartJS.defaults.font.size = 11;
ChartJS.defaults.color = "#5c5e66";

const INK = "#111216";
const POS = "#13703f";
const NEG = "#c42b1c";
const GRID = "#ecebe6";

const props = defineProps({ startDate: Number, endDate: Number });

// ---------- Период ----------

const monthStart = computed(() => new Date(props.startDate));
const Y = computed(() => monthStart.value.getFullYear());
const M = computed(() => monthStart.value.getMonth());
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const daysInMonth = computed(() => daysIn(Y.value, M.value));
const endDay = computed(() => new Date(props.endDate).getDate());
const periodEnd = computed(() => new Date(Y.value, M.value, endDay.value + 1).getTime());

// Сравнение с теми же днями прошлого месяца
const prevStart = computed(() => new Date(Y.value, M.value - 1, 1).getTime());
const prevDays = computed(() => daysIn(Y.value, M.value - 1));
const prevEnd = computed(
  () => new Date(Y.value, M.value - 1, Math.min(endDay.value, prevDays.value) + 1).getTime(),
);
const prevMonthEnd = computed(() => new Date(Y.value, M.value, 1).getTime());

// Месяц ещё идёт: считаем только прошедшие дни
const inProgress = computed(() => {
  const now = Date.now();
  return now >= props.startDate && now < periodEnd.value;
});
const elapsed = computed(() => (inProgress.value ? new Date().getDate() : endDay.value));
const pace = computed(() => Math.min(1, elapsed.value / daysInMonth.value));

const monthName = computed(() => formatMonthYear(msToMMyyyy(props.startDate)).split(" ")[0]);
const monthLabel = computed(() => {
  const label = formatMonthYear(msToMMyyyy(props.startDate));
  return endDay.value === daysInMonth.value ? label : `${label} · по ${endDay.value} число`;
});
const PREV_DAT = ["декабрю", "январю", "февралю", "марту", "апрелю", "маю", "июню", "июлю", "августу", "сентябрю", "октябрю", "ноябрю"];
const PREV_GEN = ["декабря", "января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября"];
const PREV_NOM = ["Декабрь", "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь"];
const prevLabel = computed(() => PREV_DAT[M.value]);
const prevLabelGen = computed(() => PREV_GEN[M.value]);
const prevLabelCap = computed(() => PREV_NOM[M.value]);

// ---------- Данные ----------

// +5ч — компенсация сдвига часового пояса при toISOString(), чтобы не съехать на соседний день
const fmt = (ms) => new Date(ms + 5 * 60 * 60 * 1000).toISOString().split("T")[0];
// "YYYY-MM-DD HH:mm" Safari не разбирает без "T"
const parseDate = (s) => new Date(String(s).replace(" ", "T"));

const loading = ref(true);
const limits = ref([]);
const ops = ref([]);
const rangeStart = computed(() => new Date(Y.value, M.value - 5, 1).getTime());

let reqId = 0;
async function load() {
  const id = ++reqId;
  loading.value = true;
  try {
    const [l, o] = await Promise.all([
      getLimits(fmt(props.startDate), fmt(props.endDate)),
      getOperations(fmt(rangeStart.value), fmt(props.endDate)),
    ]);
    if (id !== reqId) return;
    limits.value = l;
    ops.value = o.map((op) => ({ ...op, _t: parseDate(op.date).getTime() }));
  } finally {
    if (id === reqId) loading.value = false;
  }
}
watch(() => [props.startDate, props.endDate], load, { immediate: true });

const inRange = (a, b) => (op) => op._t >= a && op._t < b;
const cur = computed(() => ops.value.filter(inRange(props.startDate, periodEnd.value)));
const prev = computed(() => ops.value.filter(inRange(prevStart.value, prevEnd.value)));
const sum = (list, type) => list.reduce((s, op) => (op.type === type ? s + op.amount : s), 0);
const pct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);

// ---------- Ключевые цифры ----------

const k = computed(() => {
  const expense = sum(cur.value, "expense");
  const income = sum(cur.value, "income");
  const inflow = sum(cur.value, "inflow");
  const perDay = elapsed.value > 0 ? expense / elapsed.value : 0;
  const prevFull = sum(ops.value.filter(inRange(prevStart.value, prevMonthEnd.value)), "expense");
  return {
    expense,
    income,
    inflow,
    perDay,
    saved: income - expense,
    expenseCount: cur.value.filter((o) => o.type === "expense").length,
    expenseDelta: pct(expense, sum(prev.value, "expense")),
    incomeDelta: pct(income, sum(prev.value, "income")),
    forecast:
      inProgress.value && endDay.value === daysInMonth.value && elapsed.value < daysInMonth.value
        ? perDay * daysInMonth.value
        : null,
    prevFull,
  };
});

// ---------- Категории ----------

const PALETTE = ["#2457c5", "#13703f", "#d97706", "#c42b1c", "#7c3aed", "#0e7490", "#be185d", "#4d7c0f", "#9a3412", "#475569"];
const color = (i) => PALETTE[i % PALETTE.length];

function groupExpenses(list) {
  const map = new Map();
  for (const op of list) {
    if (op.type !== "expense") continue;
    const name = op.limitName || "Без категории";
    const r = map.get(name) || { name, total: 0, count: 0 };
    r.total += op.amount;
    r.count++;
    map.set(name, r);
  }
  return map;
}

const categories = computed(() => {
  const now = groupExpenses(cur.value);
  const before = groupExpenses(prev.value);
  const total = k.value.expense || 1;
  return [...now.values()]
    .map((c) => {
      const p = before.get(c.name)?.total || 0;
      return { ...c, share: c.total / total, prev: p, delta: pct(c.total, p) };
    })
    .sort((a, b) => b.total - a.total);
});

const CAT_LIMIT = 6;
const showAllCats = ref(false);
const shownCategories = computed(() =>
  showAllCats.value ? categories.value : categories.value.slice(0, CAT_LIMIT),
);

const donutData = computed(() => ({
  labels: categories.value.map((c) => c.name),
  datasets: [
    {
      data: categories.value.map((c) => c.total),
      backgroundColor: categories.value.map((_, i) => color(i)),
      borderColor: "#fff",
      borderWidth: 2,
      hoverOffset: 6,
    },
  ],
}));

const donutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  cutout: "68%",
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${c.label}: ${money(c.raw)}` } },
  },
};

// ---------- План ----------

const planRows = computed(() =>
  limits.value
    .filter((l) => l.amount > 1)
    .map((l) => {
      const ratio = l.totalSpent / l.amount;
      let status = "ok";
      let statusText = "В рамках графика";
      if (ratio > 1) {
        status = "over";
        statusText = `Перерасход ${money(l.totalSpent - l.amount)}`;
      } else if (pace.value < 1 && ratio > pace.value + 0.1) {
        status = "fast";
        statusText = `Быстрее графика · осталось ${money(l.amount - l.totalSpent)}`;
      } else if (ratio === 1) {
        statusText = "Ровно по плану";
      } else {
        statusText = `Осталось ${money(l.amount - l.totalSpent)}`;
      }
      return { ...l, ratio, status, statusText };
    })
    .sort((a, b) => b.ratio - a.ratio),
);

const planSum = computed(() =>
  planRows.value.reduce(
    (s, p) => ({ amount: s.amount + p.amount, spent: s.spent + Math.min(p.totalSpent, p.amount) }),
    { amount: 0, spent: 0 },
  ),
);

// ---------- По дням ----------

const dailyMode = ref("day");

// list уже отфильтрован по месяцу
function dailyOf(list, days) {
  const arr = new Array(days).fill(0);
  for (const op of list) {
    if (op.type !== "expense") continue;
    const day = new Date(op._t).getDate();
    if (day >= 1 && day <= days) arr[day - 1] += op.amount;
  }
  return arr;
}

const dailySums = computed(() => dailyOf(cur.value, daysInMonth.value));
const prevDaily = computed(() =>
  dailyOf(ops.value.filter(inRange(prevStart.value, prevMonthEnd.value)), prevDays.value),
);
const isWeekend = (i) => {
  const wd = new Date(Y.value, M.value, i + 1).getDay();
  return wd === 0 || wd === 6;
};
const dayLabels = computed(() => dailySums.value.map((_, i) => String(i + 1)));

const daily = computed(() => {
  const days = dailySums.value.slice(0, elapsed.value);
  let maxI = 0;
  days.forEach((v, i) => v > days[maxI] && (maxI = i));
  let wSum = 0;
  let wCnt = 0;
  days.forEach((v, i) => {
    if (isWeekend(i)) {
      wSum += v;
      wCnt++;
    }
  });
  return {
    maxSum: days[maxI] || 0,
    maxLabel: shortDate(new Date(Y.value, M.value, maxI + 1).getTime()),
    zeroDays: days.filter((v) => v === 0).length,
    weekendAvg: wCnt ? wSum / wCnt : 0,
  };
});

const dailyBarData = computed(() => ({
  labels: dayLabels.value,
  datasets: [
    {
      data: dailySums.value,
      backgroundColor: dailySums.value.map((_, i) => (isWeekend(i) ? "#e0796d" : NEG)),
      borderRadius: 3,
      maxBarThickness: 14,
    },
  ],
}));

const axisMoney = (v) => compact(v);
const tooltipTitle = (items) =>
  items.length ? shortDate(new Date(Y.value, M.value, Number(items[0].label)).getTime()) : "";

const dailyBarOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false }, ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0 } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { title: tooltipTitle, label: (c) => ` ${money(c.raw)}` } },
  },
};

const cumulative = (arr, limit) => {
  let s = 0;
  return arr.map((v, i) => (i < limit ? (s += v) : null));
};

const cumData = computed(() => {
  const len = daysInMonth.value;
  const prevCum = cumulative(prevDaily.value, prevDays.value);
  return {
    labels: dayLabels.value,
    datasets: [
      {
        label: monthName.value,
        data: cumulative(dailySums.value, elapsed.value),
        borderColor: NEG,
        backgroundColor: "rgba(196, 43, 28, 0.10)",
        fill: true,
        tension: 0.25,
        pointRadius: 0,
        borderWidth: 2.5,
      },
      {
        label: prevLabelCap.value,
        data: Array.from({ length: len }, (_, i) => prevCum[i] ?? null),
        borderColor: "#8a8c93",
        borderDash: [5, 4],
        fill: false,
        tension: 0.25,
        pointRadius: 0,
        borderWidth: 1.5,
      },
    ],
  };
});

const cumOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { grid: { display: false }, ticks: { autoSkip: true, maxTicksLimit: 10, maxRotation: 0 } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      filter: (item) => item.raw !== null,
      callbacks: {
        title: (items) => (items.length ? `${items[0].label} число` : ""),
        label: (c) => ` ${c.dataset.label}: ${money(c.raw)}`,
      },
    },
  },
};

// ---------- 6 месяцев ----------

const trend = computed(() => {
  const res = [];
  for (let i = 5; i >= 0; i--) {
    const a = new Date(Y.value, M.value - i, 1).getTime();
    const current = i === 0;
    const b = current ? periodEnd.value : new Date(Y.value, M.value - i + 1, 1).getTime();
    const list = ops.value.filter(inRange(a, b));
    if (!res.length && !current && !list.length) continue; // пустые месяцы в начале не показываем
    res.push({
      key: a,
      label: formatMonthYearShort(msToMMyyyy(a)),
      income: sum(list, "income"),
      expense: sum(list, "expense"),
      current,
      partial: current && endDay.value < daysInMonth.value,
    });
  }
  return res;
});

// Средний расход за полные месяцы, где были записи
const trendAvg = computed(() => {
  const full = trend.value.filter((m) => !m.current && m.expense > 0);
  return full.length ? full.reduce((s, m) => s + m.expense, 0) / full.length : 0;
});

const trendData = computed(() => ({
  labels: trend.value.map((m) => m.label.split(" ")[0]),
  datasets: [
    { label: "Доходы", data: trend.value.map((m) => m.income), backgroundColor: POS, borderRadius: 4, maxBarThickness: 18 },
    { label: "Расходы", data: trend.value.map((m) => m.expense), backgroundColor: NEG, borderRadius: 4, maxBarThickness: 18 },
  ],
}));

const trendOptions = {
  responsive: true,
  maintainAspectRatio: false,
  interaction: { mode: "index", intersect: false },
  scales: {
    x: { grid: { display: false } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 5 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } },
  },
};

// ---------- Дни недели ----------

const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const WD_ACC = ["по понедельникам", "по вторникам", "по средам", "по четвергам", "по пятницам", "по субботам", "по воскресеньям"];

const weekday = computed(() => {
  const sums = new Array(7).fill(0);
  const counts = new Array(7).fill(0);
  const stop = Math.min(periodEnd.value, new Date(new Date().setHours(24, 0, 0, 0)).getTime());
  // сколько раз встречался каждый день недели в диапазоне
  // считаем с первой записи, чтобы пустые месяцы не занижали среднее
  const first = ops.value.reduce((m, op) => Math.min(m, op._t), Infinity);
  const from = new Date(Math.max(rangeStart.value, first === Infinity ? rangeStart.value : first));
  from.setHours(0, 0, 0, 0);
  for (let t = from; t.getTime() < stop; t.setDate(t.getDate() + 1)) {
    counts[(t.getDay() + 6) % 7]++;
  }
  for (const op of ops.value) {
    if (op.type !== "expense" || op._t >= periodEnd.value) continue;
    sums[(new Date(op._t).getDay() + 6) % 7] += op.amount;
  }
  const avg = sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
  const max = Math.max(...avg);
  const min = Math.min(...avg);
  return {
    avg,
    top: max > 0 ? WD_ACC[avg.indexOf(max)] : null,
    low: WD_ACC[avg.indexOf(min)],
    maxI: avg.indexOf(max),
  };
});

const weekdayData = computed(() => ({
  labels: WD,
  datasets: [
    {
      data: weekday.value.avg,
      backgroundColor: weekday.value.avg.map((_, i) => (i === weekday.value.maxI ? INK : "#c9c7bf")),
      borderRadius: 6,
      maxBarThickness: 28,
    },
  ],
}));

const weekdayOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { grid: { display: false } },
    y: { grid: { color: GRID }, border: { display: false }, ticks: { callback: axisMoney, maxTicksLimit: 4 } },
  },
  plugins: {
    legend: { display: false },
    tooltip: { callbacks: { label: (c) => ` в среднем ${money(c.raw)}` } },
  },
};

// ---------- Крупные траты ----------

const topExpenses = computed(() =>
  cur.value
    .filter((op) => op.type === "expense")
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10),
);
const topShare = computed(() => {
  if (!k.value.expense) return 0;
  return Math.round((topExpenses.value.reduce((s, o) => s + o.amount, 0) / k.value.expense) * 100);
});

// ---------- Источники ----------

const sources = computed(() => {
  const map = new Map();
  for (const op of cur.value) {
    if (op.type !== "income" && op.type !== "inflow") continue;
    const inflow = op.type === "inflow";
    const name = op.category || (inflow ? "Поступление" : "Без категории");
    const key = (inflow ? "i:" : "d:") + name;
    const r = map.get(key) || { name, inflow, total: 0, count: 0 };
    r.total += op.amount;
    r.count++;
    map.set(key, r);
  }
  const total = k.value.income + k.value.inflow || 1;
  return [...map.values()].map((r) => ({ ...r, share: r.total / total })).sort((a, b) => b.total - a.total);
});

// ---------- Форматирование ----------

function money(n) {
  return Math.round(n || 0).toLocaleString("ru-RU") + " ₸";
}
function whole(n) {
  return Math.round(n || 0).toLocaleString("ru-RU");
}
function compact(v) {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toLocaleString("ru-RU", { maximumFractionDigits: 1 }) + " млн";
  if (a >= 1e3) return Math.round(v / 1e3) + " тыс";
  return String(v);
}
function shortDate(ms) {
  return new Date(ms).toLocaleDateString("ru-RU", { day: "numeric", month: "short" }).replace(".", "");
}
const arrow = (d) => (d > 0 ? "▲" : d < 0 ? "▼" : "•");
function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}
</script>

<style scoped>
.an {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 18px;
}
.an-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.an-head h2 {
  margin: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.03em;
}
.an-period {
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  text-align: right;
}
.an-empty,
.none {
  padding: 22px 0;
  text-align: center;
  color: var(--muted);
  font-size: 14px;
}
.pos {
  color: var(--pos);
}
.neg {
  color: var(--neg);
}

/* KPI */
.kpis {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.kpi {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: var(--shadow);
}
.kpi-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.kpi-val {
  font-size: 19px;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.kpi-sub {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
  line-height: 1.3;
}

/* Прогноз */
.forecast {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 18px;
  background: var(--ink);
  color: #fff;
  box-shadow: var(--shadow);
}
.forecast-ic {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.12);
}
.forecast-main,
.forecast-cmp {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.forecast-main {
  flex: 1;
}
.forecast span {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.7);
}
.forecast-main b {
  font-size: 18px;
  font-weight: 800;
}
.forecast-cmp {
  text-align: right;
}
.forecast-cmp b {
  font-size: 14px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
}

/* Карточки */
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
  min-height: 30px;
}
.card-head h3 {
  margin: 0;
  white-space: nowrap;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.card-note {
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  text-align: right;
}
.foot-note {
  margin: 14px 0 0;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.4;
}

.rows {
  display: flex;
  flex-direction: column;
}
.line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}
.name {
  min-width: 0;
  font-weight: 700;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.amt {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}
.line.sub {
  margin-top: 5px;
  font-size: 12px;
  color: var(--muted);
  align-items: center;
}

/* Пончик */
.donut {
  position: relative;
  height: 210px;
  margin-bottom: 8px;
}
.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
  gap: 2px;
}
.donut-center span,
.donut-center small {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.donut-center b {
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
}

/* Строка категории */
.cat {
  display: grid;
  grid-template-columns: 10px 1fr;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
}
.cat:first-child {
  border-top: 0;
}
.dot {
  width: 10px;
  height: 10px;
  margin-top: 5px;
  border-radius: 3px;
}
.cat-main {
  min-width: 0;
}
.share {
  height: 5px;
  margin-top: 8px;
  border-radius: 99px;
  background: var(--line-soft);
  overflow: hidden;
}
.share > span {
  display: block;
  height: 100%;
  border-radius: 99px;
}
.delta {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 700;
}
.delta.neg {
  background: var(--neg-soft);
}
.delta.pos {
  background: var(--pos-soft);
}
.delta.new {
  background: var(--info-soft);
  color: var(--info);
}

.more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin-top: 6px;
  padding: 10px;
  border: 0;
  border-radius: 12px;
  background: var(--field);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}

/* План */
.plan-sum {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 6px;
  padding: 12px;
  border-radius: 14px;
  background: var(--field);
}
.plan-sum div,
.facts div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.plan-sum span,
.facts span {
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}
.plan-sum b {
  font-size: 14px;
  font-weight: 800;
  white-space: nowrap;
}
.plan {
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
}
.plan:first-child {
  border-top: 0;
}
.of {
  font-weight: 600;
  color: var(--muted);
}
.pbar {
  position: relative;
  height: 8px;
  margin-top: 8px;
  border-radius: 99px;
  background: var(--line-soft);
  box-shadow: inset 0 0 0 1px var(--line);
}
.pbar > span {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--pos);
}
.pbar > span.fast {
  background: var(--warn);
}
.pbar > span.over {
  background: var(--neg);
}
.pace {
  position: absolute;
  top: -3px;
  bottom: -3px;
  width: 2px;
  margin-left: -1px;
  border-radius: 2px;
  background: var(--ink);
}
.status {
  font-weight: 700;
}
.status.ok {
  color: var(--pos);
}
.status.fast {
  color: var(--warn);
}
.status.over {
  color: var(--neg);
}

/* Графики */
.chart {
  position: relative;
  height: 220px;
}
.chart.short {
  height: 170px;
}
.legend {
  display: flex;
  justify-content: center;
  gap: 18px;
  margin-top: 10px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
}
.legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.lg {
  display: inline-block;
  width: 16px;
}
.lg.solid {
  height: 3px;
  border-radius: 2px;
  background: var(--neg);
}
.lg.dash {
  height: 0;
  border-top: 2px dashed #8a8c93;
}
.lg.box {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}
.seg {
  display: flex;
  padding: 3px;
  border-radius: 10px;
  background: var(--field);
  box-shadow: inset 0 0 0 1px var(--line);
}
.seg button {
  white-space: nowrap;
  border: 0;
  background: none;
  padding: 5px 10px;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  cursor: pointer;
}
.seg button.on {
  background: var(--surface);
  color: var(--ink);
  box-shadow: 0 1px 2px rgba(17, 18, 22, 0.12);
}
.facts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line-soft);
}
.facts b {
  font-size: 15px;
  font-weight: 800;
  white-space: nowrap;
}
.facts span {
  white-space: nowrap;
}
.facts small {
  font-size: 11px;
  color: var(--muted);
}

/* Таблица месяцев */
.table {
  margin-top: 14px;
  font-size: 13px;
}
.tr {
  display: grid;
  grid-template-columns: 1.15fr 1fr 1fr 1fr;
  gap: 8px;
  padding: 9px 0;
  border-top: 1px solid var(--line-soft);
}
.tr > span:not(:first-child) {
  text-align: right;
  white-space: nowrap;
}
.tr > span:first-child {
  font-weight: 700;
  white-space: nowrap;
}
.tr small {
  font-weight: 500;
  color: var(--muted);
}
.tr.th {
  border-top: 0;
  padding-top: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--muted);
}
.tr.th > span:first-child {
  font-weight: 700;
}
.tr.cur {
  font-weight: 700;
}

/* Крупные траты */
.top {
  display: grid;
  grid-template-columns: 26px 1fr auto;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--line-soft);
}
.top:first-child {
  border-top: 0;
}
.rank {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  background: var(--field);
  font-size: 12px;
  font-weight: 800;
  color: var(--muted);
}
.top-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.top-main small {
  font-size: 12px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name .tag {
  margin-left: 6px;
  vertical-align: 1px;
}
</style>
