import crypto from "node:crypto";

// Пароль в .env может быть:
//   - обычным текстом:          "secret"
//   - scrypt-хэшем (рекомендуется): "scrypt$<соль hex>$<хэш hex>", см. npm run hash-password
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

export function verifyPassword(stored, given) {
  if (typeof stored !== "string" || typeof given !== "string") return false;
  if (stored.startsWith("scrypt$")) {
    const [, saltHex, hashHex] = stored.split("$");
    const expected = Buffer.from(hashHex, "hex");
    const actual = crypto.scryptSync(given, Buffer.from(saltHex, "hex"), expected.length);
    return crypto.timingSafeEqual(actual, expected);
  }
  return crypto.timingSafeEqual(sha(stored), sha(given)); // сравнение за постоянное время
}
