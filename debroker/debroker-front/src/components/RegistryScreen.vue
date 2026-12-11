<template>
  <div class="reg">
    <div class="tabs">
      <button v-for="t in TABS" :key="t.key" type="button" :class="{ on: tab === t.key }" @click="tab = t.key">
        <Ic :name="t.icon" :size="16" />
        {{ t.label }}
        <small>{{ counts[t.key] }}</small>
      </button>
    </div>

    <!-- Добавление -->
    <div class="add panel">
      <input
        v-model="newName"
        :placeholder="tabInfo.addPlaceholder"
        maxlength="50"
        enterkeyhint="done"
        @keydown.enter.prevent="add"
      />
      <button type="button" class="add-btn" :disabled="!newName.trim() || adding" @click="add">
        <Ic name="plus" :size="18" />
      </button>
    </div>

    <div class="search">
      <Ic name="search" :size="16" />
      <input v-model="query" type="search" placeholder="Найти в списке" />
    </div>

    <!-- Сводка по людям -->
    <div v-if="tab === 'people' && (peopleTotals.owe || peopleTotals.owed)" class="sum">
      <div>
        <span>Мне должны</span>
        <b class="num pos">{{ fmtMoney(peopleTotals.owed) }}</b>
      </div>
      <div>
        <span>Я должен</span>
        <b class="num neg">{{ fmtMoney(peopleTotals.owe) }}</b>
      </div>
    </div>

    <div class="panel list">
      <div v-if="!active.length" class="none">{{ query ? "Ничего не найдено" : tabInfo.empty }}</div>
      <button v-for="it in active" :key="it.id" type="button" class="row" @click="openItem(it)">
        <span class="ava" :class="avaClass(it)">{{ (it.name[0] || "?").toUpperCase() }}</span>
        <span class="row-main">
          <span class="row-name">
            {{ it.name }}
            <Ic v-if="it.recurring" name="repeat" :size="12" class="rec" />
          </span>
          <small>{{ subtitle(it) }}</small>
        </span>
        <span v-if="tab === 'people'" class="row-right num">
          <b v-if="it.owed > 0" class="pos">+{{ fmtMoney(it.owed) }}</b>
          <b v-if="it.owe > 0" class="neg">−{{ fmtMoney(it.owe) }}</b>
        </span>
        <Ic name="chevronRight" :size="16" class="chev" />
      </button>

      <template v-if="archived.length">
        <button type="button" class="arch-toggle" @click="showArchived = !showArchived">
          <Ic name="archive" :size="15" />
          Архив ({{ archived.length }})
          <Ic :name="showArchived ? 'up' : 'down'" :size="14" />
        </button>
        <template v-if="showArchived">
          <button v-for="it in archived" :key="it.id" type="button" class="row archived" @click="openItem(it)">
            <span class="ava">{{ (it.name[0] || "?").toUpperCase() }}</span>
            <span class="row-main">
              <span class="row-name">{{ it.name }}</span>
              <small>{{ subtitle(it) }}</small>
            </span>
            <Ic name="chevronRight" :size="16" class="chev" />
          </button>
        </template>
      </template>
    </div>

    <!-- Карточка записи -->
    <n-modal v-model:show="itemOpen" :auto-focus="false">
      <n-card v-if="item" class="modal" :title="item.name" closable @close="itemOpen = false">
        <div class="form">
          <label class="fld">
            <span>Название</span>
            <n-input v-model:value="editName" maxlength="50" />
          </label>

          <label v-if="tab !== 'people'" class="switch-row">
            <div>
              <b><Ic name="repeat" :size="15" /> {{ tab === "income" ? "Постоянный источник" : "Постоянная категория" }}</b>
              <small>Отмечается сама при добавлении в новый месяц</small>
            </div>
            <n-switch v-model:value="editRecurring" />
          </label>

          <!-- История -->
          <div class="hist">
            <div class="hist-head">
              <b>{{ tab === "people" ? "Долги" : "По месяцам" }}</b>
              <n-spin v-if="histLoading" :size="14" />
            </div>

            <template v-if="tab === 'people'">
              <div v-if="!histLoading && !personDebts.length" class="none">Долгов нет</div>
              <button
                v-for="d in personDebts"
                :key="d.id"
                type="button"
                class="hrow"
                @click="emit('openDebt', d)"
              >
                <span class="hrow-main">
                  <b>{{ d.direction === "lent" ? "Одолжил" : "Занял" }} {{ fmtMoney(d.amount) }}</b>
                  <small>{{ fmtDate(d.date) }}<template v-if="d.comment"> · {{ d.comment }}</template></small>
                </span>
                <span class="hrow-right" :class="{ done: d.remaining <= 0 }">
                  {{ d.remaining <= 0 ? (d.payments.some((p) => p.forgiven) ? "прощён" : "закрыт") : "ост. " + fmtMoney(d.remaining) }}
                </span>
              </button>
            </template>

            <template v-else>
              <div v-if="!histLoading && !history.length" class="none">Ещё не использовалась</div>
              <template v-for="m in history" :key="m.month">
                <button type="button" class="hrow month" :class="{ open: openMonth === m.month }" @click="toggleMonth(m.month)">
                  <span class="hrow-main">
                    <b>{{ monthLabel(m.month) }}</b>
                    <small>{{ m.count }} {{ plural(m.count, "запись", "записи", "записей") }}</small>
                  </span>
                  <span class="hrow-right num col">
                    <b :class="{ neg: tab === 'expense' && m.plan > 1 && m.fact > m.plan }">{{ fmtMoney(m.fact) }}</b>
                    <small v-if="m.plan > 1">план {{ fmtMoney(m.plan) }}</small>
                  </span>
                  <Ic name="chevronDown" :size="16" class="hchev" />
                </button>
                <div v-if="openMonth === m.month" class="mops">
                  <div v-if="monthLoading" class="mops-none">Загрузка…</div>
                  <div v-else-if="!monthOps.length" class="mops-none">Операций нет — только план</div>
                  <button v-for="op in monthOps" :key="op.id" type="button" class="mop" @click="emit('openOp', op)">
                    <span class="mop-main">
                      <b>{{ op.comment || "Без комментария" }}</b>
                      <small>{{ fmtDay(op.date) }}<template v-if="op.accountName"> · {{ op.accountName }}</template></small>
                    </span>
                    <b class="num" :class="tab === 'income' ? 'pos' : ''">{{ tab === "income" ? "+" : "" }}{{ fmtMoney(op.amount) }}</b>
                    <Ic name="edit" :size="15" class="mop-ic" />
                  </button>
                  <button type="button" class="mops-all" @click="openWholeMonth(m.month)">
                    <Ic name="calendar" :size="15" />
                    Открыть {{ monthLabel(m.month).toLowerCase() }} в операциях
                    <Ic name="chevronRight" :size="15" />
                  </button>
                </div>
              </template>
            </template>
          </div>

          <!-- Объединение -->
          <div class="merge">
            <button v-if="!mergeOpen" type="button" class="merge-open" @click="mergeOpen = true">
              <Ic name="merge" :size="16" />
              Объединить с другой записью
            </button>
            <template v-else>
              <div class="merge-title">
                <b>Объединить с…</b>
                <small>«{{ item.name }}» исчезнет, все записи перейдут к выбранной</small>
              </div>
              <PickList v-model="mergeInto" :items="mergeOptions" :search-from="8" empty-text="Не с чем объединять" />
              <div class="modal-actions">
                <n-button @click="mergeOpen = false">Отмена</n-button>
                <n-button type="primary" :disabled="!mergeInto" :loading="busy" @click="doMerge">Объединить</n-button>
              </div>
            </template>
          </div>

          <button v-if="canDelete" type="button" class="del-btn" :disabled="busy" @click="removeItem">
            <Ic name="trash" :size="16" />
            Удалить из справочника
          </button>
        </div>

        <template #footer>
          <div class="modal-actions">
            <n-button secondary :disabled="busy" @click="toggleArchive">
              <template #icon><Ic name="archive" :size="16" /></template>
              {{ item.isArchived ? "Вернуть" : "В архив" }}
            </n-button>
            <div class="grow"></div>
            <n-button type="primary" :loading="busy" @click="saveItem">Сохранить</n-button>
          </div>
        </template>
      </n-card>
    </n-modal>
  </div>
</template>

<script setup>
import { ref, computed, watch } from "vue";
import { useMessage } from "naive-ui";
import PickList from "./PickList.vue";
import { confirm } from "../confirm";
import { fmtMoney, formatMonthYear } from "../utils";
import {
  createCategory,
  editCategory,
  mergeCategory,
  getCategoryHistory,
  createPerson,
  editPerson,
  mergePerson,
  getPersonDebts,
  getOperations,
  deleteCategory,
  deletePerson,
} from "../api";

const props = defineProps({
  categories: { type: Array, default: () => [] },
  people: { type: Array, default: () => [] },
  initial: Object, // { tab, id } — открыть запись сразу
  dataVersion: { type: Number, default: 0 },
});
const emit = defineEmits(["changed", "openDebt", "openOp", "openMonth", "initialUsed"]);
const message = useMessage();

const TABS = [
  { key: "people", label: "Люди", icon: "users" },
  { key: "expense", label: "Расходы", icon: "tag" },
  { key: "income", label: "Доходы", icon: "coin" },
];
const INFO = {
  people: { addPlaceholder: "Новый человек", empty: "Людей пока нет" },
  expense: { addPlaceholder: "Новая категория расходов", empty: "Категорий пока нет" },
  income: { addPlaceholder: "Новый источник дохода", empty: "Источников пока нет" },
};
const tab = ref(localStorage.getItem("registryTab") || "people");
watch(tab, (v) => {
  localStorage.setItem("registryTab", v);
  query.value = "";
  showArchived.value = false;
});
const tabInfo = computed(() => INFO[tab.value]);

const query = ref("");
const showArchived = ref(false);
const norm = (s) => String(s || "").toLowerCase().replace(/ё/g, "е");

const listOf = (key) =>
  key === "people" ? props.people : props.categories.filter((c) => c.kind === key);
const counts = computed(() => ({
  people: props.people.filter((p) => !p.isArchived).length,
  expense: props.categories.filter((c) => c.kind === "expense" && !c.isArchived).length,
  income: props.categories.filter((c) => c.kind === "income" && !c.isArchived).length,
}));
const filtered = computed(() => {
  const q = norm(query.value.trim());
  const list = listOf(tab.value);
  return q ? list.filter((x) => norm(x.name).includes(q)) : list;
});
const active = computed(() => filtered.value.filter((x) => !x.isArchived));
const archived = computed(() => filtered.value.filter((x) => x.isArchived));

const peopleTotals = computed(() =>
  props.people.reduce((s, p) => ({ owe: s.owe + p.owe, owed: s.owed + p.owed }), { owe: 0, owed: 0 }),
);

function subtitle(it) {
  if (tab.value === "people") {
    if (!it.debtsCount) return "долгов нет";
    const open = it.owe > 0 || it.owed > 0;
    return `${it.debtsCount} ${plural(it.debtsCount, "долг", "долга", "долгов")}${open ? "" : " · все закрыты"}`;
  }
  const parts = [];
  if (it.monthsCount) parts.push(`${it.monthsCount} мес.`);
  if (it.lastAmount > 1) parts.push(`план ${fmtMoney(it.lastAmount)}`);
  if (tab.value === "income" && it.opsCount) parts.push(`${it.opsCount} ${plural(it.opsCount, "запись", "записи", "записей")}`);
  return parts.join(" · ") || "ещё не использовалась";
}
function avaClass(it) {
  if (tab.value === "people") return it.owed > 0 ? "pos" : it.owe > 0 ? "neg" : "";
  return tab.value === "income" ? "pos" : "ink";
}

// ---------- Добавление ----------
const newName = ref("");
const adding = ref(false);
async function add() {
  const name = newName.value.trim();
  if (!name || adding.value) return;
  adding.value = true;
  try {
    if (tab.value === "people") await createPerson({ name });
    else await createCategory({ kind: tab.value, name });
    newName.value = "";
    emit("changed");
    message.success("Добавлено", { duration: 1200 });
  } finally {
    adding.value = false;
  }
}

// ---------- Карточка ----------
const item = ref(null);
const itemOpen = ref(false);
const editName = ref("");
const editRecurring = ref(false);
const busy = ref(false);
const histLoading = ref(false);
const history = ref([]);
const personDebts = ref([]);
const mergeOpen = ref(false);
const mergeInto = ref(null);

// Операции записи за выбранный месяц
const openMonth = ref(null);
const monthOps = ref([]);
const monthLoading = ref(false);
const pad = (n) => String(n).padStart(2, "0");
async function loadMonthOps(month) {
  const m = Number(month.slice(0, 2));
  const y = Number(month.slice(2));
  const last = new Date(y, m, 0).getDate();
  const id = item.value?.id;
  const type = tab.value === "income" ? "income" : "expense";
  monthLoading.value = true;
  try {
    const ops = await getOperations(`${y}-${pad(m)}-01`, `${y}-${pad(m)}-${pad(last)}`);
    if (openMonth.value !== month || item.value?.id !== id) return;
    monthOps.value = ops
      .filter((o) => o.type === type && o.categoryId === id)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  } finally {
    monthLoading.value = false;
  }
}
function toggleMonth(month) {
  if (openMonth.value === month) {
    openMonth.value = null;
    return;
  }
  openMonth.value = month;
  monthOps.value = [];
  loadMonthOps(month);
}
function openWholeMonth(month) {
  itemOpen.value = false;
  emit("openMonth", { month, kind: tab.value, categoryId: item.value.id, name: item.value.name });
}
const fmtDay = (s) =>
  new Date(String(s).replace(" ", "T")).toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// после правки операции — обновить историю и раскрытый месяц
watch(
  () => props.dataVersion,
  async () => {
    if (!itemOpen.value || !item.value || tab.value === "people") return;
    const id = item.value.id;
    const h = await getCategoryHistory(id);
    if (item.value?.id === id) history.value = h.months;
    if (openMonth.value) loadMonthOps(openMonth.value);
  },
);

async function openItem(it) {
  openMonth.value = null;
  monthOps.value = [];
  item.value = it;
  editName.value = it.name;
  editRecurring.value = !!it.recurring;
  mergeOpen.value = false;
  mergeInto.value = null;
  history.value = [];
  personDebts.value = [];
  busy.value = false;
  itemOpen.value = true;
  histLoading.value = true;
  try {
    if (tab.value === "people") personDebts.value = (await getPersonDebts(it.id)).debts;
    else history.value = (await getCategoryHistory(it.id)).months;
  } finally {
    histLoading.value = false;
  }
}

// открыть запись снаружи (из плана месяца)
watch(
  () => props.initial,
  (v) => {
    if (!v) return;
    tab.value = v.tab;
    const it = listOf(v.tab).find((x) => x.id === v.id);
    if (it) openItem(it);
    emit("initialUsed"); // открываем один раз, а не при каждом заходе
  },
  { immediate: true },
);

const mergeOptions = computed(() =>
  listOf(tab.value)
    .filter((x) => x.id !== item.value?.id && !x.isArchived)
    .map((x) => ({ value: x.id, label: x.name })),
);

async function saveItem() {
  if (busy.value) return;
  busy.value = true;
  try {
    const body = { name: editName.value };
    if (tab.value === "people") await editPerson(item.value.id, body);
    else await editCategory(item.value.id, { ...body, recurring: editRecurring.value });
    emit("changed");
    itemOpen.value = false;
  } catch (e) {
    busy.value = false;
    throw e;
  }
}

async function toggleArchive() {
  if (busy.value) return;
  const isArchived = !item.value.isArchived;
  busy.value = true;
  try {
    if (tab.value === "people") await editPerson(item.value.id, { isArchived });
    else await editCategory(item.value.id, { isArchived });
    emit("changed");
    itemOpen.value = false;
  } catch (e) {
    busy.value = false;
    throw e;
  }
}

// Удалить можно только то, по чему нет ни одной записи
const canDelete = computed(() => {
  if (!item.value || histLoading.value) return false;
  if (tab.value === "people") return !personDebts.value.length;
  return !item.value.opsCount && history.value.every((m) => !m.count);
});

async function removeItem() {
  const ok = await confirm({
    title: "Удалить?",
    text: `«${item.value.name}» удалится из справочника и из всех месяцев. Записей по ней нет, так что ничего не потеряется.`,
    ok: "Удалить",
  });
  if (!ok) return;
  busy.value = true;
  try {
    if (tab.value === "people") await deletePerson(item.value.id);
    else await deleteCategory(item.value.id);
    emit("changed");
    itemOpen.value = false;
  } catch (e) {
    busy.value = false;
    throw e;
  }
}

async function doMerge() {
  const target = mergeOptions.value.find((o) => o.value === mergeInto.value);
  const ok = await confirm({
    title: "Объединить?",
    text: `«${item.value.name}» будет объединена с «${target?.label}». Все месяцы и записи перейдут туда. Отменить нельзя.`,
    ok: "Объединить",
    tone: "neutral",
    icon: "merge",
  });
  if (!ok || busy.value) return;
  busy.value = true;
  try {
    if (tab.value === "people") await mergePerson(item.value.id, mergeInto.value);
    else await mergeCategory(item.value.id, mergeInto.value);
    emit("changed");
    itemOpen.value = false;
    message.success("Объединено", { duration: 1500 });
  } catch (e) {
    busy.value = false;
    throw e;
  }
}

// ---------- Форматирование ----------
const monthLabel = (m) => formatMonthYear(m);
const fmtDate = (s) =>
  new Date(String(s).replace(" ", "T")).toLocaleDateString("ru-RU", { day: "numeric", month: "short", year: "numeric" });
function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
  return many;
}
</script>

<style scoped>
.reg {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pos {
  color: var(--pos);
}
.neg {
  color: var(--neg);
}
.tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: #dedcd4;
}
.tabs button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 40px;
  border: 0;
  border-radius: 11px;
  background: transparent;
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--muted);
  cursor: pointer;
}
.tabs button small {
  font-size: 11px;
  opacity: 0.7;
}
.tabs button.on {
  background: #fff;
  color: var(--ink);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
}
.add {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 6px 6px 14px;
  border-radius: 16px;
}
.add input,
.search input {
  flex: 1;
  min-width: 0;
  height: 40px;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
  font-size: 16px;
  color: var(--ink);
}
.add-btn {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border: 0;
  border-radius: 12px;
  background: var(--ink);
  color: #fff;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.add-btn:disabled {
  opacity: 0.3;
  cursor: default;
}
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--field);
  color: var(--muted);
}
.search input::-webkit-search-cancel-button {
  display: none;
}
.sum {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.sum div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow);
}
.sum span {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.sum b {
  font-size: 18px;
  font-weight: 800;
}
.list {
  padding: 6px 12px;
}
.none {
  padding: 18px 4px;
  text-align: center;
  font-size: 13px;
  color: var(--muted);
}
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 60px;
  padding: 10px 2px;
  border: 0;
  border-top: 1px solid var(--line-soft);
  background: none;
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.row:first-child {
  border-top: 0;
}
.row.archived {
  opacity: 0.6;
}
.ava {
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--field);
  font-weight: 800;
  font-size: 15px;
  color: var(--muted);
}
.ava.pos {
  background: var(--pos-soft);
  color: var(--pos);
}
.ava.neg {
  background: var(--neg-soft);
  color: var(--neg);
}
.ava.ink {
  background: #e6e4dd;
  color: var(--ink);
}
.row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.row-name {
  font-weight: 700;
  font-size: 14.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.rec {
  margin-left: 3px;
  vertical-align: -1px;
  color: var(--muted);
}
.row-main small {
  font-size: 12px;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  font-size: 13px;
  white-space: nowrap;
}
.chev {
  flex-shrink: 0;
  color: var(--faint);
}
.arch-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 12px 2px;
  border: 0;
  border-top: 1px solid var(--line);
  background: none;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  cursor: pointer;
}

/* Карточка */
.hist {
  border: 1px solid var(--line);
  border-radius: 16px;
  overflow: hidden;
}
.hist-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: var(--field);
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
.hist .none {
  padding: 14px;
}
.hist {
  max-height: 56vh;
  overflow-y: auto;
}
.hrow {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 14px;
  border: 0;
  border-top: 1px solid var(--line-soft);
  background: none;
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.hist-head + .hrow,
.hist-head + * + .hrow {
  border-top: 0;
}
.hrow.static {
  cursor: default;
}
.hrow-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.hrow-main b {
  font-size: 14px;
}
.hrow-main small,
.hrow-right small {
  font-size: 12px;
  color: var(--muted);
  font-weight: 500;
}
.hrow-right {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--warn);
  white-space: nowrap;
}
.hrow.static .hrow-right {
  color: var(--ink);
}
.hrow-right.col {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
}
.hrow-right.done {
  color: var(--pos);
}
.del-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding: 12px 14px;
  border: 0;
  border-radius: 14px;
  background: var(--neg-soft);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--neg);
  cursor: pointer;
}
.hrow.month {
  cursor: pointer;
}
.hrow.month .hrow-right {
  color: var(--ink);
}
.hrow.month.open {
  background: var(--field);
}
.hchev {
  flex-shrink: 0;
  color: var(--muted);
  transition: transform 0.15s;
}
.hrow.month.open .hchev {
  transform: rotate(180deg);
}
.mops {
  display: flex;
  flex-direction: column;
  padding: 0 10px 10px;
  background: var(--field);
}
.mops-none {
  padding: 8px 4px;
  font-size: 12.5px;
  color: var(--muted);
}
.mop {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  margin-top: 6px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  font: inherit;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.mop-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mop-main b {
  font-size: 13.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mop-main small {
  font-size: 11.5px;
  color: var(--muted);
}
.mop > b {
  flex-shrink: 0;
  font-size: 13.5px;
  font-weight: 800;
  white-space: nowrap;
}
.mop-ic {
  flex-shrink: 0;
  color: var(--muted);
}
.mops-all {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  margin-top: 8px;
  padding: 10px;
  border: 1px dashed var(--line-strong, #c9c7bf);
  border-radius: 12px;
  background: none;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}
.merge-open {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 12px 14px;
  border: 1px dashed var(--line-strong);
  border-radius: 14px;
  background: none;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}
.merge {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.merge-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.merge-title b {
  font-size: 14px;
}
.merge-title small {
  font-size: 12px;
  color: var(--muted);
}
</style>
