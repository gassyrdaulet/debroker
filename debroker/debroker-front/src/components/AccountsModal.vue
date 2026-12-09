<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card
      class="modal"
      :title="account ? 'Редактировать счёт' : 'Новый счёт'"
      closable
      @close="close"
    >
      <div class="form">
        <label class="fld">
          <span>Название</span>
          <n-input v-model:value="name" placeholder="Например, Kaspi Gold" />
        </label>

        <label class="fld">
          <span>Остаток на начало месяца</span>
          <n-input-number
            v-model:value="balance"
            placeholder="0"
            :show-button="false"
            style="width: 100%"
          >
            <template #suffix>₸</template>
          </n-input-number>
        </label>

        <div class="fld">
          <span>Месяц</span>
          <MonthGrid v-model="period" />
        </div>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button
            v-if="account"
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
import { createAccount, deleteAccount, editAccount } from "../api";

const props = defineProps({
  show: Boolean,
  account: Object,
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

const name = ref("");
const balance = ref(0);
const period = ref(firstDay.valueOf());
const saving = ref(false);

watch(
  () => [props.account, props.show],
  ([a]) => {
    if (!a) {
      name.value = "";
      balance.value = 0;
      period.value = firstDay.valueOf();
    } else {
      name.value = a.name;
      balance.value = a.opening;
      period.value = monthYearToMs(a.month);
    }
  },
  { immediate: true },
);

async function confirmDelete() {
  const ok = await confirm({
    title: "Удалить счёт?",
    text: `Счёт «${props.account?.name}» за этот месяц будет удалён.`,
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
    await deleteAccount(props.account?.id);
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
      opening: balance.value ?? 0,
    };
    if (props.account) await editAccount(props.account.id, body);
    else await createAccount(body);
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}
</script>
