// Использование: npm run hash-password -- "мой пароль"
import { hashPassword } from "../auth.js";

const password = process.argv[2];
if (!password) {
  console.error('Укажите пароль: npm run hash-password -- "мой пароль"');
  process.exit(1);
}
console.log(hashPassword(password));
console.log('\nВставьте результат вместо пароля в USERS_JSON в файле .env, например:');
console.log('USERS_JSON={"username":"<хэш выше>"}');
