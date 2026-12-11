<template>
  <n-modal v-model:show="show" :auto-focus="false">
    <n-card class="modal" title="Период" closable @close="show = false">
      <div class="form">
        <MonthGrid :modelValue="month" @update:modelValue="pickMonth" />

        <div class="fld">
          <span>Учитывать</span>
          <div class="seg">
            <button type="button" :class="{ on: whole }" @click="whole = true">Весь месяц</button>
            <button type="button" :class="{ on: !whole }" @click="whole = false">По число</button>
          </div>
        </div>

        <!-- Сетка дней вместо выпадающего списка: не обрезается модалкой -->
        <div v-if="!whole" class="days">
          <span v-for="w in WD" :key="w" class="wd">{{ w }}</span>
          <span v-for="n in offset" :key="'e' + n"></span>
          <button
            v-for="d in daysCount"
            :key="d"
            type="button"
            class="day"
            :class="{ on: d === day, in: d < day, today: isToday(d) }"
            @click="day = d"
          >
            {{ d }}
          </button>
        </div>

        <div class="summary">
          <Ic name="calendar" :size="16" />
          {{ summary }}
        </div>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button @click="show = false">Отмена</n-button>
          <n-button type="primary" @click="apply">Применить</n-button>
        </div>
      </template>
    </n-card>
  </n-modal>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import MonthGrid from "./MonthGrid.vue";

const props = defineProps({ show: Boolean, startDate: Number, endDate: Number });
const emit = defineEmits(["update:show", "apply"]);

const show = ref(props.show);
watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));

const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const month = ref(props.startDate);
const day = ref(1);
const whole = ref(true);

const daysIn = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};
const daysCount = computed(() => daysIn(month.value));
// пустые клетки до 1-го числа (неделя с понедельника)
const offset = computed(() => (new Date(month.value).getDay() + 6) % 7);

// при открытии — текущий период
watch(
  () => props.show,
  (v) => {
    if (!v) return;
    month.value = props.startDate;
    const e = new Date(props.endDate).getDate();
    whole.value = e === daysIn(props.startDate);
    day.value = e;
  },
  { immediate: true },
);

function pickMonth(v) {
  month.value = v;
  if (day.value > daysCount.value) day.value = daysCount.value;
}
watch(whole, (w) => {
  if (w) return;
  // «по число» в текущем месяце — по умолчанию сегодня
  const now = new Date();
  const m = new Date(month.value);
  if (now.getFullYear() === m.getFullYear() && now.getMonth() === m.getMonth()) day.value = now.getDate();
  else if (day.value >= daysCount.value) day.value = 15;
});

function isToday(d) {
  const n = new Date();
  const m = new Date(month.value);
  return n.getFullYear() === m.getFullYear() && n.getMonth() === m.getMonth() && n.getDate() === d;
}

const GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const summary = computed(() => {
  const m = new Date(month.value);
  const last = whole.value ? daysCount.value : day.value;
  return last === 1
    ? `1 ${GEN[m.getMonth()]} ${m.getFullYear()}`
    : `1 – ${last} ${GEN[m.getMonth()]} ${m.getFullYear()}`;
});

function apply() {
  const m = new Date(month.value);
  const last = whole.value ? daysCount.value : day.value;
  emit(
    "apply",
    new Date(m.getFullYear(), m.getMonth(), 1).valueOf(),
    new Date(m.getFullYear(), m.getMonth(), last).valueOf(),
  );
  show.value = false;
}
</script>

<style scoped>
.seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: 13px;
  background: #e5e3dc;
}
.seg button {
  height: 38px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  font: inherit;
  font-weight: 700;
  font-size: 14px;
  color: var(--muted);
  cursor: pointer;
}
.seg button.on {
  background: #fff;
  color: var(--ink);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
.days {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 4px;
}
.wd {
  padding-bottom: 2px;
  text-align: center;
  font-size: 11px;
  font-weight: 700;
  color: var(--muted);
}
.day {
  aspect-ratio: 1;
  max-height: 44px;
  border: 0;
  border-radius: 10px;
  background: var(--field);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}
.day.in {
  background: #e3e1da;
}
.day.today {
  box-shadow: inset 0 0 0 1.5px var(--ink);
}
.day.on {
  background: var(--ink);
  color: #fff;
}
.summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--field);
  font-size: 13px;
  font-weight: 700;
}
</style>
