<template>
  <div class="mg">
    <div class="mg-year">
      <button type="button" class="mg-nav" @click="year--">‹</button>
      <b>{{ year }}</b>
      <button type="button" class="mg-nav" @click="year++">›</button>
    </div>
    <div class="mg-months">
      <button
        v-for="(m, i) in names"
        :key="i"
        type="button"
        class="mg-m"
        :class="{ on: isOn(i), now: isNow(i) }"
        @click="pick(i)"
      >
        {{ m }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from "vue";

const props = defineProps({ modelValue: Number });
const emit = defineEmits(["update:modelValue"]);
const names = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];
const sel = () => new Date(props.modelValue || Date.now());
const year = ref(sel().getFullYear());
watch(() => props.modelValue, () => (year.value = sel().getFullYear()));

const isOn = (i) => sel().getFullYear() === year.value && sel().getMonth() === i;
const isNow = (i) => {
  const n = new Date();
  return n.getFullYear() === year.value && n.getMonth() === i;
};
const pick = (i) => emit("update:modelValue", new Date(year.value, i, 1).valueOf());
</script>

<style scoped>
.mg-year {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.mg-nav {
  width: 34px;
  height: 34px;
  border: 0;
  border-radius: 10px;
  background: var(--field);
  font-size: 18px;
  cursor: pointer;
  color: var(--ink);
}
.mg-months {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.mg-m {
  height: 42px;
  border: 1px solid transparent;
  border-radius: 12px;
  background: var(--field);
  font: inherit;
  font-weight: 600;
  color: var(--ink);
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.mg-m.now {
  border-color: var(--line-strong);
}
.mg-m.on {
  background: var(--ink);
  color: #fff;
}
</style>
