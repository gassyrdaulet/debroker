<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card
      class="modal"
      :title="transaction ? 'Редактировать операцию' : 'Создать операцию'"
      closable
      @close="close"
    >
      <n-space vertical size="large">
        <n-select
          v-model:value="type"
          :options="typeOptions"
          placeholder="Тип операции"
          :disabled="transaction"
        />

        <n-select
          v-model:value="limitId"
          :options="limitValues"
          placeholder="План"
          v-if="type === 'expense'"
        />

        <n-input
          v-model:value="category"
          placeholder="Категория дохода"
          v-if="type === 'income'"
        />

        <n-select
          v-model:value="direction"
          :options="directionOptions"
          placeholder="Направление долга"
          v-if="type === 'debt'"
        />

        <n-input
          v-model:value="debtFrom"
          :placeholder="direction === 'lent' ? 'Одолжил кому' : 'Занял у'"
          v-if="type === 'debt'"
        />

        <div>
          <n-select
            v-model:value="accountId"
            :options="accountValues"
            placeholder="Счет"
          />
          <n-text
            v-if="type === 'expense' && selectedAccountBalance !== null"
            depth="3"
            style="font-size: 12px; display: block; margin-top: 4px"
          >
            Баланс счёта: {{ selectedAccountBalance.toLocaleString() }} ₸
          </n-text>
        </div>

        <n-select
          v-model:value="accountToId"
          :options="accountToValues"
          placeholder="На счет"
          v-if="type === 'transfer'"
        />

        <n-input-number
          v-model:value="amount"
          placeholder="Сумма"
          style="width: 100%"
        />

        <n-checkbox v-if="type === 'debt'" v-model:checked="paid">
          Оплачено
        </n-checkbox>

        <DateTimeField v-model="date" />

        <n-input
          type="textarea"
          v-model:value="comment"
          placeholder="Комментарий"
        />
      </n-space>

      <template #footer>
        <n-space justify="end">
          <n-button
            v-if="transaction"
            type="error"
            :disabled="saving"
            @click="confirmDelete"
          >
            Удалить
          </n-button>

          <n-button type="primary" :loading="saving" :disabled="saving" @click="save">
            Сохранить
          </n-button>
        </n-space>
      </template>
    </n-card>
  </n-modal>
</template>

<script setup>
import DateTimeField from "./DateTimeField.vue";
import { ref, computed, watch } from "vue";
import { useDialog } from "naive-ui";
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
} from "../api";
import { msToLocalISO } from "../utils";

const dialog = useDialog();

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
});

const emit = defineEmits(["update:show", "updateAll"]);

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
const direction = ref("borrowed");
const accountToId = ref(null);
const paid = ref(false);
const limitId = ref(null);
const date = ref(Date.now());
const comment = ref("");
const accountValues = ref([]);
const accountToValues = ref([]);
const limitValues = ref([]);
const saving = ref(false);

const selectedAccountBalance = computed(() => {
  const acc = props.accounts.find((a) => a.id === accountId.value);
  if (!acc) return null;
  return acc.opening + acc.balanceDiff;
});

const typeOptions = [
  { label: "Расход", value: "expense" },
  { label: "Доход", value: "income" },
  { label: "Перевод", value: "transfer" },
  { label: "Долг", value: "debt" },
];

const directionOptions = [
  { label: "Занял (мой долг)", value: "borrowed" },
  { label: "Одолжил (мне должны)", value: "lent" },
];

watch(
  [() => props.limits, () => props.accounts],
  () => {
    accountValues.value = props.accounts.map(({ id, name }) => ({
      label: name,
      value: id,
    }));

    accountToValues.value = props.accounts.map(({ id, name }) => ({
      label: name,
      value: id,
    }));

    limitValues.value = props.limits.map(({ id, name }) => ({
      label: name,
      value: id,
    }));
  },
  { immediate: true },
);

const clearForm = () => {
  type.value = props.defaultType || "expense";
  amount.value = 0;
  accountId.value = null;
  category.value = "";
  debtFrom.value = "";
  direction.value = "borrowed";
  accountToId.value = null;
  paid.value = false;
  limitId.value = null;
  comment.value = "";
  accountValues.value = props.accounts.map(({ id, name }) => ({
    label: name,
    value: id,
  }));
  accountToValues.value = props.accounts.map(({ id, name }) => ({
    label: name,
    value: id,
  }));
  limitValues.value = props.limits.map(({ id, name }) => ({
    label: name,
    value: id,
  }));
};

watch(
  [() => props.transaction, () => props.defaultType],
  ([t]) => {
    if (!t) {
      clearForm();
    } else {
      type.value = t.type;
      amount.value = t.amount;
      accountId.value = t.accountId;
      category.value = t.category;
      debtFrom.value = t.debtFrom;
      direction.value = t.direction || "borrowed";
      accountToId.value = t.accountToId;
      paid.value = t.paid === 1;
      limitId.value = t.limitId;
      date.value = t.date;
      comment.value = t.comment;
      accountValues.value = props.accounts
        .map(({ id, name }) => ({ label: name, value: id }))
        .filter(({ value }) => t.accountId !== value);
      accountValues.value.push({ value: t.accountId, label: t.accountName });
      accountToValues.value = props.accounts
        .map(({ id, name }) => ({ label: name, value: id }))
        .filter(({ value }) => t.accountToId !== value);
      accountToValues.value.push({
        value: t.accountToId,
        label: t.accountToName,
      });
      limitValues.value = props.limits
        .map(({ id, name }) => ({ label: name, value: id }))
        .filter(({ value }) => t.limitId !== value);
      limitValues.value.push({ value: t.limitId, label: t.limitName });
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
      const d = new Date(date.value);
      const now = new Date();
      d.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());
      date.value = d.getTime();
    }
  },
);

function confirmDelete() {
  dialog.error({
    title: "Подтверждение",
    content: "Вы уверены что хотите удалить эту операцию?",
    positiveText: "Да",
    negativeText: "Нет",
    onPositiveClick: remove,
  });
}

function close() {
  show.value = false;
}

async function save() {
  if (saving.value) return;
  saving.value = true;
  try {
    await doSave();
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}

async function doSave() {
  if (props.transaction) {
    const transactionId = props.transaction.id;
    switch (type.value) {
      case "debt":
        await editDebt(transactionId, {
          debtFrom: debtFrom.value,
          direction: direction.value,
          paid: paid.value ? 1 : 0,
          accountId: accountId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
      case "transfer":
        await editTransfer(transactionId, {
          accountId: accountId.value,
          accountToId: accountToId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
      case "expense":
        await editOperation(transactionId, {
          type: type.value,
          limitId: limitId.value,
          accountId: accountId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
      case "income":
        await editOperation(transactionId, {
          type: type.value,
          category: category.value,
          accountId: accountId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
    }
  } else {
    switch (type.value) {
      case "debt":
        await createDebt({
          debtFrom: debtFrom.value,
          direction: direction.value,
          paid: paid.value ? 1 : 0,
          accountId: accountId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
      case "transfer":
        await createTransfer({
          accountId: accountId.value,
          accountToId: accountToId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
      case "expense":
        await createOperation({
          type: type.value,
          limitId: limitId.value,
          accountId: accountId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
      case "income":
        await createOperation({
          type: type.value,
          category: category.value,
          accountId: accountId.value,
          amount: amount.value,
          date: msToLocalISO(date.value),
          comment: comment.value,
        });
        break;
    }
  }
}

async function remove() {
  if (saving.value) return;
  saving.value = true;
  try {
    await doRemove();
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}

async function doRemove() {
  const transactionId = props.transaction?.id;
  switch (type.value) {
    case "debt":
      await deleteDebt(transactionId);
      break;
    case "transfer":
      await deleteTransfer(transactionId);
      break;
    case "expense":
    case "income":
      await deleteOperation(transactionId);
      break;
  }
}
</script>
