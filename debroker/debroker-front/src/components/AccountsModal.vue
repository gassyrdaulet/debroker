<template>
  <n-modal v-model:show="show" :mask-closable="false" :auto-focus="false">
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
          <MoneyInput v-model:value="balance" allow-negative />
        </label>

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
          <small class="note">Цвет сохранится у счёта во всех месяцах</small>
        </div>

        <label class="switch-row">
          <div>
            <b><Ic name="check" :size="15" /> Счёт по умолчанию</b>
            <small>Сразу выбирается в новых операциях</small>
          </div>
          <n-switch v-model:value="isDefault" />
        </label>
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
import { ref, watch, computed } from "vue";
import { CARD_COLORS, accountTheme, fmtMoney } from "../utils";
import { confirm } from "../confirm";
import { createAccount, deleteAccount, editAccount } from "../api";

const props = defineProps({
  show: Boolean,
  account: Object,
  month: String, // MMYYYY — текущий месяц периода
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

const previewStyle = computed(() => {
  const [c1, c2] = accountTheme({ name: name.value, color: color.value });
  return { background: `linear-gradient(135deg, ${c1}, ${c2})` };
});

watch(
  () => [props.account, props.show],
  ([a]) => {
    if (!a) {
      name.value = "";
      balance.value = 0;
      color.value = null;
      isDefault.value = false;
    } else {
      name.value = a.name;
      balance.value = a.opening;
      color.value = a.color || null;
      isDefault.value = !!a.isDefault;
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
  } catch (e) {
    saving.value = false;
    throw e;
  }
}

async function save() {
  if (saving.value) return;
  saving.value = true;
  try {
    const body = {
      name: name.value,
      month: props.account?.month || props.month,
      opening: balance.value ?? 0,
      color: color.value,
      isDefault: isDefault.value,
    };
    if (props.account) await editAccount(props.account.id, body);
    else await createAccount(body);
    emit("updateAll");
    close();
  } catch (e) {
    saving.value = false;
    throw e;
  }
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
</style>
