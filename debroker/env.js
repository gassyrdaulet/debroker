// Загружает .env ДО остальных модулей (ESM-импорты выполняются по порядку).
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const dir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(dir, ".env"), quiet: true });
