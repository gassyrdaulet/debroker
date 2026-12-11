<template>
  <n-modal v-model:show="show">
    <n-card class="modal" :title="isIncome ? 'Источники дохода в месяце' : 'Категории в месяце'" closable @close="show = false">
      <div class="form">
        <!-- Новая запись справочника -->
        <div class="new">
          <div class="new-title">{{ isIncome ? "Новый источник" : "Новая категория" }}</div>
          <div class="new-row">
            <n-input v-model:value="newName" :placeholder="isIncome ? 'Например, Зарплата' : 'Например, Продукты'" maxlength="50" />
            <n-input-number
              v-model:value="newAmount"
              :show-button="false"
              :min="0"
              placeholder="План"
              class="new-amt"
            >
              <template #suffix>₸</template>
            </n-input-number>
          </div>
          <n-button block secondary :disabled="!newName.trim()" :loading="creating" @click="createNew">
            <template #icon><Ic name="plus" :size="16" /></template>
            Создать и добавить
          </n-button>
        </div>

        <div class="list-head">
          <b>Из справочника</b>
          <small v-if="candidates.length">отмечено {{ checkedCount }} из {{ candidates.length }}</small>
        </div>
        <div v-if="!candidates.length" class="none">
          {{ isIncome ? "Все источники уже добавлены" : "Все категории из справочника уже есть в этом месяце" }}
        </div>

        <div v-if="candidates.length > 8" class="search">
          <Ic name="search" :size="16" />
          <input v-model="query" type="search" placeholder="Найти" />
        </div>

        <div class="items">
          <label v-for="c in shown" :key="c.id" class="item" :class="{ on: sel[c.id] }">
            <n-checkbox v-model:checked="sel[c.id]" />
            <div class="item-main">
              <div class="item-name">
                {{ c.name }}
                <Ic v-if="c.recurring" name="repeat" :size="12" class="rec" />
              </div>
              <small>{{ c.lastAmount > 1 ? "в прошлый раз " + fmtMoney(c.lastAmount) : c.monthsCount ? "без плана" : c.opsCount ? c.opsCount + " зап. в истории" : "ещё не использовалась" }}</small>
            </div>
            <n-input-number
              v-if="sel[c.id]"
              v-model:value="amounts[c.id]"
              :show-button="false"
              :min="0"
              size="small"
              placeholder="без плана"
              class="item-amt"
              @click.prevent
            />
          </label>
        </div>
        <button v-if="archivedCount && !showArchived" type="button" class="link" @click="showArchived = true">
          Показать архивные ({{ archivedCount }})
        </button>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button @click="show = false">Отмена</n-button>
          <n-button type="primary" :disabled="!checkedCount" :loading="saving" @click="save">
            Добавить{{ checkedCount ? ` (${checkedCount})` : "" }}
          </n-button>
        </div>
      </template>
    </n-card>
  </n-modal>
</template>

<script setup>
import { ref, reactive, computed, watch } from "vue";
import { addLimitsBulk, createLimit } from "../api";
import { fmtMoney } from "../utils";

const props = defineProps({
  show: Boolean,
  kind: { type: String, default: "expense" },
  month: String,
  limits: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:show", "updateAll"]);

const show = ref(props.show);
watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));

const isIncome = computed(() => props.kind === "income");
const sel = reactive({});
const amounts = reactive({});
const query = ref("");
const showArchived = ref(false);
const newName = ref("");
const newAmount = ref(null);
const saving = ref(false);
const creating = ref(false);

const inMonth = computed(() => new Set(props.limits.map((l) => l.categoryId)));
const all = computed(() =>
  props.categories.filter((c) => c.kind === props.kind && !inMonth.value.has(c.id)),
);
const archivedCount = computed(() => all.value.filter((c) => c.isArchived).length);
const candidates = computed(() => all.value.filter((c) => showArchived.value || !c.isArchived));
const shown = computed(() => {
  const q = query.value.trim().toLowerCase();
  return q ? candidates.value.filter((c) => c.name.toLowerCase().includes(q)) : candidates.value;
});
const checkedCount = computed(() => candidates.value.filter((c) => sel[c.id]).length);

// при открытии: постоянные отмечены, сумма — как в прошлый раз
watch(
  () => props.show,
  (v) => {
    if (!v) return;
    query.value = "";
    showArchived.value = false;
    newName.value = "";
    newAmount.value = null;
    for (const k of Object.keys(sel)) delete sel[k];
    for (const c of all.value) {
      sel[c.id] = !!c.recurring && !c.isArchived;
      amounts[c.id] = c.lastAmount > 1 ? c.lastAmount : null;
    }
  },
);

async function save() {
  if (saving.value) return;
  saving.value = true;
  try {
    const items = candidates.value
      .filter((c) => sel[c.id])
      .map((c) => ({ categoryId: c.id, amount: amounts[c.id] ?? 0 }));
    await addLimitsBulk(props.month, items);
    emit("updateAll");
    show.value = false;
  } finally {
    saving.value = false;
  }
}

async function createNew() {
  if (creating.value || !newName.value.trim()) return;
  creating.value = true;
  try {
    await createLimit({ kind: props.kind, name: newName.value.trim(), amount: newAmount.value ?? 0, month: props.month });
    newName.value = "";
    newAmount.value = null;
    emit("updateAll");
  } finally {
    creating.value = false;
  }
}
</script>

<style scoped>
.new {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 16px;
  background: var(--field);
  border: 1px solid var(--line);
}
.new-title,
.list-head b {
  font-size: 13px;
  font-weight: 800;
}
.new-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px;
  gap: 8px;
}
.new-row :deep(.n-input),
.new-row :deep(.n-input-number) {
  background: #fff;
}
.list-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-top: 4px;
}
.list-head small {
  font-size: 12px;
  color: var(--muted);
}
.none {
  padding: 8px 0;
  font-size: 13px;
  color: var(--muted);
}
.search {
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
.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  font-size: 16px;
  color: var(--ink);
}
.items {
  display: flex;
  flex-direction: column;
  max-height: 46vh;
  overflow-y: auto;
  margin: 0 -4px;
  padding: 0 4px;
}
.item {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 4px;
  border-top: 1px solid var(--line-soft);
  cursor: pointer;
}
.item:first-child {
  border-top: 0;
}
.item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.item-name {
  font-weight: 700;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.item-name .rec {
  margin-left: 4px;
  vertical-align: -1px;
  color: var(--muted);
}
.item-main small {
  font-size: 12px;
  color: var(--muted);
}
.item-amt {
  width: 112px;
  flex-shrink: 0;
}
.link {
  align-self: flex-start;
  border: 0;
  background: none;
  padding: 4px 0;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--info);
  cursor: pointer;
}
</style>
