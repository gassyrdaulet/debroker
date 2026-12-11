<template>
  <label class="money" :class="[size, { focused, disabled, big }]">
    <input
      ref="el"
      :value="text"
      type="text"
      :inputmode="allowNegative ? 'text' : 'decimal'"
      autocomplete="off"
      :placeholder="placeholder"
      :disabled="disabled"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      @keydown.enter="el?.blur()"
    />
    <span v-if="suffix" class="suffix">{{ suffix }}</span>
  </label>
</template>

<script setup>
import { ref, watch } from "vue";

// Поле суммы: дробная часть через точку или запятую, разряды пробелами.
const props = defineProps({
  value: { type: Number, default: null },
  placeholder: { type: String, default: "0" },
  suffix: { type: String, default: "₸" },
  max: { type: Number, default: null },
  size: { type: String, default: "medium" },
  big: Boolean,
  allowNegative: Boolean,
  disabled: Boolean,
});
const emit = defineEmits(["update:value"]);

const el = ref(null);
const focused = ref(false);
const text = ref("");

const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
function format(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "";
  const [i, d] = String(Math.round(n * 100) / 100).split(".");
  return (i.startsWith("-") ? "−" + group(i.slice(1)) : group(i)) + (d ? "," + d : "");
}

// Оставляем цифры и один разделитель, не больше двух знаков после него
function clean(raw) {
  let s = String(raw).replace(/\s/g, "").replace(/\./g, ",").replace(/−/g, "-");
  const neg = props.allowNegative && s.startsWith("-");
  s = s.replace(/[^\d,]/g, "");
  const i = s.indexOf(",");
  if (i !== -1) s = s.slice(0, i + 1) + s.slice(i + 1).replace(/,/g, "").slice(0, 2);
  s = s.replace(/^0+(?=\d)/, "");
  return (neg ? "-" : "") + s;
}

function parse(s) {
  if (!s || s === "," || s === "-" || s === "-,") return null;
  const n = parseFloat(s.replace(",", "."));
  return Number.isNaN(n) ? null : n;
}

watch(
  () => props.value,
  (v) => {
    if (parse(clean(text.value)) !== v) text.value = format(v);
  },
  { immediate: true },
);

function onInput(e) {
  const input = e.target;
  const raw = input.value;
  const caretDigits = raw.slice(0, input.selectionStart ?? raw.length).replace(/[^\d,.\-−]/g, "").length;
  const s = clean(raw);
  const neg = s.startsWith("-");
  const [i, d] = (neg ? s.slice(1) : s).split(",");
  const shown = (neg ? "−" : "") + group(i || "") + (s.includes(",") ? "," + (d ?? "") : "");
  text.value = shown;
  input.value = shown;
  // ставим курсор после того же количества значащих символов
  let pos = 0;
  let seen = 0;
  while (pos < shown.length && seen < caretDigits) {
    if (/[\d,−]/.test(shown[pos])) seen++;
    pos++;
  }
  input.setSelectionRange(pos, pos);
  const n = parse(s);
  emit("update:value", n);
}

function onFocus() {
  focused.value = true;
}
function onBlur() {
  focused.value = false;
  let n = parse(clean(text.value));
  if (n !== null && props.max !== null && n > props.max) {
    n = props.max;
    emit("update:value", n);
  }
  text.value = format(n);
}

defineExpose({ focus: () => el.value?.focus() });
</script>

<style scoped>
.money {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 0 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--field);
  cursor: text;
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
}
.money.small {
  height: 36px;
  padding: 0 10px;
  border-radius: 10px;
}
.money.focused {
  background: var(--surface);
  border-color: var(--ink);
  box-shadow: 0 0 0 3px rgba(17, 18, 22, 0.08);
}
.money.disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
input {
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  font-size: 16px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}
.money.big input {
  font-size: 18px;
  font-weight: 800;
}
input::placeholder {
  color: var(--placeholder, #a3a49f);
  font-weight: 500;
}
.suffix {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--muted);
}
</style>
