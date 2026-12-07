<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card
      class="modal"
      :title="limit ? 'Редактировать план' : 'Создать план'"
      closable
      @close="close"
    >
      <n-space vertical size="large">
        <n-input v-model:value="name" placeholder="Название плана" />

        <n-input-number
          v-model:value="amount"
          placeholder="Сумма плана"
          style="width: 100%"
        />

        <MonthGrid v-model="period" />
      </n-space>

      <template #footer>
        <n-space justify="end">
          <n-button v-if="limit" type="error" :disabled="saving" @click="confirmDelete">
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
import { createLimit, deleteLimit, editLimit } from "../api";

const props = defineProps({
  show: Boolean,
  limit: Object,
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
const amount = ref(0);
const period = ref(firstDay.valueOf());
const saving = ref(false);

watch(
  () => props.limit,
  (l) => {
    if (!l) {
      id.value = null;
      name.value = "";
      amount.value = 0;
      period.value = firstDay.valueOf();
    } else {
      id.value = l.id;
      name.value = l.name;
      amount.value = l.amount;
      period.value = monthYearToMs(l.month);
    }
  },
  { immediate: true },
);

function confirmDelete() {
  dialog.error({
    title: "Подтверждение",
    content: "Вы уверены что хотите удалить этот план?",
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
    const limitId = props.limit?.id;
    await deleteLimit(limitId);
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
    if (props.limit) {
      const limitId = props.limit.id;
      await editLimit(limitId, {
        name: name.value,
        month: msToMMyyyy(period.value),
        amount: amount.value,
      });
    } else {
      await createLimit({
        name: name.value,
        month: msToMMyyyy(period.value),
        amount: amount.value,
      });
    }
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}
</script>
