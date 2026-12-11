<template>
  <n-modal v-model:show="show" :auto-focus="false">
    <n-card class="modal" :title="isIncome ? 'Источники дохода в месяце' : 'Категории в месяце'" closable @close="show = false">
      <div class="form">
        <!-- Новая запись справочника -->
        <div class="new">
          <div class="new-title">{{ isIncome ? "Новый источник" : "Новая категория" }}</div>
          <div class="new-row">
            <n-input
              v-model:value="newName"
              :placeholder="isIncome ? 'Например, Зарплата' : 'Например, Продукты'"
              maxlength="50"
              @keydown.enter="createNew"
            />
            <MoneyInput v-model:value="newAmount" placeholder="План" />
          </div>
          <n-button block secondary :disabled="!newName.trim()" :loading="creating" @click="createNew">
            <template #icon><Ic name="plus" :size="16" /></template>
            Создать
          </n-button>
          <small class="new-note">Появится в списке ниже уже {{ isIncome ? "отмеченным" : "отмеченной" }}</small>
        </div>

        <div class="list-head">
          <b>{{ isIncome ? "Источники" : "Категории" }}</b>
          <small v-if="candidates.length">отмечено {{ checkedCount }} из {{ candidates.length }}</small>
        </div>
        <div v-if="!candidates.length" class="none">
          {{ isIncome ? "Все источники уже добавлены в этот месяц" : "Все категории из справочника уже есть в этом месяце" }}
        </div>

        <div v-if="candidates.length > 8" class="search">
          <Ic name="search" :size="16" />
          <input v-model="query" type="search" placeholder="Найти" />
        </div>

        <div class="items">
          <div v-for="c in shown" :key="c.id" class="item" :class="{ on: sel[c.id] }">
            <button type="button" class="item-head" @click="sel[c.id] = !sel[c.id]">
              <span class="tick"><Ic v-if="sel[c.id]" name="check" :size="15" /></span>
              <span class="item-main">
                <span class="item-name">
                  {{ c.name }}
                  <Ic v-if="c.recurring" name="repeat" :size="12" class="rec" />
                  <span v-if="freshIds.has(c.id)" class="badge">{{ isIncome ? "новый" : "новая" }}</span>
                </span>
                <small>{{ hint(c) }}</small>
              </span>
            </button>
            <div v-if="sel[c.id]" class="item-plan">
              <span>План</span>
              <MoneyInput v-model:value="amounts[c.id]" size="small" placeholder="без плана" />
              <button
                v-if="suggest(c) && amounts[c.id] !== suggest(c)"
                type="button"
                class="chip"
                @click="amounts[c.id] = suggest(c)"
              >
                ↺ {{ fmtMoney(suggest(c)) }}
              </button>
            </div>
          </div>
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
import { addLimitsBulk, createCategory } from "../api";
import { fmtMoney } from "../utils";

const props = defineProps({
  show: Boolean,
  kind: { type: String, default: "expense" },
  month: String,
  limits: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
});
const emit = defineEmits(["update:show", "updateAll", "registryChanged"]);

const show = ref(props.show);
watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));
watch(show, (v) => {
  if (v) saving.value = false;
});

const isIncome = computed(() => props.kind === "income");
const sel = reactive({});
const amounts = reactive({});
const query = ref("");
const showArchived = ref(false);
const newName = ref("");
const newAmount = ref(null);
const saving = ref(false);
const creating = ref(false);
// созданные в этой модалке — держим локально, пока справочник не перезагрузится
const created = ref([]);
const freshIds = computed(() => new Set(created.value.map((c) => c.id)));

const inMonth = computed(() => new Set(props.limits.map((l) => l.categoryId)));
const all = computed(() => {
  const list = props.categories.filter((c) => c.kind === props.kind && !inMonth.value.has(c.id));
  const extra = created.value.filter((c) => !list.some((x) => x.id === c.id) && !inMonth.value.has(c.id));
  const fresh = freshIds.value;
  // новые — наверху
  return [...extra, ...list].sort((a, b) => fresh.has(b.id) - fresh.has(a.id));
});
const archivedCount = computed(() => all.value.filter((c) => c.isArchived).length);
const candidates = computed(() => all.value.filter((c) => showArchived.value || !c.isArchived || sel[c.id]));
const shown = computed(() => {
  const q = query.value.trim().toLowerCase();
  return q ? candidates.value.filter((c) => c.name.toLowerCase().includes(q)) : candidates.value;
});
const checkedCount = computed(() => candidates.value.filter((c) => sel[c.id]).length);

// Подсказка суммы: прошлый план, а если плана не было — факт последнего месяца
const suggest = (c) => (c.lastAmount > 1 ? c.lastAmount : c.lastFact > 0 ? c.lastFact : null);
function hint(c) {
  if (freshIds.value.has(c.id) && !c.opsCount && !c.monthsCount) return isIncome.value ? "только что создан" : "только что создана";
  if (c.lastAmount > 1) return "план в прошлый раз " + fmtMoney(c.lastAmount);
  if (c.lastFact > 0) return (isIncome.value ? "получено " : "потрачено ") + fmtMoney(c.lastFact) + " за последний месяц";
  if (c.opsCount) return c.opsCount + " зап. в истории";
  return "ещё не использовалась";
}

// при открытии: постоянные отмечены, сумма — как в прошлый раз
watch(
  () => props.show,
  (v) => {
    if (!v) return;
    query.value = "";
    showArchived.value = false;
    newName.value = "";
    newAmount.value = null;
    created.value = [];
    for (const k of Object.keys(sel)) delete sel[k];
    for (const c of all.value) {
      sel[c.id] = !!c.recurring && !c.isArchived;
      amounts[c.id] = suggest(c);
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
  } catch (e) {
    saving.value = false;
    throw e;
  }
}

async function createNew() {
  const name = newName.value.trim();
  if (creating.value || !name) return;
  creating.value = true;
  try {
    // такое название уже есть — сервер вернёт существующую запись
    const c = await createCategory({ kind: props.kind, name });
    newName.value = "";
    if (inMonth.value.has(c.id)) return;
    const known = props.categories.find((x) => x.id === c.id);
    if (!created.value.some((x) => x.id === c.id)) created.value.push({ ...(known || c), isArchived: 0 });
    sel[c.id] = true;
    amounts[c.id] = newAmount.value ?? suggest(known || c);
    newAmount.value = null;
    query.value = "";
    emit("registryChanged");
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
  grid-template-columns: minmax(0, 1fr) 128px;
  gap: 8px;
}
.new-row :deep(.n-input),
.new :deep(.money:not(.focused)) {
  background: #fff;
}
.new-note {
  margin-top: -4px;
  font-size: 12px;
  color: var(--muted);
  text-align: center;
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
  gap: 6px;
  max-height: 48vh;
  overflow-y: auto;
  margin: 0 -2px;
  padding: 2px;
}
.item {
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  transition: border-color 0.15s, background 0.15s;
}
.item.on {
  border-color: var(--ink);
  background: var(--field);
}
.item-head {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.tick {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 7px;
  border: 1.5px solid var(--line-strong, #c9c7bf);
  background: #fff;
  color: #fff;
}
.item.on .tick {
  border-color: var(--ink);
  background: var(--ink);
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
.badge {
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--info-soft);
  color: var(--info);
  font-size: 11px;
  font-weight: 700;
  vertical-align: 1px;
}
.item-main small {
  font-size: 12px;
  color: var(--muted);
}
.item-plan {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 12px 46px;
}
.item-plan > span {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.item-plan :deep(.money) {
  flex: 1;
}
.item-plan :deep(.money:not(.focused)) {
  background: #fff;
}
.chip {
  flex-shrink: 0;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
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
