<template>
  <header class="hdr">
    <div class="brand">Финансы</div>

    <div class="hdr-actions">
      <div class="period">
        <button class="arr" title="Предыдущий месяц" @click="$emit('shift', -1)">‹</button>
        <button class="plabel" @click="$emit('changeDates')">{{ label }}</button>
        <button class="arr" title="Следующий месяц" @click="$emit('shift', 1)">›</button>
      </div>
      <button class="icon-btn" title="Обновить" :disabled="loading" @click="$emit('updateAll')">
        <Ic name="refresh" :size="18" :class="{ spin: loading }" />
      </button>
      <button class="avatar" :title="username" @click="confirmLogout">
        {{ initial }}
      </button>
    </div>
  </header>
</template>

<script setup>
import { computed } from "vue";
import { confirm } from "../confirm";

const emit = defineEmits(["changeDates", "shift", "setIsAuth", "updateAll"]);
const props = defineProps(["startDate", "endDate", "loading"]);

const username = localStorage.getItem("username") || "";
const initial = (username[0] || "?").toUpperCase();

const label = computed(() => {
  const s = new Date(props.startDate);
  const e = new Date(props.endDate);
  const parts = new Intl.DateTimeFormat("ru-RU", {
    month: "long",
    year: "numeric",
  }).formatToParts(s);
  const part = (t) => parts.find((p) => p.type === t)?.value ?? "";
  const monthName = part("month");
  const name = `${monthName.charAt(0).toUpperCase()}${monthName.slice(1)} ${part("year")}`;
  const lastDay = new Date(s.getFullYear(), s.getMonth() + 1, 0).getDate();
  return e.getDate() === lastDay ? name : `${name} · по ${e.getDate()}`;
});

async function confirmLogout() {
  const ok = await confirm({
    title: "Выйти из аккаунта?",
    text: `Вы вошли как ${username}`,
    ok: "Выйти",
    tone: "neutral",
    icon: "logout",
  });
  if (ok) logout();
}

const logout = () => {
  emit("setIsAuth", false);
  localStorage.clear();
};
</script>

<style scoped>
.hdr {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 0 14px;
}
.brand {
  font-size: 21px;
  font-weight: 800;
  letter-spacing: -0.03em;
}
.hdr-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
button {
  font-family: inherit;
  cursor: pointer;
  color: var(--ink);
}
.period {
  display: flex;
  align-items: center;
  height: 38px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.period button {
  border: 0;
  background: transparent;
  height: 100%;
}
.arr {
  width: 28px;
  font-size: 18px;
  line-height: 1;
}
.arr:hover,
.plabel:hover {
  background: rgba(22, 23, 27, 0.06) !important;
}
.plabel {
  padding: 0 6px;
  font-size: 13px;
  font-weight: 800;
  white-space: nowrap;
}
.icon-btn {
  width: 38px;
  height: 38px;
  box-shadow: var(--shadow);
  display: grid;
  place-items: center;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
}
.avatar {
  width: 38px;
  height: 38px;
  border: 0;
  border-radius: 12px;
  background: var(--ink);
  color: #fff;
  font-weight: 700;
  font-size: 14px;
}
.period:hover,
.icon-btn:hover {
  border-color: var(--ink);
}
.spin {
  animation: spin 0.8s linear infinite;
}
.icon-btn:disabled {
  cursor: progress;
  opacity: 0.7;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
