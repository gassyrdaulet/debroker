const months = {
  "01": "Январь",
  "02": "Февраль",
  "03": "Март",
  "04": "Апрель",
  "05": "Май",
  "06": "Июнь",
  "07": "Июль",
  "08": "Август",
  "09": "Сентябрь",
  10: "Октябрь",
  11: "Ноябрь",
  12: "Декабрь",
};

export function monthYearToMs(str) {
  const month = parseInt(str.slice(0, 2)) - 1;
  const year = parseInt(str.slice(2));

  return new Date(year, month, 1).getTime();
}

export function formatMonthYear(str) {
  const month = str.slice(0, 2);
  const year = str.slice(2);

  return `${months[month]} ${year}`;
}

const monthsShort = {
  "01": "Янв",
  "02": "Фев",
  "03": "Мар",
  "04": "Апр",
  "05": "Май",
  "06": "Июн",
  "07": "Июл",
  "08": "Авг",
  "09": "Сен",
  10: "Окт",
  11: "Ноя",
  12: "Дек",
};

export function formatMonthYearShort(str) {
  const month = str.slice(0, 2);
  const year = str.slice(2);

  return `${monthsShort[month]} ${year}`;
}

const weekdaysShort = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

export function shortWeekday(date) {
  return weekdaysShort[date.getDay()];
}

export function msToMMyyyy(ms) {
  const d = new Date(ms);
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${month}${year}`;
}

export function msToLocalISO(ms, withSeconds = true) {
  const d = new Date(ms);

  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");

  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const seconds = String(d.getSeconds()).padStart(2, "0");

  if (withSeconds) {
    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  }

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

// ---------- Оформление банковских карточек ----------
const CARD_THEMES = [
  [/kaspi|каспи/i, ["#f45b4d", "#a8231b"]],
  [/halyk|халык/i, ["#22a06b", "#0a5f3b"]],
  [/налич|cash|кэш/i, ["#8c7b5a", "#52472f"]],
  [/депозит|deposit|подушк|капитал|резерв|накоп/i, ["#3566c9", "#1a357d"]],
  [/бцк|bcc|центр/i, ["#2f8fcf", "#14507a"]],
];
const CARD_FALLBACK = [
  ["#3b3e49", "#15161b"],
  ["#5d4396", "#2d1e57"],
  ["#12807a", "#07463f"],
  ["#a24a1a", "#5b250b"],
];

// Цвета, которые можно выбрать для карточки счёта
export const CARD_COLORS = [
  { key: "red", label: "Красный", c: ["#f45b4d", "#a8231b"] },
  { key: "green", label: "Зелёный", c: ["#22a06b", "#0a5f3b"] },
  { key: "blue", label: "Синий", c: ["#3566c9", "#1a357d"] },
  { key: "sky", label: "Голубой", c: ["#2f8fcf", "#14507a"] },
  { key: "teal", label: "Бирюзовый", c: ["#12807a", "#07463f"] },
  { key: "purple", label: "Фиолетовый", c: ["#7a55c7", "#3b2470"] },
  { key: "pink", label: "Розовый", c: ["#e0558f", "#8a1f4d"] },
  { key: "orange", label: "Оранжевый", c: ["#f08a2c", "#a34a0b"] },
  { key: "gold", label: "Золотой", c: ["#c9a24a", "#7a5a17"] },
  { key: "brown", label: "Коричневый", c: ["#8c7b5a", "#52472f"] },
  { key: "graphite", label: "Графит", c: ["#3b3e49", "#15161b"] },
  { key: "silver", label: "Серебро", c: ["#a7adb8", "#5d636e"] },
];

// Цвет счёта: выбранный вручную, иначе — по названию
export function accountTheme(acc = {}) {
  const picked = CARD_COLORS.find((x) => x.key === acc.color);
  return picked ? picked.c : cardTheme(acc.name);
}

export function cardTheme(name = "") {
  const hit = CARD_THEMES.find(([re]) => re.test(name));
  if (hit) return hit[1];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CARD_FALLBACK[h % CARD_FALLBACK.length];
}

export function cardMonth(str) {
  return str.slice(0, 2) + "/" + str.slice(4);
}

export function fmtMoney(n) {
  return (Math.round((n || 0) * 100) / 100).toLocaleString("ru-RU") + " ₸";
}
