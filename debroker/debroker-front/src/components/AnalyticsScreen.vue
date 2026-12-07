<template>
  <n-space vertical size="large">
    <n-text tag="div" style="font-size: 18px; font-weight: 600">
      Аналитика
    </n-text>

    <n-card size="small" :title="`Расходы по планам · ${monthLabel}`">
      <n-empty v-if="loading" description="Загрузка..." />
      <n-empty
        v-else-if="limitRows.length === 0"
        description="Нет расходов за текущий месяц"
      />
      <template v-else>
        <div class="chart-wrap">
          <Doughnut :data="chartData" :options="doughnutOptions" />
        </div>

        <n-space vertical size="small" style="margin-top: 16px">
          <div class="row" v-for="(row, i) in limitRows" :key="row.id">
            <n-space align="center" size="small" class="row-left">
              <span
                class="legend-dot"
                :style="{ background: colors[i % colors.length] }"
              />
              <n-text depth="2">{{ row.name }}</n-text>
            </n-space>
            <n-text strong class="row-amount">{{ row.totalSpent.toLocaleString() }} ₸</n-text>
          </div>
        </n-space>
      </template>
    </n-card>

    <n-card size="small" :title="`Перерасходы · ${monthLabel}`">
      <n-empty v-if="loading" description="Загрузка..." />
      <template v-else>
        <n-select
          :options="zeroLimitFilterOptions"
          v-model:value="zeroLimitFilter"
          size="small"
          style="margin-bottom: 12px"
        />

        <n-empty
          v-if="overspentRows.length === 0"
          description="Перерасходов нет — все планы в норме"
        />
        <n-space v-else vertical size="medium">
          <div v-for="row in overspentRows" :key="row.id">
            <div class="row">
              <n-text depth="2" class="row-left">{{ row.name }}</n-text>
              <n-text strong type="error" class="row-amount">
                +{{ row.overAmount.toLocaleString() }} ₸
                <template v-if="row.percent !== null">
                  ({{ row.percent }}%)
                </template>
              </n-text>
            </div>
            <n-progress
              v-if="row.percent !== null"
              type="line"
              status="error"
              :percentage="Math.min(row.percent, 100)"
              :show-indicator="false"
            />
            <n-text depth="3" style="font-size: 12px">
              {{ row.totalSpent.toLocaleString() }} ₸ из
              {{ row.amount.toLocaleString() }} ₸
            </n-text>
          </div>
        </n-space>
      </template>
    </n-card>

    <n-card size="small" :title="`Топ-10 крупнейших трат · ${monthLabel}`">
      <n-empty v-if="loading" description="Загрузка..." />
      <n-empty
        v-else-if="topExpenses.length === 0"
        description="Нет расходов за текущий месяц"
      />
      <n-space v-else vertical size="small">
        <div class="expense-row" v-for="(op, i) in topExpenses" :key="op.id">
          <div class="expense-row-top">
            <n-text depth="3" class="expense-rank">{{ i + 1 }}.</n-text>
            <n-text class="expense-name">{{ op.limitName || "Без плана" }}</n-text>
          </div>
          <div class="expense-row-bottom">
            <n-text depth="3" style="font-size: 12px">
              {{ new Date(op.date).toLocaleDateString() }}
              <template v-if="op.comment"> · {{ op.comment }}</template>
            </n-text>
            <n-text strong class="row-amount">{{ op.amount.toLocaleString() }} ₸</n-text>
          </div>
        </div>
      </n-space>
    </n-card>

    <n-card size="small" :title="`Динамика расходов по дням · ${monthLabel}`">
      <n-empty v-if="loading" description="Загрузка..." />
      <n-empty
        v-else-if="dailyTotal === 0"
        description="Нет расходов за текущий месяц"
      />
      <div v-else class="chart-wrap">
        <Line :data="dailyChartData" :options="lineOptions" />
      </div>
    </n-card>

    <n-card size="small" :title="`Средний чек по категориям · ${monthLabel}`">
      <n-empty v-if="loading" description="Загрузка..." />
      <n-empty
        v-else-if="avgCheckRows.length === 0"
        description="Нет расходов за текущий месяц"
      />
      <template v-else>
        <div class="chart-wrap" :style="{ height: avgCheckHeight + 'px' }">
          <Bar :data="avgCheckChartData" :options="avgCheckBarOptions" />
        </div>

        <n-space vertical size="small" style="margin-top: 16px">
          <div class="row" v-for="row in avgCheckRows" :key="row.name">
            <n-text depth="2" class="row-left">
              {{ row.name }}
              <n-text depth="3" style="font-size: 12px">
                ({{ row.count }} {{ row.count === 1 ? "покупка" : "покупок" }})
              </n-text>
            </n-text>
            <n-text strong class="row-amount">
              {{ Math.round(row.avg).toLocaleString() }} ₸
            </n-text>
          </div>
        </n-space>
      </template>
    </n-card>
  </n-space>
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
  Legend,
} from "chart.js";
import { Doughnut, Bar, Line } from "vue-chartjs";
import { getLimits, getOperations } from "../api";
import { formatMonthYear, msToMMyyyy, shortWeekday } from "../utils";

ChartJS.register(
  ArcElement,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend,
);

const props = defineProps({ startDate: Number, endDate: Number });
const monthStart = computed(() => new Date(props.startDate));
const daysInMonth = computed(
  () => new Date(monthStart.value.getFullYear(), monthStart.value.getMonth() + 1, 0).getDate(),
);
const monthLabel = computed(() => {
  const label = formatMonthYear(msToMMyyyy(props.startDate));
  const e = new Date(props.endDate).getDate();
  return e === daysInMonth.value ? label : `${label} · по ${e}`;
});

// +5ч — компенсация сдвига часового пояса при toISOString(), чтобы не съехать на соседний день
function fmt(ms) {
  return new Date(ms + 5 * 60 * 60 * 1000).toISOString().split("T")[0];
}

const loading = ref(true);
const limits = ref([]);
const operations = ref([]);

async function load() {
  loading.value = true;
  try {
    [limits.value, operations.value] = await Promise.all([
      getLimits(fmt(props.startDate), fmt(props.endDate)),
      getOperations(fmt(props.startDate), fmt(props.endDate)),
    ]);
  } finally {
    loading.value = false;
  }
}
watch(() => [props.startDate, props.endDate], load, { immediate: true });

const colors = [
  "#63e2b7",
  "#70c0e8",
  "#f2c97d",
  "#e88080",
  "#a78bfa",
  "#f2a154",
  "#6fdbc4",
  "#f28fb1",
  "#8ecae6",
  "#c9cc3f",
];

const limitRows = computed(() =>
  [...limits.value]
    .filter((l) => l.totalSpent > 0)
    .sort((a, b) => b.totalSpent - a.totalSpent),
);

const chartData = computed(() => ({
  labels: limitRows.value.map((l) => l.name),
  datasets: [
    {
      data: limitRows.value.map((l) => l.totalSpent),
      backgroundColor: limitRows.value.map((_, i) => colors[i % colors.length]),
      borderWidth: 0,
    },
  ],
}));

// ---------- Перерасходы ----------

const zeroLimitFilterOptions = [
  { label: "Все планы", value: "all" },
  { label: "Только нулевые (без реальной суммы плана)", value: "zero" },
  { label: "Только ненулевые", value: "nonzero" },
];
const zeroLimitFilter = ref("all");

const overspentRows = computed(() =>
  [...limits.value]
    .filter((l) => l.totalSpent > l.amount)
    .filter((l) => {
      if (zeroLimitFilter.value === "zero") return l.amount <= 1;
      if (zeroLimitFilter.value === "nonzero") return l.amount > 1;
      return true;
    })
    .map((l) => ({
      ...l,
      overAmount: l.totalSpent - l.amount,
      // amount <= 1 обычно означает "без реальной суммы плана, просто трекаю траты" — процент в этом случае бессмысленный
      percent: l.amount > 1 ? Math.round((l.totalSpent / l.amount) * 100) : null,
    }))
    .sort((a, b) => b.overAmount - a.overAmount),
);

const topExpenses = computed(() =>
  operations.value
    .filter((op) => op.type === "expense")
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 10),
);

const doughnutOptions = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => ` ${ctx.label}: ${Number(ctx.raw).toLocaleString()} ₸`,
      },
    },
  },
};

// ---------- Динамика расходов по дням ----------

const dailySums = computed(() => {
  const sums = new Array(daysInMonth.value).fill(0);
  operations.value
    .filter((op) => op.type === "expense")
    .forEach((op) => {
      const day = new Date(op.date).getDate();
      if (day >= 1 && day <= daysInMonth.value) sums[day - 1] += op.amount;
    });
  return sums;
});

const dailyTotal = computed(() => dailySums.value.reduce((a, b) => a + b, 0));

const dailyLabels = computed(() =>
  dailySums.value.map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), i + 1);
    return [String(i + 1), shortWeekday(d)];
  }),
);

const dailyChartData = computed(() => ({
  labels: dailyLabels.value,
  datasets: [
    {
      label: "Расходы",
      data: dailySums.value,
      borderColor: "#e88080",
      backgroundColor: "rgba(232, 128, 128, 0.15)",
      fill: true,
      tension: 0.3,
      pointRadius: 2,
    },
  ],
}));

const lineOptions = {
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { ticks: { autoSkip: true, maxRotation: 0, font: { size: 10 } } },
    y: { ticks: { callback: (v) => Number(v).toLocaleString() } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => ` ${Number(ctx.raw).toLocaleString()} ₸`,
      },
    },
  },
};

// ---------- Средний чек по категориям ----------

const avgCheckRows = computed(() => {
  const map = {};
  operations.value
    .filter((op) => op.type === "expense")
    .forEach((op) => {
      const key = op.limitName || "Без плана";
      if (!map[key]) map[key] = { name: key, total: 0, count: 0 };
      map[key].total += op.amount;
      map[key].count += 1;
    });
  return Object.values(map)
    .map((r) => ({ ...r, avg: r.total / r.count }))
    .sort((a, b) => b.avg - a.avg);
});

const avgCheckHeight = computed(() => Math.max(160, avgCheckRows.value.length * 36));

const avgCheckChartData = computed(() => ({
  labels: avgCheckRows.value.map((r) => r.name),
  datasets: [
    {
      data: avgCheckRows.value.map((r) => Math.round(r.avg)),
      backgroundColor: avgCheckRows.value.map((_, i) => colors[i % colors.length]),
      borderRadius: 4,
    },
  ],
}));

const avgCheckBarOptions = {
  indexAxis: "y",
  responsive: true,
  maintainAspectRatio: false,
  scales: {
    x: { ticks: { callback: (v) => Number(v).toLocaleString() } },
  },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label: (ctx) => ` ${Number(ctx.raw).toLocaleString()} ₸`,
      },
    },
  },
};
</script>

<style scoped>
.chart-wrap {
  height: 240px;
  position: relative;
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  display: inline-block;
}

.row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.row-left {
  min-width: 0;
}
.row-amount {
  white-space: nowrap;
  flex-shrink: 0;
}

.expense-row {
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.12);
}
.expense-row-top {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.expense-rank {
  flex-shrink: 0;
  min-width: 18px;
}
.expense-name {
  min-width: 0;
}
.expense-row-bottom {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 8px;
  margin-top: 2px;
  padding-left: 24px;
}
</style>
