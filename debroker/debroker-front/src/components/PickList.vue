<template>
  <div class="pick">
    <!-- Поиск появляется только для длинных списков и не получает фокус сам —
         клавиатура на телефоне не закрывает варианты -->
    <div v-if="items.length > searchFrom" class="pick-search">
      <Ic name="search" :size="16" />
      <input v-model="query" type="search" :placeholder="searchPlaceholder" enterkeyhint="done" />
      <button v-if="query" type="button" class="clear" @click="query = ''">
        <Ic name="close" :size="14" />
      </button>
    </div>

    <div class="chips" :class="{ scroll: items.length > searchFrom }">
      <button
        v-for="it in shown"
        :key="it.value"
        type="button"
        class="chip"
        :class="{ on: it.value === modelValue }"
        @click="$emit('update:modelValue', it.value)"
      >
        <span class="chip-label">{{ it.label }}</span>
        <small v-if="it.sub" class="chip-sub">{{ it.sub }}</small>
      </button>

      <template v-if="allowCreate">
        <button v-if="!creating" type="button" class="chip add" @click="startCreate">
          <Ic name="plus" :size="14" /> {{ createLabel }}
        </button>
      </template>
      <div v-if="!shown.length && !creating" class="none">
        {{ query ? "Ничего не найдено" : emptyText }}
      </div>
    </div>

    <div v-if="creating" class="create">
      <input
        ref="createInput"
        v-model="newName"
        :placeholder="createPlaceholder"
        enterkeyhint="done"
        maxlength="50"
        @keydown.enter.prevent="submitCreate"
      />
      <button type="button" class="ok" :disabled="!newName.trim()" @click="submitCreate">
        <Ic name="check" :size="18" />
      </button>
      <button type="button" class="cancel" @click="creating = false">
        <Ic name="close" :size="16" />
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, nextTick, watch } from "vue";

const props = defineProps({
  modelValue: [Number, String, null],
  items: { type: Array, default: () => [] }, // [{ value, label, sub? }]
  allowCreate: Boolean,
  createLabel: { type: String, default: "Новый" },
  createPlaceholder: { type: String, default: "Название" },
  searchPlaceholder: { type: String, default: "Найти" },
  emptyText: { type: String, default: "Список пуст" },
  searchFrom: { type: Number, default: 12 },
});
const emit = defineEmits(["update:modelValue", "create"]);

const query = ref("");
const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е").trim();
const shown = computed(() => {
  const q = norm(query.value);
  const list = q ? props.items.filter((i) => norm(i.label).includes(q)) : props.items;
  // выбранный — всегда виден
  const sel = props.items.find((i) => i.value === props.modelValue);
  return sel && !list.includes(sel) ? [sel, ...list] : list;
});

const creating = ref(false);
const newName = ref("");
const createInput = ref(null);
function startCreate() {
  creating.value = true;
  newName.value = query.value;
  nextTick(() => createInput.value?.focus());
}
function submitCreate() {
  const n = newName.value.trim();
  if (!n) return;
  emit("create", n);
  creating.value = false;
  newName.value = "";
  query.value = "";
}
watch(
  () => props.items,
  () => (creating.value = false),
);
</script>

<style scoped>
.pick {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.pick-search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--field);
  color: var(--muted);
}
.pick-search input,
.create input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  font-size: 16px; /* меньше 16px — iOS зумит страницу */
  color: var(--ink);
}
.pick-search input::-webkit-search-cancel-button {
  display: none;
}
.clear {
  border: 0;
  background: none;
  color: var(--muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chips.scroll {
  max-height: 212px;
  overflow-y: auto;
  padding: 2px 2px 18px;
  margin: -2px;
  /* мягкий край снизу — видно, что список прокручивается */
  -webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 26px), transparent);
  mask-image: linear-gradient(to bottom, #000 calc(100% - 26px), transparent);
}
.chip {
  display: inline-flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  min-height: 38px;
  max-width: 100%;
  padding: 6px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
}
.chip:hover {
  border-color: var(--ink);
}
.chip.on {
  background: var(--ink);
  border-color: var(--ink);
  color: #fff;
}
.chip-label {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.chip-sub {
  font-size: 11px;
  font-weight: 600;
  opacity: 0.65;
  white-space: nowrap;
}
.chip.add {
  flex-direction: row;
  align-items: center;
  gap: 4px;
  border-style: dashed;
  border-color: var(--line-strong);
  color: var(--muted);
  background: transparent;
}
.none {
  padding: 8px 2px;
  font-size: 13px;
  color: var(--muted);
}
.create {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 4px 0 12px;
  border: 1px solid var(--ink);
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 0 0 3px rgba(17, 18, 22, 0.08);
}
.create button {
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border: 0;
  border-radius: 10px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.create .ok {
  background: var(--ink);
  color: #fff;
}
.create .ok:disabled {
  opacity: 0.35;
}
.create .cancel {
  background: var(--field);
  color: var(--muted);
}
</style>
