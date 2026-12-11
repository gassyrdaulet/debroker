<template>
  <n-modal v-model:show="show" :mask-closable="false">
    <n-card class="modal" :title="limit?.name || ''" closable @close="close">
      <div v-if="limit" class="form">
        <div class="kind">
          <span class="tag" :class="isIncome ? 'pos' : 'neg'">
            {{ isIncome ? "Источник дохода" : "Категория расходов" }}
          </span>
          <span class="muted">{{ isIncome ? "получено" : "потрачено" }} {{ fmtMoney(limit.totalSpent) }} · {{ limit.opsCount || 0 }} {{ plural(limit.opsCount || 0) }}</span>
        </div>

        <label class="fld">
          <span>План на месяц <i class="opt">необязательно</i></span>
          <n-input-number
            v-model:value="amount"
            :placeholder="isIncome ? 'Без плана — только учёт' : 'Без плана — только учёт трат'"
            :show-button="false"
            :min="0"
            style="width: 100%"
          >
            <template #suffix>₸</template>
          </n-input-number>
        </label>

        <label class="switch-row">
          <div>
            <b><Ic name="repeat" :size="15" /> {{ isIncome ? "Постоянный источник" : "Постоянная категория" }}</b>
            <small>Отмечается сама при переносе и добавлении в новый месяц</small>
          </div>
          <n-switch v-model:value="recurring" />
        </label>

        <button type="button" class="reg-link" @click="openRegistry">
          <Ic name="book" :size="16" />
          <span>Переименовать, объединить, история — в справочнике</span>
          <Ic name="chevronRight" :size="16" />
        </button>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button type="error" secondary :disabled="saving" @click="confirmDelete">
            Убрать из месяца
          </n-button>
          <div class="grow"></div>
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
import { confirm } from "../confirm";
import { deleteLimit, editLimit } from "../api";
import { fmtMoney } from "../utils";

const props = defineProps({
  show: Boolean,
  limit: Object,
});

const emit = defineEmits(["update:show", "updateAll", "openRegistry"]);

const show = ref(props.show);
watch(
  () => props.show,
  (v) => (show.value = v),
);
watch(show, (v) => emit("update:show", v));

const isIncome = computed(() => props.limit?.kind === "income");
const amount = ref(null);
const recurring = ref(false);
const saving = ref(false);

watch(
  () => [props.limit, props.show],
  ([l]) => {
    if (!l) return;
    amount.value = l.amount > 1 ? l.amount : null;
    recurring.value = !!l.recurring;
  },
  { immediate: true },
);

function plural(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return "запись";
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return "записи";
  return "записей";
}

function close() {
  show.value = false;
}

function openRegistry() {
  emit("openRegistry", props.limit);
  close();
}

async function confirmDelete() {
  const ok = await confirm({
    title: "Убрать из месяца?",
    text: `«${props.limit?.name}» пропадёт из плана этого месяца, но останется в справочнике. Записи по ней не удалятся.`,
    ok: "Убрать",
  });
  if (!ok || saving.value) return;
  saving.value = true;
  try {
    await deleteLimit(props.limit.id);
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
    await editLimit(props.limit.id, { amount: amount.value ?? 0, recurring: recurring.value });
    emit("updateAll");
    close();
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.kind {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.reg-link {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--surface);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}
.reg-link span {
  flex: 1;
}
.reg-link:hover {
  border-color: var(--ink);
}
</style>
