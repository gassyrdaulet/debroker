<template>
  <section class="stats">
    <div class="label">Баланс</div>
    <div class="balance num">{{ fmtMoney(balance) }}</div>

    <div class="row">
      <div>
        <span>Доходы</span>
        <b class="num pos">+{{ fmtMoney(totals.totalIncome) }}</b>
      </div>
      <div>
        <span>Расходы</span>
        <b class="num">−{{ fmtMoney(totals.totalExpense) }}</b>
      </div>
      <div>
        <span>Долг</span>
        <b class="num">{{ fmtMoney(totals.totalDebt) }}</b>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from "vue";
import { fmtMoney } from "../utils";

const props = defineProps({
  totals: {
    type: Object,
    default: () => ({
      totalIncome: 0,
      totalExpense: 0,
      totalOpenings: 0,
      totalDebt: 0,
    }),
  },
});

const balance = computed(
  () =>
    props.totals.totalOpenings +
    props.totals.totalIncome -
    props.totals.totalExpense +
    props.totals.totalDebt,
);
</script>

<style scoped>
.stats {
  padding: 8px 0 4px;
}
.label {
  font-size: 13px;
  color: var(--muted);
  font-weight: 500;
}
.balance {
  font-size: 40px;
  line-height: 1.1;
  font-weight: 700;
  letter-spacing: -0.04em;
  margin: 4px 0 16px;
}
.row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border-top: 1px solid var(--line);
  padding-top: 12px;
  gap: 8px;
}
.row span {
  display: block;
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 2px;
}
.row b {
  font-size: 14px;
  font-weight: 600;
}
.pos {
  color: var(--pos);
}
</style>
