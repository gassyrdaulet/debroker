<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card
      class="modal"
      :title="limit ? 'Редактировать категорию' : 'Новая категория'"
      closable
      @close="close"
    >
      <div class="form">
        <label class="fld">
          <span>Название</span>
          <n-input v-model:value="name" placeholder="Например, Продукты" />
        </label>

        <label class="fld">
          <span>План на месяц <i class="opt">необязательно</i></span>
          <n-input-number
            v-model:value="amount"
            placeholder="Без плана — только учёт трат"
            :show-button="false"
            :min="0"
            style="width: 100%"
          >
            <template #suffix>₸</template>
          </n-input-number>
        </label>

        <div class="fld">
          <span>Месяц</span>
          <MonthGrid v-model="period" />
        </div>

        <label class="switch-row">
          <div>
            <b><Ic name="repeat" :size="15" /> Постоянная категория</b>
            <small>Копируется в следующий месяц при переносе</small>
          </div>
          <n-switch v-model:value="recurring" />
        </label>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button
            v-if="limit"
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
import MonthGrid from "./MonthGrid.vue";
import { ref, watch } from "vue";
import { monthYearToMs, msToMMyyyy } from "../utils";
import { confirm } from "../confirm";
import { createLimit, deleteLimit, editLimit } from "../api";

const props = defineProps({
  show: Boolean,
  limit: Object,
});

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
const recurring = ref(false);
const period = ref(firstDay.valueOf());
const saving = ref(false);

watch(
  () => [props.limit, props.show],
  ([l]) => {
    if (!l) {
      id.value = null;
      name.value = "";
      amount.value = null;
      recurring.value = false;
      period.value = firstDay.valueOf();
    } else {
      id.value = l.id;
      name.value = l.name;
      amount.value = l.amount > 1 ? l.amount : null;
      recurring.value = !!l.recurring;
      period.value = monthYearToMs(l.month);
    }
  },
  { immediate: true },
);

async function confirmDelete() {
  const ok = await confirm({
    title: "Удалить категорию?",
    text: `«${props.limit?.name}» исчезнет из списка категорий. Расходы по ней останутся.`,
  });
  if (ok) await deleteFunc();
}

function close() {
  show.value = false;
}

async function deleteFunc() {
  if (saving.value) return;
  saving.value = true;
  try {
    await deleteLimit(props.limit?.id);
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
    const body = {
      name: name.value,
      month: msToMMyyyy(period.value),
      amount: amount.value ?? 0,
      recurring: recurring.value,
    };
    if (props.limit) await editLimit(props.limit.id, body);
    else await createLimit(body);
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}
</script>
