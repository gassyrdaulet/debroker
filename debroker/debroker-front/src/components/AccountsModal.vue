<template>
  <n-modal v-model:show="show" :mask-closable="false" :auto-focus="false">
    <n-card
      class="modal"
      :title="account ? 'Счёт' : 'Новый счёт'"
      closable
      @close="close"
    >
      <div class="form">
        <div v-if="account?.isArchived" class="archived">
          <Ic name="archive" :size="16" />
          <span>Счёт в архиве — он не предлагается в новых операциях</span>
        </div>

        <label class="fld">
          <span>Название</span>
          <n-input v-model:value="name" placeholder="Например, Kaspi Gold" />
        </label>

        <div class="fld">
          <span>{{ balanceLabel }}</span>
          <MoneyInput v-model:value="balance" allow-negative />
          <small v-if="account && diff" class="note diff" :class="diff > 0 ? 'pos' : 'neg'">
            Разница {{ diff > 0 ? "+" : "−" }}{{ fmtMoney(Math.abs(diff)) }} запишется корректировкой
          </small>
          <small v-else-if="account" class="note">
            Остаток считается из операций. Если он не сходится с банком — введите фактический.
          </small>
        </div>

        <div class="fld">
          <span>Цвет карточки</span>
          <div class="preview" :style="previewStyle">
            <b>{{ name || "Новый счёт" }}</b>
            <span class="num">{{ fmtMoney(balance || 0) }}</span>
          </div>
          <div class="swatches">
            <button
              type="button"
              class="sw auto"
              :class="{ on: !color }"
              title="По названию"
              @click="color = null"
            >
              Авто
            </button>
            <button
              v-for="c in CARD_COLORS"
              :key="c.key"
              type="button"
              class="sw"
              :class="{ on: color === c.key }"
              :title="c.label"
              :style="{ background: `linear-gradient(135deg, ${c.c[0]}, ${c.c[1]})` }"
              @click="color = c.key"
            >
              <Ic v-if="color === c.key" name="check" :size="16" />
            </button>
          </div>
        </div>

        <label v-if="!account?.isArchived" class="switch-row">
          <div>
            <b><Ic name="check" :size="15" /> Счёт по умолчанию</b>
            <small>Сразу выбирается в новых операциях</small>
          </div>
          <n-switch v-model:value="isDefault" />
        </label>

        <!-- Корректировки остатка -->
        <div v-if="details?.adjustments?.length" class="fld">
          <span>Корректировки остатка</span>
          <div class="adj-list">
            <div v-for="a in shownAdjustments" :key="a.id" class="adj">
              <div class="adj-main">
                <div class="adj-title">{{ a.comment || "Корректировка" }}</div>
                <div class="adj-sub">{{ fmtDate(a.date) }}</div>
              </div>
              <b class="num" :class="a.amount > 0 ? 'pos' : 'neg'">
                {{ a.amount > 0 ? "+" : "−" }}{{ fmtMoney(Math.abs(a.amount)) }}
              </b>
              <button type="button" class="adj-del" title="Удалить корректировку" :disabled="saving" @click="removeAdjustment(a)">
                <Ic name="close" :size="14" />
              </button>
            </div>
          </div>
          <button
            v-if="details.adjustments.length > 4"
            type="button"
            class="link-btn"
            @click="allAdjustments = !allAdjustments"
          >
            {{ allAdjustments ? "Свернуть" : `Показать все (${details.adjustments.length})` }}
          </button>
        </div>

        <!-- Объединение -->
        <div v-if="account && mergeOptions.length" class="fld">
          <button v-if="!mergeOpen" type="button" class="link-btn" @click="mergeOpen = true">
            <Ic name="merge" :size="15" /> Объединить с другим счётом
          </button>
          <div v-else class="merge">
            <span>Все записи «{{ account.name }}» перейдут в выбранный счёт, а этот исчезнет</span>
            <n-select v-model:value="mergeInto" :options="mergeOptions" placeholder="В какой счёт" />
            <n-button type="primary" block :disabled="!mergeInto" :loading="saving" @click="doMerge">Объединить</n-button>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button
            v-if="account && !account.isArchived"
            type="error"
            secondary
            :disabled="saving"
            :title="details?.refs ? 'В архив' : 'Удалить'"
            @click="confirmDelete"
          >
            <template #icon><Ic :name="details?.refs ? 'archive' : 'trash'" :size="18" /></template>
          </n-button>
          <n-button v-if="account?.isArchived" secondary :disabled="saving" @click="restore">
            Вернуть
          </n-button>
          <div class="grow"></div>
          <n-button :disabled="saving" @click="close">Отмена</n-button>
          <n-button type="primary" :loading="saving" :disabled="saving" @click="save">
            Сохранить
          </n-button>
        </div>
      </template>
    </n-card>
  </n-modal>
</template>

<script setup>
import { ref, watch, computed } from "vue";
import { CARD_COLORS, accountTheme, fmtMoney, msToLocalISO } from "../utils";
import { confirm } from "../confirm";
import { createAccount, deleteAccount, editAccount, getAccount, mergeAccount, deleteAdjustment } from "../api";

const props = defineProps({
  show: Boolean,
  account: Object,
  periodEnd: Number, // конец просматриваемого периода (ms)
});

const emit = defineEmits(["update:show", "updateAll"]);

const show = ref(props.show);

watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));
watch(show, (v) => {
  if (v) saving.value = false;
});

const name = ref("");
const balance = ref(0);
const color = ref(null);
const isDefault = ref(false);
const saving = ref(false);
const details = ref(null);
const allAdjustments = ref(false);
const mergeOpen = ref(false);
const mergeInto = ref(null);

// Остаток редактируется «на сейчас», а в прошлом периоде — на его последний момент
const endOfPeriod = computed(() => {
  if (!props.periodEnd) return Date.now();
  const d = new Date(props.periodEnd);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59).valueOf();
});
const isPast = computed(() => endOfPeriod.value < Date.now());
const asOf = () => (isPast.value ? endOfPeriod.value : Date.now());
const baseBalance = ref(0);
const diff = computed(() => {
  const d = Math.round(((balance.value ?? 0) - baseBalance.value) * 100) / 100;
  return Math.abs(d) < 0.005 ? 0 : d;
});
const balanceLabel = computed(() => {
  if (!props.account) return "Начальный остаток";
  if (!isPast.value) return "Остаток сейчас";
  const d = new Date(endOfPeriod.value);
  return "Остаток на " + d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
});

const previewStyle = computed(() => {
  const [c1, c2] = accountTheme({ name: name.value, color: color.value });
  return { background: `linear-gradient(135deg, ${c1}, ${c2})` };
});

const shownAdjustments = computed(() =>
  allAdjustments.value ? details.value.adjustments : details.value.adjustments.slice(0, 4),
);
const mergeOptions = computed(() =>
  (details.value?.others || []).map((o) => ({ value: o.id, label: o.name + (o.isArchived ? " (архив)" : "") })),
);

const fmtDate = (s) =>
  new Date(s.replace(" ", "T")).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

async function loadDetails() {
  const a = props.account;
  if (!a) return;
  const d = await getAccount(a.id);
  if (props.account?.id !== a.id) return;
  details.value = d;
  if (!isPast.value) {
    // пока пользователь не трогал поле — показываем точный остаток на сейчас
    const untouched = Math.abs((balance.value ?? 0) - baseBalance.value) < 0.005;
    baseBalance.value = d.balanceNow;
    if (untouched) balance.value = d.balanceNow;
  }
}

watch(
  () => [props.account, props.show],
  ([a, open]) => {
    details.value = null;
    allAdjustments.value = false;
    mergeOpen.value = false;
    mergeInto.value = null;
    if (!a) {
      name.value = "";
      balance.value = 0;
      baseBalance.value = 0;
      color.value = null;
      isDefault.value = false;
    } else {
      name.value = a.name;
      baseBalance.value = Math.round((a.opening + a.balanceDiff) * 100) / 100;
      balance.value = baseBalance.value;
      color.value = a.color || null;
      isDefault.value = !!a.isDefault;
      if (open) loadDetails();
    }
  },
  { immediate: true },
);

function close() {
  show.value = false;
}

// Общая обёртка: кнопки заблокированы до закрытия модалки, при ошибке — разблокируются
async function run(fn) {
  if (saving.value) return;
  saving.value = true;
  try {
    await fn();
    emit("updateAll");
    close();
  } catch (e) {
    saving.value = false;
    throw e;
  }
}

async function confirmDelete() {
  const a = props.account;
  const refs = details.value?.refs ?? 1;
  const bal = details.value?.balanceNow ?? baseBalance.value;
  const ok = refs
    ? await confirm({
        title: "Убрать счёт в архив?",
        text:
          `По «${a.name}» есть записи, поэтому он не удалится, а уйдёт в архив — история сохранится.` +
          (Math.abs(bal) >= 0.005 ? ` Остаток ${fmtMoney(bal)} спишется корректировкой.` : ""),
        ok: "В архив",
      })
    : await confirm({ title: "Удалить счёт?", text: `Счёт «${a.name}» будет удалён.` });
  if (ok) await run(() => deleteAccount(a.id, msToLocalISO(Date.now())));
}

function restore() {
  return run(() => editAccount(props.account.id, { isArchived: false }));
}

function save() {
  return run(async () => {
    const body = { name: name.value, color: color.value, isDefault: isDefault.value };
    if (!props.account) {
      await createAccount({ ...body, balance: balance.value ?? 0, date: msToLocalISO(Date.now()) });
      return;
    }
    if (diff.value) Object.assign(body, { balance: balance.value ?? 0, date: msToLocalISO(asOf()) });
    await editAccount(props.account.id, body);
  });
}

async function removeAdjustment(a) {
  const ok = await confirm({
    title: "Удалить корректировку?",
    text: `${a.amount > 0 ? "+" : "−"}${fmtMoney(Math.abs(a.amount))} от ${fmtDate(a.date)}. Остатки счёта начиная с этой даты изменятся.`,
    ok: "Удалить",
  });
  if (!ok || saving.value) return;
  saving.value = true;
  try {
    await deleteAdjustment(a.id);
    emit("updateAll");
    await loadDetails();
  } finally {
    saving.value = false;
  }
}

async function doMerge() {
  const target = mergeOptions.value.find((o) => o.value === mergeInto.value);
  const ok = await confirm({
    title: "Объединить счета?",
    text: `Все операции, переводы, долги и корректировки «${props.account.name}» перейдут в «${target?.label}». Отменить нельзя.`,
    ok: "Объединить",
    tone: "neutral",
    icon: "merge",
  });
  if (ok) await run(() => mergeAccount(props.account.id, mergeInto.value));
}
</script>

<style scoped>
.preview {
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  height: 74px;
  padding: 14px 16px;
  border-radius: 16px;
  color: #fff;
  box-shadow: 0 10px 22px -14px rgba(0, 0, 0, 0.6);
}
.preview b {
  font-size: 15px;
  align-self: flex-start;
}
.preview span {
  font-size: 17px;
  font-weight: 800;
}
.swatches {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(40px, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.sw {
  height: 40px;
  border: 0;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: #fff;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
  transition: transform 0.12s;
}
.sw.on {
  box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--ink);
}
.sw:active {
  transform: scale(0.94);
}
.sw.auto {
  grid-column: span 2;
  background: var(--field);
  color: var(--ink);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  box-shadow: inset 0 0 0 1px var(--line);
}
.sw.auto.on {
  box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--ink);
}
.note {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted);
}
.archived {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--field);
  color: var(--muted);
  font-size: 13px;
}
.note.diff {
  font-weight: 700;
}
.adj-list {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: var(--field);
  overflow: hidden;
}
.adj {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 8px 10px 12px;
}
.adj + .adj {
  border-top: 1px solid var(--line);
}
.adj-main {
  flex: 1;
  min-width: 0;
}
.adj-title {
  font-size: 13px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.adj-sub {
  font-size: 12px;
  color: var(--muted);
}
.adj b {
  font-size: 13px;
  white-space: nowrap;
}
.adj-del {
  flex: none;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.adj-del:hover {
  background: var(--surface);
  color: var(--ink);
}
.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  margin-top: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.merge {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 14px;
  background: var(--field);
}
.merge > span {
  font-size: 12px;
  color: var(--muted);
}
.merge :deep(.n-base-selection) {
  border-radius: 12px;
  background: #fff;
}
</style>
