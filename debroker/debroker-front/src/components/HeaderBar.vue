<template>
  <header class="hdr">
    <div class="top">
      <h1>{{ title }}</h1>
      <div class="actions">
        <button class="icon-btn" title="Обновить" :disabled="loading" @click="$emit('updateAll')">
          <Ic name="refresh" :size="18" :class="{ spin: loading }" />
        </button>
        <button class="avatar" :title="username" @click="confirmLogout">
          {{ initial }}
        </button>
      </div>
    </div>

    <!-- Период: стрелки по краям, название месяца по центру — не зависит от длины подписи -->
    <div v-if="showPeriod" class="period">
      <button class="arr" title="Предыдущий месяц" @click="$emit('shift', -1)">
        <Ic name="chevronLeft" :size="18" />
      </button>
      <button class="plabel" @click="$emit('changeDates')">
        <b>{{ monthName }}</b>
        <small>
          <Ic name="calendar" :size="12" />
          {{ rangeText }}
        </small>
      </button>
      <button class="arr" title="Следующий месяц" @click="$emit('shift', 1)">
        <Ic name="chevronRight" :size="18" />
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed } from "vue";
import { confirm } from "../confirm";

const emit = defineEmits(["changeDates", "shift", "setIsAuth", "updateAll"]);
const props = defineProps({
  startDate: Number,
  endDate: Number,
  loading: Boolean,
  title: { type: String, default: "Финансы" },
  showPeriod: { type: Boolean, default: true },
});

const username = localStorage.getItem("username") || "";
const initial = (username[0] || "?").toUpperCase();

const MONTHS = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
const GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

const monthName = computed(() => {
  const s = new Date(props.startDate);
  return `${MONTHS[s.getMonth()]} ${s.getFullYear()}`;
});
const rangeText = computed(() => {
  const s = new Date(props.startDate);
  const e = new Date(props.endDate);
  const last = new Date(s.getFullYear(), s.getMonth() + 1, 0).getDate();
  return e.getDate() === last ? "весь месяц" : `1 – ${e.getDate()} ${GEN[s.getMonth()]}`;
});

async function confirmLogout() {
  const ok = await confirm({
    title: "Выйти из аккаунта?",
    text: `Вы вошли как ${username}`,
    ok: "Выйти",
    tone: "neutral",
    icon: "logout",
  });
  if (ok) {
    emit("setIsAuth", false);
    localStorage.clear();
  }
}
</script>

<style scoped>
.hdr {
  padding: 16px 0 14px;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 40px;
}
h1 {
  margin: 0;
  min-width: 0;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.03em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}
button {
  font-family: inherit;
  cursor: pointer;
  color: var(--ink);
}
.icon-btn,
.avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: grid;
  place-items: center;
}
.icon-btn {
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow);
}
.icon-btn:hover {
  border-color: var(--ink);
}
.icon-btn:disabled {
  cursor: progress;
  opacity: 0.7;
}
.avatar {
  border: 0;
  background: var(--ink);
  color: #fff;
  font-weight: 800;
  font-size: 15px;
}

.period {
  display: grid;
  grid-template-columns: 48px minmax(0, 1fr) 48px;
  align-items: stretch;
  height: 56px;
  margin-top: 14px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.period button {
  border: 0;
  background: transparent;
}
.arr {
  display: grid;
  place-items: center;
  color: var(--muted);
}
.arr:first-child {
  border-right: 1px solid var(--line-soft) !important;
}
.arr:last-child {
  border-left: 1px solid var(--line-soft) !important;
}
.arr:hover,
.plabel:hover {
  background: var(--field) !important;
  color: var(--ink);
}
.plabel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  padding: 0 8px;
}
.plabel b {
  font-size: 16px;
  font-weight: 800;
  letter-spacing: -0.01em;
  white-space: nowrap;
}
.plabel small {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}
.spin {
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
