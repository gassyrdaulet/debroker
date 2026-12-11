<template>
  <n-modal v-model:show="show" :mask-closable="false" :auto-focus="false">
    <n-card class="modal" title="Перенос плана на следующий месяц" closable @close="show = false">
      <div v-if="loading" class="center pad"><n-spin /></div>

      <div v-else-if="data" class="form">
        <div class="route">
          <span>{{ label(data.month) }}</span>
          <Ic name="forward" :size="18" />
          <span>{{ label(data.next) }}</span>
        </div>

        <!-- Категории и источники месяца -->
        <div v-for="g in groups" :key="g.kind" class="block">
          <div class="block-head">
            <b>{{ g.title }}</b>
            <small>копируются с тем же планом; <Ic name="repeat" :size="11" /> постоянные отмечены сами</small>
          </div>
          <div v-if="!g.items.length" class="none">{{ g.empty }}</div>
          <label v-for="p in g.items" :key="p.id" class="item" :class="{ disabled: p.exists }">
            <n-checkbox v-model:checked="planSel[p.id]" :disabled="p.exists" />
            <div class="item-main">
              <div class="item-name">
                {{ p.name }}
                <Ic v-if="p.recurring" name="repeat" :size="12" class="rec" />
              </div>
              <div class="item-sub">{{ p.exists ? "уже есть в следующем месяце" : "будет добавлена" }}</div>
            </div>
            <b class="num">{{ p.amount > 1 ? fmtMoney(p.amount) : "без плана" }}</b>
          </label>
        </div>

        <div class="note">
          <Ic name="handshake" :size="16" />
          <span>
            Счета и долги переносить не нужно: остатки счетов и непогашенные долги
            сами переходят в следующие месяцы.
          </span>
        </div>
      </div>

      <template #footer>
        <div class="modal-actions">
          <n-button @click="show = false">Отмена</n-button>
          <n-button
            type="primary"
            :disabled="!data || selectedCount === 0"
            :loading="saving"
            @click="apply"
          >
            Перенести{{ selectedCount ? ` (${selectedCount})` : "" }}
          </n-button>
        </div>
      </template>
    </n-card>
  </n-modal>
</template>

<script setup>
import { ref, reactive, computed, watch } from "vue";
import { useMessage } from "naive-ui";
import { getRollover, doRollover } from "../api";
import { fmtMoney, formatMonthYear } from "../utils";

const props = defineProps({ show: Boolean, month: String });
const emit = defineEmits(["update:show", "done"]);
const message = useMessage();

const show = computed({
  get: () => props.show,
  set: (v) => emit("update:show", v),
});

const loading = ref(false);
const saving = ref(false);
const data = ref(null);
const planSel = reactive({});

const label = (m) => formatMonthYear(m);

watch(
  () => props.show,
  async (v) => {
    if (v) saving.value = false;
    if (!v || !props.month) return;
    loading.value = true;
    data.value = null;
    try {
      const d = await getRollover(props.month);
      for (const k of Object.keys(planSel)) delete planSel[k];
      d.plans.forEach((p) => (planSel[p.id] = !p.exists && !!p.recurring));
      data.value = d;
    } finally {
      loading.value = false;
    }
  },
);

const groups = computed(() => {
  const plans = data.value?.plans || [];
  return [
    { kind: "expense", title: "Категории расходов", empty: "В этом месяце нет категорий", items: plans.filter((p) => p.kind !== "income") },
    { kind: "income", title: "Источники дохода", empty: "В этом месяце нет плана доходов", items: plans.filter((p) => p.kind === "income") },
  ];
});

const selectedCount = computed(() => {
  if (!data.value) return 0;
  return data.value.plans.filter((p) => planSel[p.id] && !p.exists).length;
});

async function apply() {
  if (saving.value) return;
  saving.value = true;
  try {
    const r = await doRollover({
      month: data.value.month,
      planIds: data.value.plans.filter((p) => planSel[p.id]).map((p) => p.id),
    });
    const parts = [];
    if (r.createdPlans) parts.push(`категорий: ${r.createdPlans}`);
    message.success(`Перенесено в ${label(r.next)}` + (parts.length ? ` — ${parts.join(", ")}` : ""), {
      duration: 4000,
    });
    emit("done", data.value.month);
    show.value = false;
  } catch (e) {
    saving.value = false;
    throw e;
  }
}
</script>

<style scoped>
.pad {
  padding: 30px 0;
}
.route {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px;
  border-radius: 14px;
  background: var(--ink);
  color: #fff;
  font-weight: 800;
  font-size: 15px;
}
.block {
  border: 1px solid var(--line);
  border-radius: 16px;
  overflow: hidden;
}
.block-head {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 10px 14px;
  background: var(--field);
  border-bottom: 1px solid var(--line);
}
.block-head b {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
}
.block-head small {
  font-size: 12px;
  color: var(--muted);
}
.none {
  padding: 14px;
  font-size: 13px;
  color: var(--muted);
}
.item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  border-top: 1px solid var(--line-soft);
  cursor: pointer;
}
.item:first-of-type {
  border-top: 0;
}
.item.disabled {
  cursor: default;
  opacity: 0.55;
}
.item-main {
  flex: 1;
  min-width: 0;
}
.item-name {
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.item-sub {
  font-size: 12px;
  color: var(--muted);
}
.item-sub.diff {
  color: var(--warn);
  font-weight: 600;
}
.item b {
  white-space: nowrap;
}
.rec {
  margin-left: 3px;
  vertical-align: -1px;
  color: var(--muted);
}
.note {
  display: flex;
  gap: 10px;
  padding: 12px;
  border-radius: 12px;
  background: var(--warn-soft);
  color: #6b4300;
  font-size: 13px;
  line-height: 1.4;
}
.note svg {
  flex-shrink: 0;
  margin-top: 1px;
}
</style>
