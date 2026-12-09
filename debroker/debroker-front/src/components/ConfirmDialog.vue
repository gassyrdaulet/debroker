<template>
  <n-modal :show="state.show" :mask-closable="true" @update:show="(v) => !v && settleConfirm(false)">
    <div class="cf" role="alertdialog" :class="state.tone" @keydown.enter="settleConfirm(true)">
      <div class="cf-icon">
        <Ic :name="state.icon" :size="24" />
      </div>
      <div class="cf-title">{{ state.title }}</div>
      <div v-if="state.text" class="cf-text">{{ state.text }}</div>
      <div class="cf-actions">
        <button type="button" class="cf-btn cf-cancel" @click="settleConfirm(false)">
          {{ state.cancel }}
        </button>
        <button type="button" class="cf-btn cf-ok" @click="settleConfirm(true)">
          {{ state.ok }}
        </button>
      </div>
    </div>
  </n-modal>
</template>

<script setup>
import { confirmState as state, settleConfirm } from "../confirm";
</script>

<style scoped>
.cf {
  width: 340px;
  max-width: calc(100vw - 40px);
  padding: 26px 22px 20px;
  border-radius: 24px;
  background: var(--surface);
  box-shadow: 0 24px 60px -12px rgba(0, 0, 0, 0.45);
  text-align: center;
}
.cf-icon {
  width: 56px;
  height: 56px;
  margin: 0 auto 14px;
  display: grid;
  place-items: center;
  border-radius: 18px;
  background: var(--neg-soft);
  color: var(--neg);
}
.neutral .cf-icon {
  background: var(--field);
  color: var(--ink);
}
.cf-title {
  font-size: 18px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--ink);
}
.cf-text {
  margin-top: 6px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--muted);
}
.cf-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 22px;
}
.cf-btn {
  height: 48px;
  border: 0;
  border-radius: 14px;
  font: inherit;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
  transition: filter 0.15s, transform 0.1s;
}
.cf-btn:active {
  transform: scale(0.98);
}
.cf-cancel {
  background: var(--field);
  color: var(--ink);
  box-shadow: inset 0 0 0 1px var(--line);
}
.cf-cancel:hover {
  filter: brightness(0.96);
}
.cf-ok {
  background: var(--neg);
  color: #fff;
}
.neutral .cf-ok {
  background: var(--ink);
}
.cf-ok:hover {
  filter: brightness(1.1);
}
</style>
