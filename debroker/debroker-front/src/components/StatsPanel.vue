<template>
  <section class="stats">
    <div class="label">Баланс на конец периода</div>
    <div class="balance num">{{ fmtMoney(balance) }}</div>

    <div class="row">
      <div class="cell">
        <span><i class="dot pos"></i>Доходы</span>
        <b class="num">+{{ fmtWhole(totals.totalIncome) }}</b>
      </div>
      <div class="cell">
        <span><i class="dot neg"></i>Расходы</span>
        <b class="num">−{{ fmtWhole(totals.totalExpense) }}</b>
      </div>
      <div class="cell">
        <span><i class="dot info"></i>Поступления</span>
        <b class="num">+{{ fmtWhole(totals.totalInflow) }}</b>
      </div>
    </div>

    <div v-if="totals.debtOwe || totals.debtOwed" class="debts">
      <div v-if="totals.debtOwe" class="debt-chip">
        Я должен <b class="num">{{ fmtMoney(totals.debtOwe) }}</b>
      </div>
      <div v-if="totals.debtOwed" class="debt-chip">
        Мне должны <b class="num">{{ fmtMoney(totals.debtOwed) }}</b>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from "vue";
import { fmtMoney } from "../utils";

const fmtWhole = (n) => Math.round(n || 0).toLocaleString("ru-RU") + " ₸";

const props = defineProps({
  totals: {
    type: Object,
    default: () => ({
      totalIncome: 0,
      totalInflow: 0,
      totalExpense: 0,
      totalOpenings: 0,
      totalDebt: 0,
      debtOwe: 0,
      debtOwed: 0,
    }),
  },
});

// totalDebt — движение денег по долгам за период (займы минус погашения),
// totalAdjust — ручные корректировки остатков счетов внутри периода
const balance = computed(
  () =>
    props.totals.totalOpenings +
    props.totals.totalIncome +
    (props.totals.totalInflow || 0) -
    props.totals.totalExpense +
    props.totals.totalDebt +
    (props.totals.totalAdjust || 0),
);
</script>

<style scoped>
.stats {
  position: relative;
  overflow: hidden;
  padding: 20px 20px 18px;
  border-radius: 24px;
  color: #fff;
  background: linear-gradient(140deg, #2a2c34 0%, #111216 60%);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.14),
    0 18px 34px -16px rgba(0, 0, 0, 0.6);
}
.stats::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(120% 80% at 100% 0%, rgba(255, 255, 255, 0.1), transparent 55%);
}
.stats > * {
  position: relative;
}
.label {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.72);
  font-weight: 600;
}
.balance {
  font-size: 38px;
  line-height: 1.1;
  font-weight: 800;
  letter-spacing: -0.04em;
  margin: 6px 0 18px;
}
.row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.cell {
  padding: 10px 10px 9px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  min-width: 0;
}
.cell span {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.72);
  margin-bottom: 3px;
  white-space: nowrap;
}
.cell b {
  display: block;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
}
.dot.pos {
  background: #4ade80;
}
.dot.neg {
  background: #f87171;
}
.dot.info {
  background: #7aa7ff;
}
.debts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
.debt-chip {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.75);
  padding: 6px 10px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
}
.debt-chip b {
  color: #fff;
  margin-left: 4px;
}
</style>
