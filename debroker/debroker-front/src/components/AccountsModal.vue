<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card
      class="modal"
      :title="account ? 'Редактировать счет' : 'Создать счет'"
      closable
      @close="close"
    >
      <n-space vertical size="large">
        <n-input v-model:value="name" placeholder="Название счета" />

        <n-input-number
          v-model:value="balance"
          placeholder="Начальный баланс"
          style="width: 100%"
        />

        <MonthGrid v-model="period" />
      </n-space>

      <template #footer>
        <n-space justify="end">
          <n-button v-if="account" type="error" :disabled="saving" @click="confirmDelete">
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
import MonthGrid from "./MonthGrid.vue";
import { ref, watch } from "vue";
import { monthYearToMs, msToMMyyyy } from "../utils";
import { useDialog } from "naive-ui";
import { createAccount, deleteAccount, editAccount } from "../api";

const props = defineProps({
  show: Boolean,
  account: Object,
});

const dialog = useDialog();

const emit = defineEmits(["update:show", "updateAll"]);

const show = ref(props.show);

watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));

const today = new Date();
const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

const id = ref(null);
const name = ref("");
const balance = ref(0);
const period = ref(firstDay.valueOf());
const saving = ref(false);

watch(
  () => props.account,
  (a) => {
    if (!a) {
      id.value = null;
      name.value = "";
      balance.value = 0;
      period.value = firstDay.valueOf();
    } else {
      id.value = a.id;
      name.value = a.name;
      balance.value = a.opening;
      period.value = monthYearToMs(a.month);
    }
  },
  { immediate: true },
);

function confirmDelete() {
  dialog.error({
    title: "Подтверждение",
    content: "Вы уверены что хотите удалить этот счет?",
    positiveText: "Да",
    negativeText: "Нет",
    onPositiveClick: deleteFunc,
  });
}

function close() {
  show.value = false;
}

async function deleteFunc() {
  if (saving.value) return;
  saving.value = true;
  try {
    const accountId = props.account?.id;
    await deleteAccount(accountId);
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}

async function save() {
  if (saving.value) return;
  saving.value = true;
  try {
    if (props.account) {
      const accountId = props.account.id;
      await editAccount(accountId, {
        name: name.value,
        month: msToMMyyyy(period.value),
        opening: balance.value,
      });
    } else {
      await createAccount({
        name: name.value,
        month: msToMMyyyy(period.value),
        opening: balance.value,
      });
    }
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}
</script>
