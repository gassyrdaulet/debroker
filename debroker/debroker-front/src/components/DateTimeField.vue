<template>
  <div class="dt">
    <input class="dt-input" type="datetime-local" :value="local" @input="onInput" />
    <div class="dt-chips">
      <button type="button" @click="setDay(0)">Сегодня</button>
      <button type="button" @click="setDay(-1)">Вчера</button>
      <button type="button" @click="setNow">Сейчас</button>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({ modelValue: Number });
const emit = defineEmits(["update:modelValue"]);
const p = (n) => String(n).padStart(2, "0");
const local = computed(() => {
  const d = new Date(props.modelValue || Date.now());
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
});
function onInput(e) {
  const t = new Date(e.target.value).valueOf();
  if (!Number.isNaN(t)) emit("update:modelValue", t);
}
function setDay(offset) {
  const d = new Date(props.modelValue || Date.now());
  const n = new Date();
  n.setDate(n.getDate() + offset);
  d.setFullYear(n.getFullYear(), n.getMonth(), n.getDate());
  emit("update:modelValue", d.valueOf());
}
const setNow = () => emit("update:modelValue", Date.now());
</script>

<style scoped>
.dt-input {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--field);
  font: inherit;
  color: var(--ink);
  box-sizing: border-box;
}
.dt-input:focus {
  outline: none;
  border-color: var(--ink);
  background: #fff;
}
.dt-chips {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}
.dt-chips button {
  padding: 5px 12px;
  border: 1px solid var(--line-strong);
  border-radius: 99px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink);
  cursor: pointer;
}
.dt-chips button:hover {
  border-color: var(--ink);
}
</style>
