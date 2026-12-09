<template>
  <div class="dt">
    <div class="dt-row">
      <input class="dt-input" type="date" :value="datePart" @change="onDate" />
      <input class="dt-input dt-time" type="time" :value="timePart" @change="onTime" />
    </div>
    <div class="dt-chips">
      <button type="button" :class="{ on: dayOffset === 0 }" @click="setDay(0)">Сегодня</button>
      <button type="button" :class="{ on: dayOffset === -1 }" @click="setDay(-1)">Вчера</button>
      <button type="button" @click="setNow">Сейчас</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({ modelValue: Number });
const emit = defineEmits(["update:modelValue"]);
const p = (n) => String(n).padStart(2, "0");
const cur = () => new Date(props.modelValue || Date.now());

const datePart = computed(() => {
  const d = cur();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
});
const timePart = computed(() => {
  const d = cur();
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
});
const dayOffset = computed(() => {
  const d = cur();
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const n = new Date();
  const b = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  return Math.round((a - b) / 86400000);
});

function onDate(e) {
  if (!e.target.value) return;
  const [y, m, day] = e.target.value.split("-").map(Number);
  const d = cur();
  d.setFullYear(y, m - 1, day);
  emit("update:modelValue", d.valueOf());
}
function onTime(e) {
  if (!e.target.value) return;
  const [h, min] = e.target.value.split(":").map(Number);
  const d = cur();
  d.setHours(h, min, 0, 0);
  emit("update:modelValue", d.valueOf());
}
function setDay(offset) {
  const d = cur();
  const n = new Date();
  n.setDate(n.getDate() + offset);
  d.setFullYear(n.getFullYear(), n.getMonth(), n.getDate());
  emit("update:modelValue", d.valueOf());
}
const setNow = () => emit("update:modelValue", Date.now());
</script>

<style scoped>
.dt {
  min-width: 0;
}
.dt-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 110px);
  gap: 8px;
}
/* На iOS/Android у date/time-полей своя минимальная ширина, из-за которой
   они вылезали за модалку: сбрасываем appearance и min-width */
.dt-input {
  -webkit-appearance: none;
  appearance: none;
  display: block;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  height: 46px;
  /* iOS рисует значение сверху и игнорирует вертикальный padding:
     центрируем через line-height (46 - 2px рамки) */
  line-height: 44px;
  margin: 0;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--field);
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  box-sizing: border-box;
  text-align: center;
}
/* У Safari свои отступы у значения даты — обнуляем и центрируем */
.dt-input::-webkit-date-and-time-value {
  margin: 0;
  width: 100%;
  text-align: center;
  line-height: 44px;
}
.dt-input::-webkit-datetime-edit {
  display: inline-block;
  padding: 0;
  line-height: 44px;
}
.dt-input::-webkit-calendar-picker-indicator {
  opacity: 0.6;
  cursor: pointer;
}
.dt-input:hover {
  border-color: var(--line-strong);
}
.dt-input:focus {
  outline: none;
  border-color: var(--ink);
  background: #fff;
  box-shadow: 0 0 0 3px rgba(17, 18, 22, 0.08);
}
.dt-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.dt-chips button {
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 99px;
  background: var(--surface);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}
.dt-chips button:hover {
  border-color: var(--ink);
}
.dt-chips button.on {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
}
</style>
