import { createApp } from "vue";
import Ic from "./components/Ic.vue";
import MoneyInput from "./components/MoneyInput.vue";
import App from "./App.vue";

import {
  create,
  NButton,
  NCard,
  NDivider,
  NForm,
  NIcon,
  NInput,
  NSpace,
  NGrid,
  NGi,
  NStatistic,
  NText,
  NH1,
  NH3,
  NH4,
  NTab,
  NTabs,
  NTabPane,
  NList,
  NListItem,
  NProgress,
  NConfigProvider,
  NMessageProvider,
  NDialogProvider,
  NSelect,
  NModal,
  NDatePicker,
  NInputNumber,
  NLoadingBarProvider,
  NSpin,
  NEmpty,
  NEllipsis,
  NCheckbox,
  NVirtualList,
  NSwitch,
} from "naive-ui";

const naive = create({
  components: [
    NButton,
    NCard,
    NDivider,
    NForm,
    NIcon,
    NInput,
    NInputNumber,
    NSpace,
    NGrid,
    NGi,
    NStatistic,
    NText,
    NH1,
    NH3,
    NH4,
    NTab,
    NTabs,
    NTabPane,
    NList,
    NListItem,
    NProgress,
    NConfigProvider,
    NMessageProvider,
    NDialogProvider,
    NLoadingBarProvider,
    NDatePicker,
    NSelect,
    NEmpty,
    NSpin,
    NEllipsis,
    NCheckbox,
    NModal,
    NVirtualList,
    NSwitch,
  ],
});

const app = createApp(App);

app.use(naive);

app.component("Ic", Ic);
app.component("MoneyInput", MoneyInput);
app.mount("#app");
