# Debroker

Личный трекер финансов: счета, доходы и расходы, переводы, долги и месячные планы (лимиты) с контролем остатка. Работает как PWA, данные хранятся локально в SQLite.

## Возможности

- Счета с начальным остатком и помесячным учётом
- Операции: расходы, доходы, переводы между счетами, долги
- Планы расходов по месяцам: потрачено, остаток, перерасход, общий план
- Аналитика и статистика за выбранный период
- Авторизация по JWT, несколько пользователей
- Установка как приложение (PWA)

## Стек

- Backend: Node.js, Express, SQLite
- Frontend: Vue 3, Vite, Naive UI, Chart.js

## Запуск

```bash
cd debroker
npm install
cd debroker-front
npm install
npm run build   # сборка попадает в debroker/.public
cd ..
npm start
```

Приложение откроется на http://localhost:4242.

Для разработки фронтенда: `npm run dev` в `debroker-front` (запросы к `/api` проксируются на `localhost:4242`).

## Настройка

Создайте файл `debroker/.env`:

```env
SECRET_KEY=длинная_случайная_строка
USERS_JSON={"user":"<хеш пароля>"}
PORT=4242
HOST=0.0.0.0
```

Хеш пароля генерируется командой `npm run hash-password -- "мой пароль"`.

## Структура

```
debroker/
  index.js            API и раздача фронтенда
  auth.js             авторизация
  db/database.js      схема SQLite
  debroker-front/     Vue-приложение
```
