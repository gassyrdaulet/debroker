<template>
  <div class="login-form">
    <n-card title="Авторизация">
      <form @submit.prevent="login">
        <n-space vertical :size="20">
          <n-space vertical>
            <n-input
              v-model:value="username"
              placeholder="Имя пользователя"
              :input-props="{ autocomplete: 'username' }"
            />
            <n-input
              v-model:value="password"
              type="password"
              show-password-on="click"
              placeholder="Пароль"
              :input-props="{ autocomplete: 'current-password' }"
            />
          </n-space>

          <n-button
            type="primary"
            attr-type="submit"
            native
            :loading="loading"
            block
          >
            Войти
          </n-button>
        </n-space>
      </form>
    </n-card>
  </div>
</template>

<script setup>
import { ref } from "vue";
import { useMessage } from "naive-ui";
import { login as loginApi } from "../api";

const emit = defineEmits(["setIsAuth"]);
const message = useMessage();
const loading = ref(false);
const username = ref("");
const password = ref("");

async function login() {
  loading.value = true;

  try {
    const data = await loginApi(username.value, password.value);
    const { token, username: _username } = data;
    localStorage.setItem("token", token);
    localStorage.setItem("username", _username);
    emit("setIsAuth", true);
  } catch (e) {
    const error = e.response?.data?.error;
    message?.error(
      `Ошибка авторизации: ${typeof error === "string" ? error : e.message}`,
    );
  } finally {
    loading.value = false;
  }
}
</script>
