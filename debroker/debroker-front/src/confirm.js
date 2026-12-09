import { reactive } from "vue";

// Единое окно подтверждения: await confirm({...}) → true / false
export const confirmState = reactive({
  show: false,
  title: "",
  text: "",
  ok: "Удалить",
  cancel: "Отмена",
  tone: "danger", // danger | neutral
  icon: "trash",
  resolve: null,
});

export function confirm(opts = {}) {
  if (confirmState.resolve) confirmState.resolve(false);
  return new Promise((resolve) => {
    Object.assign(confirmState, {
      title: "",
      text: "",
      ok: "Удалить",
      cancel: "Отмена",
      tone: "danger",
      icon: "trash",
      ...opts,
      resolve,
      show: true,
    });
  });
}

export function settleConfirm(value) {
  const r = confirmState.resolve;
  confirmState.resolve = null;
  confirmState.show = false;
  if (r) r(value);
}
