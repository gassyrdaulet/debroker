<template>
  <section>
    <div class="sec-head">
      <h3>Счета</h3>
      <div class="sec-actions">
        <button
          class="ghost-btn"
          title="Вид"
          @click="viewMode = viewMode === 'list' ? 'scroll' : 'list'"
        >
          <Ic :name="viewMode === 'scroll' ? 'list' : 'grid'" :size="18" />
        </button>
        <button class="ghost-btn dark" title="Добавить счёт" @click="setModalOpen(null)">
          <Ic name="plus" :size="20" />
        </button>
      </div>
    </div>

    <template v-if="viewMode === 'list'">
      <div v-if="!accounts.length" class="empty panel">Нет счетов</div>
      <div v-else class="panel list-panel">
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
            v-for="acc in sortedAccounts"
            :key="acc.id"
            class="acc-row"
            @click="setModalOpen(acc)"
          >
            <span class="dot" :style="{ background: accountTheme(acc)[0] }"></span>
            <div class="acc-row-main">
              <div class="acc-row-name">{{ acc.name }}<span v-if="acc.isArchived" class="arch">архив</span></div>
              <div class="acc-row-sub">на начало месяца {{ fmtMoney(acc.opening) }}</div>
            </div>
            <div class="num acc-row-bal">{{ fmtMoney(acc.opening + acc.balanceDiff) }}</div>
          </div>
        </div>
      </div>
    </template>

    <div v-else class="cards">
      <button
        v-for="acc in accounts"
        :key="acc.id"
        class="bank-card"
        :style="cardStyle(acc)"
        @click="setModalOpen(acc)"
      >
        <div class="bc-top">
          <span class="bc-name">{{ acc.name }}<span v-if="acc.isArchived" class="arch">архив</span></span>
          <svg
            class="bc-nfc"
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          >
            <path d="M8 6c3 3.5 3 8.5 0 12" />
            <path d="M12 3.5c4.5 5 4.5 12 0 17" />
            <path d="M16 1c6 6.5 6 15.5 0 22" />
          </svg>
        </div>

        <div class="bc-chip"></div>

        <div class="bc-bottom">
          <div>
            <div class="bc-label">Баланс</div>
            <div class="bc-balance num">{{ fmtMoney(acc.opening + acc.balanceDiff) }}</div>
          </div>
          <div class="bc-exp">
            <div class="bc-label">За период</div>
            <div class="num">{{ fmtDelta(acc.balanceDiff) }}</div>
          </div>
        </div>
      </button>

      <button class="bank-card add-card" @click="setModalOpen(null)">
        <Ic name="plus" :size="26" />
        <span>Новый счёт</span>
      </button>
    </div>
  </section>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { accountTheme, fmtMoney } from "../utils";

const emit = defineEmits(["setModalOpen"]);

const fmtDelta = (n) => {
  if (Math.abs(n) < 0.005) return "0 ₸";
  return (n > 0 ? "+" : "−") + fmtMoney(Math.abs(n));
};

const props = defineProps({
  accounts: {
    type: Array,
    default: () => [],
  },
});

function setModalOpen(account) {
  emit("setModalOpen", account);
}

function cardStyle(acc) {
  const [c1, c2] = accountTheme(acc);
  return { "--c1": c1, "--c2": c2 };
}

const VIEW_MODE_KEY = "accountsViewMode";
const viewMode = ref(localStorage.getItem(VIEW_MODE_KEY) || "scroll");
watch(viewMode, (v) => localStorage.setItem(VIEW_MODE_KEY, v));

const sortField = ref("balance");
const sortOrder = ref("desc");

const sortFields = [
  { label: "Баланс", value: "balance" },
  { label: "Название", value: "name" },
];

const sortedAccounts = computed(() => {
  const data = [...props.accounts];

  data.sort((a, b) => {
    let res = 0;

    if (sortField.value === "name") {
      res = a.name.localeCompare(b.name);
    } else {
      res = a.opening + a.balanceDiff - (b.opening + b.balanceDiff);
    }

    return sortOrder.value === "asc" ? res : -res;
  });

  return data;
});
</script>

<style scoped>
.arch {
  display: inline-block;
  margin-left: 8px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(127, 127, 127, 0.22);
  font-size: 11px;
  font-weight: 700;
  vertical-align: 2px;
}
.cards {
  display: flex;
  gap: 14px;
  overflow-x: auto;
  margin: 0 -16px;
  padding: 6px 16px 26px;
  scrollbar-width: none;
}
.cards::-webkit-scrollbar {
  display: none;
}

/* ---- Банковская карточка ---- */
.bank-card {
  position: relative;
  flex: 0 0 276px;
  height: 174px;
  padding: 16px 18px;
  border: 0;
  border-radius: 18px;
  color: #fff;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: linear-gradient(135deg, var(--c1), var(--c2));
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.35),
    inset 0 -1px 0 rgba(0, 0, 0, 0.3),
    0 1px 2px rgba(0, 0, 0, 0.2),
    0 14px 26px -10px rgba(0, 0, 0, 0.5);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.bank-card:hover {
  transform: translateY(-3px);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.35),
    inset 0 -1px 0 rgba(0, 0, 0, 0.3),
    0 2px 3px rgba(0, 0, 0, 0.2),
    0 20px 32px -10px rgba(0, 0, 0, 0.55);
}
.bank-card:active {
  transform: translateY(0) scale(0.99);
}
/* блик пластика */
.bank-card::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(115deg, rgba(255, 255, 255, 0.26) 0%, rgba(255, 255, 255, 0.05) 36%, transparent 38%),
    radial-gradient(120% 90% at 0% 0%, rgba(255, 255, 255, 0.2), transparent 55%);
}
/* мелкая фактура */
.bank-card::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  mix-blend-mode: overlay;
  background: repeating-linear-gradient(
    135deg,
    rgba(255, 255, 255, 0.05) 0 1px,
    transparent 1px 3px
  );
}
.bank-card > * {
  position: relative;
  z-index: 1;
}
.bc-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}
.bc-name {
  font-weight: 600;
  font-size: 15px;
  letter-spacing: 0.01em;
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.35);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-nfc {
  flex-shrink: 0;
  opacity: 0.85;
}
.bc-chip {
  position: relative;
  width: 40px;
  height: 30px;
  border-radius: 6px;
  background: linear-gradient(135deg, #f4e4ae, #c9a54f 55%, #ead48c);
  box-shadow:
    inset 0 0 0 1px rgba(0, 0, 0, 0.28),
    inset 0 1px 0 rgba(255, 255, 255, 0.65);
}
.bc-chip::before {
  content: "";
  position: absolute;
  inset: 6px 5px;
  border: 1px solid rgba(0, 0, 0, 0.28);
  border-radius: 3px;
  background: linear-gradient(
    90deg,
    transparent 33%,
    rgba(0, 0, 0, 0.25) 33% 34%,
    transparent 34% 66%,
    rgba(0, 0, 0, 0.25) 66% 67%,
    transparent 67%
  );
}
.bc-bottom {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 10px;
}
.bc-label {
  font-size: 10px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.75;
}
.bc-balance {
  font-size: 22px;
  font-weight: 600;
  letter-spacing: -0.01em;
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.35), 0 -1px 0 rgba(255, 255, 255, 0.12);
}
.bc-exp {
  text-align: right;
  font-size: 13px;
  font-weight: 500;
}
.add-card {
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--ink-2);
  background: rgba(255, 255, 255, 0.5);
  border: 1.5px dashed var(--line-strong);
  box-shadow: none;
  font-size: 13px;
  font-weight: 600;
}
.add-card::before,
.add-card::after {
  display: none;
}
.add-card:hover {
  color: var(--ink);
  border-color: var(--ink);
  box-shadow: none;
}

/* ---- Список ---- */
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
.list-panel {
  padding-bottom: 4px;
}
.acc-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--line-soft);
  cursor: pointer;
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}
.acc-row-main {
  flex: 1;
  min-width: 0;
}
.acc-row-name {
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.acc-row-sub {
  font-size: 12px;
  color: var(--muted);
}
.acc-row-bal {
  font-weight: 800;
}
.empty {
  padding: 24px 0;
  color: var(--muted);
  text-align: center;
}
</style>
