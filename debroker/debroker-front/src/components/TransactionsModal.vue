<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card class="modal" :title="modalTitle" closable @close="close">
      <div class="form">
        <!-- Тип операции -->
        <div v-if="!transaction || transaction.type !== 'debt'" class="types" role="tablist">
          <button
            v-for="t in typeOptions.filter((o) => canSwitchTo(o.value))"
            :key="t.value"
            type="button"
            class="type-chip"
            :class="[t.value, { on: type === t.value }]"
            @click="type = t.value"
          >
            <Ic :name="t.icon" :size="15" />
            {{ t.label }}
          </button>
        </div>
        <div v-if="type === 'inflow'" class="hint">
          Деньги пришли на счёт, но это не доход: нашёл, подарили, вернули покупку.
          Баланс растёт, доходы — нет.
        </div>

        <div v-if="type === 'expense'" class="fld">
          <span>Категория</span>
          <PickList
            v-model="limitId"
            :items="limitValues"
            allow-create
            create-label="Новая"
            create-placeholder="Название категории"
            empty-text="В этом месяце нет категорий"
            @create="createExpenseCategory"
          />
        </div>

        <div v-if="type === 'income'" class="fld">
          <span>Источник дохода</span>
          <PickList
            v-model="incomeSourceId"
            :items="sourceValues"
            allow-create
            create-label="Новый"
            create-placeholder="Зарплата, фриланс…"
            empty-text="Справочник пуст — добавьте источник"
            @create="createSource"
          />
        </div>

        <label v-if="type === 'inflow'" class="fld">
          <span>Источник</span>
          <n-input v-model:value="category" placeholder="Подарок, нашёл, возврат…" />
        </label>

        <template v-if="type === 'debt'">
          <div class="fld">
            <span>Направление</span>
            <div class="seg">
              <button
                type="button"
                :class="{ on: direction === 'borrowed' }"
                @click="direction = 'borrowed'"
              >
                Я занял
              </button>
              <button
                type="button"
                :class="{ on: direction === 'lent' }"
                @click="direction = 'lent'"
              >
                Я одолжил
              </button>
            </div>
          </div>
          <div class="fld">
            <span>{{ direction === "lent" ? "Кому" : "У кого" }}</span>
            <PickList
              v-model="personId"
              :items="peopleValues"
              allow-create
              create-label="Новый человек"
              create-placeholder="Имя"
              empty-text="Справочник людей пуст"
              @create="createPersonInline"
            />
          </div>
        </template>

        <div class="fld-row" :class="{ two: type === 'transfer' }">
          <label class="fld">
            <span>{{ type === "transfer" ? "Со счёта" : "Счёт" }}</span>
            <n-select v-model:value="accountId" :options="accountValues" placeholder="Счёт" />
          </label>
          <label v-if="type === 'transfer'" class="fld">
            <span>На счёт</span>
            <n-select v-model:value="accountToId" :options="accountToValues" placeholder="Счёт" />
          </label>
        </div>
        <div v-if="type === 'expense' && selectedAccountBalance !== null" class="acc-bal">
          На счёте: <b class="num">{{ fmtMoney(selectedAccountBalance) }}</b>
        </div>

        <div class="fld-row" :class="{ 'amt-fee': type === 'transfer' }">
          <label class="fld">
            <span>Сумма</span>
            <n-input-number
              v-model:value="amount"
              placeholder="0"
              :show-button="false"
              :min="0"
              style="width: 100%"
              class="amount-input"
            >
              <template #suffix>₸</template>
            </n-input-number>
          </label>
          <label v-if="type === 'transfer'" class="fld">
            <span>Комиссия <i class="opt">если есть</i></span>
            <n-input-number v-model:value="fee" placeholder="0" :show-button="false" :min="0" style="width: 100%">
              <template #suffix>₸</template>
            </n-input-number>
          </label>
        </div>
        <div v-if="type === 'transfer' && fee > 0" class="acc-bal">
          Со счёта спишется <b class="num">{{ fmtMoney((amount || 0) + fee) }}</b> — комиссия пойдёт в расходы
        </div>

        <div class="fld">
          <span>Дата</span>
          <DateTimeField v-model="date" />
        </div>

        <label class="fld">
          <span>Комментарий</span>
          <n-input
            type="textarea"
            v-model:value="comment"
            placeholder="Необязательно"
            :autosize="{ minRows: 1, maxRows: 4 }"
          />
        </label>

        <!-- Погашения долга -->
        <div v-if="type === 'debt' && debt" class="repay">
          <div class="repay-head">
            <b>{{ debt.direction === "lent" ? "Возвраты" : "Погашения" }}</b>
            <span v-if="debt.remaining <= 0 && wasForgiven" class="tag info"><Ic name="handshake" :size="12" /> Прощён</span>
            <span v-else-if="debt.remaining <= 0" class="tag pos"><Ic name="check" :size="12" /> Закрыт</span>
            <span v-else class="tag warn">Осталось {{ fmtMoney(debt.remaining) }}</span>
          </div>
          <div class="bar">
            <span :style="{ width: paidPercent + '%' }"></span>
          </div>
          <div class="repay-sub num">
            {{ fmtMoney(debt.amount - debt.remaining) }} из {{ fmtMoney(debt.amount) }}
          </div>

          <div v-if="debt.payments?.length" class="pays">
            <div v-for="p in debt.payments" :key="p.id" class="pay" :class="{ forgiven: p.forgiven }">
              <div class="pay-main">
                <div class="num pay-amt">
                  {{ fmtMoney(p.amount) }}
                  <span v-if="p.forgiven" class="tag info">прощено</span>
                </div>
                <div class="pay-sub">
                  {{ fmtDate(p.date) }}<template v-if="p.forgiven"> · без движения денег</template>
                  <template v-else-if="p.accountName"> · {{ p.accountName }}</template>
                  <template v-if="p.comment"> · {{ p.comment }}</template>
                </div>
              </div>
              <button type="button" class="ghost-btn sm" title="Удалить" @click="removePayment(p)">
                <Ic name="close" :size="16" />
              </button>
            </div>
          </div>

          <template v-if="debt.remaining > 0">
            <div v-if="!payOpen" class="repay-cta">
              <n-button secondary @click="openPay('pay')">
                <template #icon><Ic name="check" :size="18" /></template>
                {{ debt.direction === "lent" ? "Мне вернули" : "Я вернул" }}
              </n-button>
              <n-button secondary @click="openPay('forgive')">
                <template #icon><Ic name="handshake" :size="18" /></template>
                {{ debt.direction === "lent" ? "Простить" : "Мне простили" }}
              </n-button>
            </div>
            <div v-else class="pay-form">
              <div class="pay-form-title">
                <b>{{ payMode === "forgive" ? (debt.direction === "lent" ? "Простить долг" : "Мне простили") : debt.direction === "lent" ? "Возврат" : "Погашение" }}</b>
                <small v-if="payMode === 'forgive'">можно простить часть — деньги на счетах не изменятся</small>
              </div>
              <label class="fld">
                <span>Сумма</span>
                <n-input-number v-model:value="payAmount" :show-button="false" :min="0" :max="debt.remaining">
                  <template #suffix>₸</template>
                </n-input-number>
                <div class="quick">
                  <button type="button" @click="payAmount = debt.remaining">Весь остаток</button>
                  <button type="button" @click="payAmount = Math.round(debt.remaining / 2)">Половина</button>
                </div>
              </label>
              <label v-if="payMode === 'pay'" class="fld">
                <span>{{ debt.direction === "lent" ? "На счёт" : "Со счёта" }}</span>
                <n-select v-model:value="payAccount" :options="currentAccountOptions" />
              </label>
              <div class="fld">
                <span>Дата</span>
                <DateTimeField v-model="payDate" />
              </div>
              <div class="modal-actions">
                <n-button @click="payOpen = false">Отмена</n-button>
                <n-button type="primary" :loading="paying" @click="submitPay">
                  {{ payMode === "forgive" ? "Простить" : "Записать" }}
                </n-button>
              </div>
            </div>
          </template>
          <div class="hint small">
            Каждое погашение — отдельная запись со своей датой: остатки прошлых месяцев не меняются.
          </div>
        </div>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button
            v-if="transaction"
            type="error"
            secondary
            :disabled="saving"
            @click="confirmDelete"
          >
            <template #icon><Ic name="trash" :size="18" /></template>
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
import DateTimeField from "./DateTimeField.vue";
import PickList from "./PickList.vue";
import { ref, computed, watch } from "vue";
import { useMessage } from "naive-ui";
import {
  editDebt,
  editOperation,
  editTransfer,
  createDebt,
  createOperation,
  createTransfer,
  deleteDebt,
  deleteOperation,
  deleteTransfer,
  createDebtPayment,
  deleteDebtPayment,
  forgiveDebt,
  createLimit,
  createCategory,
  createPerson,
} from "../api";
import { msToLocalISO, fmtMoney, formatMonthYearShort } from "../utils";
import { confirm } from "../confirm";

const message = useMessage();

const props = defineProps({
  show: Boolean,
  transaction: Object,
  defaultType: {
    type: String,
    default: "expense",
  },
  accounts: {
    type: Array,
    default: () => [],
  },
  limits: {
    type: Array,
    default: () => [],
  },
  debts: {
    type: Array,
    default: () => [],
  },
  categories: { type: Array, default: () => [] }, // справочник (нужны источники дохода)
  people: { type: Array, default: () => [] },
  month: String, // MMYYYY текущего периода
});

const emit = defineEmits(["update:show", "updateAll", "registryChanged"]);

const show = ref(props.show);

watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));

const type = ref("expense");
const amount = ref(0);
const accountId = ref(null);
const category = ref("");
const debtFrom = ref("");
const personId = ref(null);
const incomeSourceId = ref(null);
const fee = ref(null);
const direction = ref("borrowed");
const accountToId = ref(null);
const limitId = ref(null);
const date = ref(Date.now());
// день последней созданной операции (просмотр старых записей его не меняет)
let lastCreatedDate = Date.now();
const comment = ref("");
const saving = ref(false);

const typeOptions = [
  { label: "Расход", value: "expense", icon: "arrowUp" },
  { label: "Доход", value: "income", icon: "arrowDown" },
  { label: "Поступление", value: "inflow", icon: "gift" },
  { label: "Перевод", value: "transfer", icon: "swap" },
  { label: "Долг", value: "debt", icon: "handshake" },
];
const OPERATION_TYPES = ["expense", "income", "inflow"];

// При редактировании можно менять тип только внутри «операций» (одна таблица)
function canSwitchTo(t) {
  const orig = props.transaction?.type;
  if (!orig) return true;
  if (OPERATION_TYPES.includes(orig)) return OPERATION_TYPES.includes(t);
  return t === orig;
}

const modalTitle = computed(() => {
  if (!props.transaction) return "Новая операция";
  if (type.value === "debt") return "Долг";
  return "Редактировать операцию";
});

// ---------- Списки выбора ----------
const shortMonth = (m) => (m ? formatMonthYearShort(m) : "");

const currentAccountOptions = computed(() =>
  props.accounts.map(({ id, name }) => ({ label: name, value: id })),
);

// если запись ссылается на счёт/план другого месяца — добавляем его в список
function withExtra(options, id, label) {
  if (!id || options.some((o) => o.value === id)) return options;
  return [...options, { value: id, label: label || "Счёт другого месяца" }];
}
const accountValues = computed(() => {
  const t = props.transaction;
  return withExtra(
    currentAccountOptions.value,
    t?.accountId,
    t?.accountName && `${t.accountName} · ${shortMonth(t.accountMonth)}`,
  );
});
const accountToValues = computed(() => {
  const t = props.transaction;
  return withExtra(
    currentAccountOptions.value,
    t?.accountToId,
    t?.accountToName && `${t.accountToName} · ${shortMonth(t.accountToMonth)}`,
  );
});
const limitValues = computed(() => {
  const t = props.transaction;
  const opts = props.limits
    .filter((l) => (l.kind || "expense") === "expense")
    .map((l) => ({
      label: l.name,
      value: l.id,
      sub: l.amount > 1 ? (l.amount - l.totalSpent >= 0 ? "ост. " + fmtWhole(l.amount - l.totalSpent) : "перерасход") : null,
    }));
  return withExtra(opts, t?.limitId, t?.limitName && `${t.limitName} · ${shortMonth(t.limitMonth)}`);
});
const fmtWhole = (n) => Math.round(n).toLocaleString("ru-RU") + " ₸";

const sourceValues = computed(() => {
  const opts = props.categories
    .filter((c) => c.kind === "income" && (!c.isArchived || c.id === incomeSourceId.value))
    .map((c) => ({ label: c.name, value: c.id }));
  const t = props.transaction;
  return withExtra(opts, t?.categoryId, t?.category);
});
const peopleValues = computed(() => {
  const opts = props.people
    .filter((p) => !p.isArchived || p.id === personId.value)
    .map((p) => ({
      label: p.name,
      value: p.id,
      sub: p.owed > 0 ? "должен мне " + fmtWhole(p.owed) : p.owe > 0 ? "я должен " + fmtWhole(p.owe) : null,
    }));
  const t = props.transaction;
  return withExtra(opts, t?.personId, t?.debtFrom);
});

// ---------- Создание записей справочника прямо из формы ----------
async function createExpenseCategory(name) {
  const r = await createLimit({ kind: "expense", name, amount: 0, month: props.month });
  emit("updateAll");
  limitId.value = r.id;
}
async function createSource(name) {
  const c = await createCategory({ kind: "income", name });
  emit("registryChanged");
  incomeSourceId.value = c.id;
}
async function createPersonInline(name) {
  const p = await createPerson({ name });
  emit("registryChanged");
  personId.value = p.id;
}

const selectedAccountBalance = computed(() => {
  const acc = props.accounts.find((a) => a.id === accountId.value);
  if (!acc) return null;
  return acc.opening + acc.balanceDiff;
});

// ---------- Заполнение формы ----------
const clearForm = () => {
  type.value = props.defaultType || "expense";
  amount.value = null;
  accountId.value = null;
  category.value = "";
  debtFrom.value = "";
  personId.value = null;
  incomeSourceId.value = null;
  fee.value = null;
  direction.value = "borrowed";
  accountToId.value = null;
  limitId.value = null;
  comment.value = "";
};

watch(
  [() => props.transaction, () => props.defaultType, () => props.show],
  ([t], [prevT] = []) => {
    if (!props.show) return;
    payOpen.value = false;
    if (!t) {
      clearForm();
    } else {
      type.value = t.type;
      amount.value = t.amount;
      accountId.value = t.accountId;
      category.value = t.category || "";
      debtFrom.value = t.debtFrom || "";
      personId.value = t.personId ?? null;
      incomeSourceId.value = t.type === "income" ? t.categoryId ?? null : null;
      fee.value = t.fee > 0 ? t.fee : null;
      direction.value = t.direction || "borrowed";
      accountToId.value = t.accountToId;
      limitId.value = t.limitId;
      date.value = new Date(String(t.date).replace(" ", "T")).valueOf();
      comment.value = t.comment || "";
    }
  },
  { immediate: true },
);

// При каждом открытии модалки для НОВОЙ операции день остаётся тем же, что был
// в прошлый раз (сохранение даты между созданиями), а время подтягивается текущее.
watch(
  () => props.show,
  (v) => {
    if (v && !props.transaction) {
      const d = new Date(lastCreatedDate);
      const now = new Date();
      d.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
      date.value = d.getTime();
    }
  },
);

// ---------- Погашения ----------
// свежие данные долга (после добавления погашения список обновляется)
const debt = computed(() => {
  const t = props.transaction;
  if (!t || t.type !== "debt") return null;
  return props.debts.find((d) => d.id === t.id) || t;
});
const paidPercent = computed(() =>
  debt.value?.amount > 0
    ? Math.min(100, ((debt.value.amount - debt.value.remaining) / debt.value.amount) * 100)
    : 0,
);
const fmtDate = (s) =>
  new Date(String(s).replace(" ", "T")).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

const payOpen = ref(false);
const payAmount = ref(0);
const payAccount = ref(null);
const payDate = ref(Date.now());
const paying = ref(false);

const payMode = ref("pay");

function openPay(mode) {
  const d = debt.value;
  payMode.value = mode;
  payAmount.value = d.remaining;
  // по умолчанию — счёт с тем же названием в текущем месяце
  const same = props.accounts.find((a) => a.name === d.accountName);
  payAccount.value = same?.id ?? props.accounts[0]?.id ?? null;
  payDate.value = Date.now();
  payOpen.value = true;
}

async function addPayment() {
  if (paying.value) return;
  if (!payAccount.value) return message.warning("Выберите счёт");
  if (!(payAmount.value > 0)) return message.warning("Укажите сумму");
  paying.value = true;
  try {
    await createDebtPayment(debt.value.id, {
      accountId: payAccount.value,
      amount: payAmount.value,
      date: msToLocalISO(payDate.value),
    });
    payOpen.value = false;
    emit("updateAll");
  } finally {
    paying.value = false;
  }
}

const wasForgiven = computed(() => !!debt.value?.payments?.some((p) => p.forgiven));

function submitPay() {
  return payMode.value === "forgive" ? forgive() : addPayment();
}

// Прощение — полное или частичное: деньги на счетах не меняются
async function forgive() {
  if (paying.value) return;
  if (!(payAmount.value > 0)) return message.warning("Укажите сумму");
  paying.value = true;
  try {
    await forgiveDebt(debt.value.id, { amount: payAmount.value, date: msToLocalISO(payDate.value) });
    payOpen.value = false;
    emit("updateAll");
  } finally {
    paying.value = false;
  }
}

async function removePayment(p) {
  if (p.forgiven) {
    const ok = await confirm({
      title: "Отменить прощение?",
      text: `Долг снова станет открытым с остатком ${fmtMoney(p.amount)}.`,
      ok: "Отменить прощение",
    });
    if (!ok) return;
    await deleteDebtPayment(p.id);
    emit("updateAll");
    return;
  }
  const ok = await confirm({
    title: "Удалить погашение?",
    text: `${fmtMoney(p.amount)} от ${fmtDate(p.date)} — остаток долга снова увеличится.`,
  });
  if (!ok) return;
  await deleteDebtPayment(p.id);
  emit("updateAll");
}

// ---------- Сохранение / удаление ----------
async function confirmDelete() {
  const what =
    type.value === "debt"
      ? "Долг и все его погашения будут удалены."
      : "Операция будет удалена без возможности восстановления.";
  const ok = await confirm({
    title: type.value === "debt" ? "Удалить долг?" : "Удалить операцию?",
    text: `${fmtMoney(props.transaction?.amount)} · ${what}`,
  });
  if (ok) await remove();
}

function close() {
  show.value = false;
}

// предупреждение без красной ошибки сервера
class Warn extends Error {}
const warn = (text) => new Warn(text);

async function save() {
  if (saving.value) return;
  saving.value = true;
  try {
    await doSave();
    if (!props.transaction) lastCreatedDate = date.value;
    emit("updateAll");
    close();
  } catch (e) {
    if (e instanceof Warn) message.warning(e.message);
    else throw e;
  } finally {
    saving.value = false;
  }
}

function payload() {
  const base = {
    accountId: accountId.value,
    amount: amount.value ?? 0,
    date: msToLocalISO(date.value),
    comment: comment.value,
  };
  switch (type.value) {
    case "debt":
      return { ...base, personId: personId.value, direction: direction.value };
    case "transfer":
      return { ...base, accountToId: accountToId.value, fee: fee.value ?? 0 };
    case "expense":
      return { ...base, type: "expense", limitId: limitId.value };
    case "income":
      return { ...base, type: "income", categoryId: incomeSourceId.value };
    default:
      return { ...base, type: type.value, category: category.value };
  }
}

async function doSave() {
  if (type.value === "expense" && !limitId.value) throw warn("Выберите категорию");
  if (type.value === "income" && !incomeSourceId.value) throw warn("Выберите источник дохода");
  if (type.value === "debt" && !personId.value) throw warn("Выберите человека");
  const body = payload();
  const id = props.transaction?.id;
  if (type.value === "debt") return id ? editDebt(id, body) : createDebt(body);
  if (type.value === "transfer") return id ? editTransfer(id, body) : createTransfer(body);
  return id ? editOperation(id, body) : createOperation(body);
}

async function remove() {
  if (saving.value) return;
  saving.value = true;
  try {
    const id = props.transaction?.id;
    const orig = props.transaction?.type;
    if (orig === "debt") await deleteDebt(id);
    else if (orig === "transfer") await deleteTransfer(id);
    else await deleteOperation(id);
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.types {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  margin: 0 -22px;
  padding: 0 22px 2px;
  scrollbar-width: none;
}
.types::-webkit-scrollbar {
  display: none;
}
.type-chip {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 13px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--surface);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
  cursor: pointer;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.type-chip:hover:not(:disabled) {
  border-color: var(--ink);
}
.type-chip:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.type-chip.on {
  color: #fff;
  border-color: transparent;
}
.type-chip.expense.on {
  background: var(--ink);
}
.type-chip.income.on {
  background: var(--pos);
}
.type-chip.inflow.on {
  background: var(--info);
}
.type-chip.transfer.on {
  background: #55575f;
}
.type-chip.debt.on {
  background: var(--warn);
}
.hint {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--info-soft);
  color: #1d3f8a;
  font-size: 13px;
  line-height: 1.4;
}
.hint.small {
  margin-top: 10px;
  padding: 0;
  background: none;
  color: var(--muted);
  font-size: 12px;
}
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
.acc-bal {
  margin-top: -6px;
  font-size: 12px;
  color: var(--muted);
}
.acc-bal b {
  color: var(--ink);
}
.amount-input :deep(input) {
  font-size: 18px;
  font-weight: 800;
}

/* Погашения */
.repay {
  padding: 14px;
  border-radius: 16px;
  background: var(--field);
  border: 1px solid var(--line);
}
.repay-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}
.bar {
  height: 8px;
  border-radius: 99px;
  background: #fff;
  box-shadow: inset 0 0 0 1px var(--line);
  overflow: hidden;
}
.bar > span {
  display: block;
  height: 100%;
  background: var(--pos);
  border-radius: 99px;
  transition: width 0.4s;
}
.repay-sub {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted);
}
.pays {
  margin-top: 10px;
  border-top: 1px solid var(--line);
}
.pay {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.pay-main {
  flex: 1;
  min-width: 0;
}
.pay-amt {
  font-weight: 800;
  font-size: 14px;
}
.pay-sub {
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ghost-btn.sm {
  width: 30px;
  height: 30px;
}
.repay-cta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 12px;
}
.pay-amt .tag {
  margin-left: 6px;
  vertical-align: 1px;
}
.pay.forgiven .pay-amt {
  color: var(--muted);
}
.pay-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed var(--line-strong);
}
.pay-form-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pay-form-title b {
  font-size: 14px;
}
.pay-form-title small {
  font-size: 12px;
  color: var(--muted);
}
.pay-form :deep(.n-input-number),
.pay-form :deep(.n-base-selection) {
  background: #fff;
}
.quick {
  display: flex;
  gap: 6px;
  margin-top: 2px;
}
.quick button {
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  border-radius: 99px;
  background: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink);
  cursor: pointer;
}
.fld-row.amt-fee {
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
}
</style>
