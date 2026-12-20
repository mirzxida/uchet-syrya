// Чистая логика расчётов. Без DOM и без IndexedDB — легко тестировать.
// Все количества — в базовых единицах: г, мл, шт.

export const MAX_QTY = 1e9;
export const MAX_COUNT = 1000;
export const MAX_PRICE = 1e10;

// ---------- Единицы ----------
export const UNITS = {
  g: [{ id: 'kg', label: 'кг', factor: 1000 }, { id: 'g', label: 'г', factor: 1 }],
  ml: [{ id: 'l', label: 'л', factor: 1000 }, { id: 'ml', label: 'мл', factor: 1 }],
  pcs: [{ id: 'pcs', label: 'шт', factor: 1 }],
};
export const BASE_LABEL = { g: 'г', ml: 'мл', pcs: 'шт' };

export function unitsFor(baseUnit) {
  return UNITS[baseUnit] || UNITS.pcs;
}

/** Перевод значения в базовые единицы. unitId: kg|g|l|ml|pcs */
export function toBase(value, unitId) {
  for (const list of Object.values(UNITS)) {
    const u = list.find((x) => x.id === unitId);
    if (u) return value * u.factor;
  }
  throw new Error('Неизвестная единица: ' + unitId);
}

/** Разбор числа: поддерживает запятую и точку. Возвращает NaN, если не число. */
export function parseNumber(str) {
  if (typeof str === 'number') return Number.isFinite(str) ? str : NaN;
  if (str == null) return NaN;
  const s = String(str).trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Форматирование числа: запятая, без хвостовых нулей. */
export function fmtNum(n, maxDec = 2) {
  if (!Number.isFinite(n)) return '—';
  let s = n.toFixed(maxDec);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0') s = '0';
  return s.replace('.', ',');
}

/** Красивое количество: ≥1000 г → кг, ≥1000 мл → л. */
export function formatQty(qty, baseUnit) {
  if (!Number.isFinite(qty)) return '—';
  const abs = Math.abs(qty);
  if (baseUnit === 'g') return abs >= 1000 ? fmtNum(qty / 1000, 3) + ' кг' : fmtNum(qty, 1) + ' г';
  if (baseUnit === 'ml') return abs >= 1000 ? fmtNum(qty / 1000, 3) + ' л' : fmtNum(qty, 1) + ' мл';
  return fmtNum(qty, 2) + ' шт';
}

/** Единица и значение для показа в поле ввода по базовому количеству. */
export function splitForInput(qty, baseUnit) {
  const list = unitsFor(baseUnit);
  const big = list[0];
  if (list.length > 1 && Math.abs(qty) >= 1000) return { unitId: big.id, value: qty / 1000 };
  return { unitId: list[list.length - 1].id, value: qty };
}

export function fmtMoney(n, currency = '₸') {
  if (!Number.isFinite(n)) return '—';
  const s = Math.round(n * 100) / 100;
  const parts = fmtNum(s, 2).split(',');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return parts.join(',') + ' ' + currency;
}

// ---------- Даты (строки YYYY-MM-DD, локальные) ----------
export function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function todayISO(now = new Date()) {
  return toISODate(now);
}
function utc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
export function daysBetween(a, b) {
  return Math.round((utc(b) - utc(a)) / 86400000);
}
export function addDays(iso, n) {
  const d = new Date(utc(iso) + n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
export function isValidISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export function fmtDate(iso, withYear = false) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}` + (withYear ? ` ${y}` : '');
}
export function fmtDateShort(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y.slice(2)}`;
}
export function pluralDays(n) {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return 'дней';
  if (b === 1) return 'день';
  if (b >= 2 && b <= 4) return 'дня';
  return 'дней';
}

// ---------- Валидация ----------
export function normName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}
export function validateName(name, list, selfId = null, what = 'Название') {
  const n = normName(name);
  if (!n) return `${what}: введите название`;
  if (n.length > 60) return `${what}: не больше 60 символов`;
  const low = n.toLocaleLowerCase('ru');
  const dup = list.find((x) => x.id !== selfId && normName(x.name).toLocaleLowerCase('ru') === low);
  if (dup) return `«${normName(dup.name)}» уже есть${dup.archived ? ' (в архиве)' : ''}`;
  return null;
}
/** Проверка количества. Возвращает текст ошибки или null. */
export function validateQty(n, { allowNegative = false, allowZero = false, max = MAX_QTY, label = 'Количество' } = {}) {
  if (!Number.isFinite(n)) return `${label}: введите число`;
  if (!allowNegative && n < 0) return `${label}: не может быть отрицательным`;
  if (!allowZero && n === 0) return `${label}: не может быть нулём`;
  if (Math.abs(n) > max) return `${label}: слишком большое число`;
  return null;
}
export function validatePrice(n) {
  if (n == null || Number.isNaN(n)) return null; // необязательно
  if (!Number.isFinite(n)) return 'Цена: введите число';
  if (n < 0) return 'Цена: не может быть отрицательной';
  if (n > MAX_PRICE) return 'Цена: слишком большое число';
  return null;
}

// ---------- Расход и остатки ----------
/** Расход сырья на count замесов по рецепту. */
export function computeConsumption(recipe, count) {
  return (recipe || [])
    .filter((r) => r.qtyPerBatch > 0)
    .map((r) => ({ ingredientId: r.ingredientId, qty: round6(r.qtyPerBatch * count) }));
}
function round6(x) {
  return Math.round(x * 1e6) / 1e6;
}

/** Сделать запись о замесах (со снимком расхода по ТЕКУЩЕМУ рецепту). */
export function buildBatch({ id, date, product, count, note }) {
  return {
    id, date, productId: product.id, count,
    note: note || '',
    createdAt: Date.now(),
    consumption: computeConsumption(product.recipe, count),
  };
}
/**
 * Редактирование записи. История не меняется:
 * - то же изделие → расход из снимка масштабируется по числу замесов (рецепт прошлого сохраняется);
 * - другое изделие или recalc=true → расход считается по ТЕКУЩЕМУ рецепту.
 */
export function rebuildBatch(batch, changes, product, recalc = false) {
  const next = { ...batch, ...changes };
  const sameProduct = product.id === batch.productId;
  next.productId = product.id;
  if (sameProduct && !recalc && batch.count > 0 && Array.isArray(batch.consumption)) {
    const k = next.count / batch.count;
    next.consumption = batch.consumption.map((c) => ({ ingredientId: c.ingredientId, qty: round6(c.qty * k) }));
  } else {
    next.consumption = computeConsumption(product.recipe, next.count);
  }
  return next;
}

/** Остатки по всему сырью: Map(id → qty). */
export function allStocks(state) {
  const m = new Map();
  const add = (id, q) => m.set(id, (m.get(id) || 0) + q);
  for (const i of state.ingredients) m.set(i.id, 0);
  for (const p of state.purchases) add(p.ingredientId, p.qty);
  for (const a of state.adjustments) add(a.ingredientId, a.delta);
  for (const b of state.batches) for (const c of b.consumption || []) add(c.ingredientId, -c.qty);
  for (const [k, v] of m) m.set(k, Math.round(v * 1e6) / 1e6);
  return m;
}
export function stockOf(state, ingredientId) {
  return allStocks(state).get(ingredientId) || 0;
}

/**
 * Средний дневной расход за окно horizonDays.
 * null — нет данных (нет ни одной записи замесов).
 * Если история короче окна — делим на фактическое число дней с первой записи, но не меньше 3.
 */
export function avgDailyUsage(state, ingredientId, today, horizonDays = 14) {
  const batches = state.batches;
  if (!batches.length) return null;
  const first = batches.reduce((m, b) => (b.date < m ? b.date : m), batches[0].date);
  const winStart = addDays(today, -(horizonDays - 1));
  const inWindow = batches.filter((b) => b.date >= winStart && b.date <= today);
  if (!inWindow.length) return null;
  const histDays = daysBetween(first, today) + 1;
  const days = Math.max(3, Math.min(horizonDays, histDays));
  let sum = 0;
  for (const b of inWindow) for (const c of b.consumption || []) if (c.ingredientId === ingredientId) sum += c.qty;
  return sum / days;
}

export function hasMovements(state, ingredientId) {
  return (
    state.purchases.some((p) => p.ingredientId === ingredientId) ||
    state.adjustments.some((a) => a.ingredientId === ingredientId) ||
    state.batches.some((b) => (b.consumption || []).some((c) => c.ingredientId === ingredientId))
  );
}

export const STATUS_RANK = { red: 0, yellow: 1, green: 2, gray: 3 };

/** Полный разбор по одному сырью. */
export function analyzeIngredient(state, ing, today, horizonDays = 14, stocks = null) {
  const st = (stocks || allStocks(state)).get(ing.id) || 0;
  const lead = Number.isFinite(ing.leadTimeDays) ? ing.leadTimeDays : 2;
  const avg = avgDailyUsage(state, ing.id, today, horizonDays);
  const res = { ingredient: ing, stock: st, avg, daysLeft: null, runOutDate: null, orderBy: null, status: 'gray', negative: st < 0, reason: '' };
  const belowMin = ing.minStock > 0 && st < ing.minStock;
  if (avg != null && avg > 0) {
    res.daysLeft = Math.max(0, st / avg);
    res.runOutDate = addDays(today, Math.floor(res.daysLeft));
    res.orderBy = addDays(res.runOutDate, -lead);
  }
  if (!hasMovements(state, ing.id) && !belowMin) {
    res.status = 'gray'; res.reason = 'нет движений';
    return res;
  }
  if (st <= 0) { res.status = 'red'; res.reason = 'закончилось'; return res; }
  if (res.daysLeft != null) {
    if (res.daysLeft <= lead) res.status = 'red';
    else if (res.daysLeft <= lead + 3 || belowMin) res.status = 'yellow';
    else res.status = 'green';
  } else if (belowMin) {
    res.status = 'yellow';
  } else if (avg === 0) {
    res.status = 'green'; res.reason = 'не расходуется';
  } else {
    res.status = 'gray'; res.reason = 'нет данных о расходе';
  }
  if (belowMin && res.status === 'green') res.status = 'yellow';
  return res;
}

export function analyzeAll(state, today, horizonDays = 14) {
  const stocks = allStocks(state);
  return state.ingredients
    .filter((i) => !i.archived)
    .map((i) => analyzeIngredient(state, i, today, horizonDays, stocks))
    .sort((a, b) => {
      const r = STATUS_RANK[a.status] - STATUS_RANK[b.status];
      if (r) return r;
      const da = a.daysLeft ?? Infinity, db = b.daysLeft ?? Infinity;
      if (da !== db) return da - db;
      return a.ingredient.name.localeCompare(b.ingredient.name, 'ru');
    });
}

/** Сколько полных замесов хватит и чего не хватит. */
export function batchesPossible(product, stocks, ingredientsById) {
  const items = (product.recipe || []).filter((r) => r.qtyPerBatch > 0);
  if (!items.length) return { count: null, limiting: null, empty: true };
  let best = Infinity, limiting = null;
  for (const r of items) {
    const st = Math.max(0, stocks.get(r.ingredientId) || 0);
    const ratio = st / r.qtyPerBatch;
    if (ratio < best) { best = ratio; limiting = r.ingredientId; }
  }
  const count = Math.floor(best + 1e-9);
  return { count, limiting: ingredientsById ? ingredientsById.get(limiting) || null : limiting, empty: false, exact: best };
}

export function batchesPossibleAll(state) {
  const stocks = allStocks(state);
  const byId = new Map(state.ingredients.map((i) => [i.id, i]));
  return state.products.filter((p) => !p.archived).map((p) => ({ product: p, ...batchesPossible(p, stocks, byId) }));
}

/** Список покупок на days дней вперёд. */
export function shoppingList(state, today, days = 7, horizonDays = 14) {
  const out = [];
  for (const a of analyzeAll(state, today, horizonDays)) {
    const ing = a.ingredient;
    let need = 0;
    if (a.avg != null && a.avg > 0) need = a.avg * days - a.stock;
    if (ing.minStock > 0) need = Math.max(need, ing.minStock - a.stock);
    if (need <= 1e-9) continue;
    out.push({ ingredient: ing, need: roundUpNeed(need, ing.baseUnit), stock: a.stock, status: a.status });
  }
  return out;
}
function roundUpNeed(need, baseUnit) {
  if (baseUnit === 'pcs') return Math.ceil(need - 1e-9);
  return Math.ceil(need / 100 - 1e-9) * 100; // до 100 г / 100 мл
}
export function shoppingText(list, days) {
  if (!list.length) return 'Список покупок пуст — всего хватает.';
  const lines = list.map((x) => `• ${x.ingredient.name} — ${formatQty(x.need, x.ingredient.baseUnit)}`);
  return `Купить (на ${days} ${pluralDays(days)}):\n` + lines.join('\n');
}

// ---------- Архивирование / удаление ----------
export function ingredientHasHistory(state, id) {
  return hasMovements(state, id);
}
export function productHasHistory(state, id) {
  return state.batches.some((b) => b.productId === id);
}
export function productsUsingIngredient(state, id, includeArchived = false) {
  return state.products.filter((p) => (includeArchived || !p.archived) && (p.recipe || []).some((r) => r.ingredientId === id));
}
/** Что делать при «удалении»: 'delete' | 'archive' | 'blocked'. */
export function ingredientRemoveAction(state, id) {
  if (productsUsingIngredient(state, id).length) return { action: 'blocked', products: productsUsingIngredient(state, id) };
  return { action: ingredientHasHistory(state, id) ? 'archive' : 'delete' };
}
export function productRemoveAction(state, id) {
  return { action: productHasHistory(state, id) ? 'archive' : 'delete' };
}

// ---------- Закупки ----------
export function lastUnitPrice(state, ingredientId) {
  const list = state.purchases
    .filter((p) => p.ingredientId === ingredientId && p.price > 0 && p.qty > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  if (!list.length) return null;
  const p = list[0];
  const ing = state.ingredients.find((i) => i.id === ingredientId);
  const per = ing && ing.baseUnit !== 'pcs' ? 1000 : 1;
  return { price: (p.price / p.qty) * per, date: p.date, unit: ing ? (ing.baseUnit === 'g' ? 'кг' : ing.baseUnit === 'ml' ? 'л' : 'шт') : '' };
}
export function spentInMonth(state, today) {
  const ym = today.slice(0, 7);
  return state.purchases.filter((p) => p.date.slice(0, 7) === ym).reduce((s, p) => s + (p.price || 0), 0);
}

// ---------- Резервная копия ----------
export const STORE_NAMES = ['ingredients', 'products', 'batches', 'purchases', 'adjustments'];
export const BACKUP_APP = 'uchet-syrya';

export function buildBackup(state, now = new Date()) {
  const data = {};
  for (const s of STORE_NAMES) data[s] = state[s];
  return { app: BACKUP_APP, version: 1, exportedAt: now.toISOString(), data, settings: state.settings };
}

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
/** Проверка структуры. Возвращает текст ошибки или null. */
export function validateBackup(b) {
  if (!isObj(b)) return 'Файл не похож на резервную копию';
  if (b.app !== BACKUP_APP) return 'Это не резервная копия этого приложения';
  if (!Number.isInteger(b.version) || b.version > 1) return 'Неизвестная версия копии';
  if (!isObj(b.data)) return 'В копии нет данных';
  for (const s of STORE_NAMES) if (!Array.isArray(b.data[s])) return `В копии нет раздела «${s}»`;
  const d = b.data;
  const ids = (arr) => new Set(arr.map((x) => x && x.id));
  for (const s of STORE_NAMES) for (const x of d[s]) if (!isObj(x) || typeof x.id !== 'string' || !x.id) return `Повреждены данные в разделе «${s}»`;
  const ing = ids(d.ingredients), prod = ids(d.products);
  for (const i of d.ingredients) if (typeof i.name !== 'string' || !['g', 'ml', 'pcs'].includes(i.baseUnit)) return 'Повреждены данные сырья';
  for (const p of d.products) {
    if (typeof p.name !== 'string' || !Array.isArray(p.recipe)) return 'Повреждены данные изделий';
    for (const r of p.recipe) if (!ing.has(r.ingredientId) || !Number.isFinite(r.qtyPerBatch)) return 'Повреждены рецепты изделий';
  }
  for (const x of d.batches) {
    if (!prod.has(x.productId) || !isValidISODate(x.date) || !Number.isFinite(x.count) || !Array.isArray(x.consumption)) return 'Повреждены записи замесов';
    for (const c of x.consumption) if (!ing.has(c.ingredientId) || !Number.isFinite(c.qty)) return 'Повреждён расход в записях замесов';
  }
  for (const x of d.purchases) if (!ing.has(x.ingredientId) || !isValidISODate(x.date) || !Number.isFinite(x.qty)) return 'Повреждены записи закупок';
  for (const x of d.adjustments) if (!ing.has(x.ingredientId) || !isValidISODate(x.date) || !Number.isFinite(x.delta)) return 'Повреждены корректировки';
  return null;
}

export function backupAgeDays(lastBackupAt, now = new Date()) {
  if (!lastBackupAt) return null;
  const t = Date.parse(lastBackupAt);
  if (!Number.isFinite(t)) return null;
  return Math.floor((now.getTime() - t) / 86400000);
}
export function backupNeeded(lastBackupAt, now = new Date(), limitDays = 7) {
  const age = backupAgeDays(lastBackupAt, now);
  return age == null || age > limitDays;
}

// ---------- Демо-данные ----------
export function buildDemo(today, uid) {
  const mk = (name, baseUnit, extra = {}) => ({ id: uid(), name, baseUnit, minStock: 0, leadTimeDays: 2, archived: false, demo: true, ...extra });
  const flour = mk('Мука', 'g', { minStock: 5000 }), sugar = mk('Сахар', 'g'), butter = mk('Масло сливочное', 'g'),
    eggs = mk('Яйца', 'pcs'), milk = mk('Молоко', 'ml'), yeast = mk('Дрожжи', 'g'), salt = mk('Соль', 'g'), bp = mk('Разрыхлитель', 'g');
  const ingredients = [flour, sugar, butter, eggs, milk, yeast, salt, bp];
  const bun = { id: uid(), name: 'Булочки', outputPerBatch: 60, archived: false, demo: true, recipe: [
    { ingredientId: flour.id, qtyPerBatch: 5000 }, { ingredientId: sugar.id, qtyPerBatch: 500 }, { ingredientId: butter.id, qtyPerBatch: 400 },
    { ingredientId: eggs.id, qtyPerBatch: 6 }, { ingredientId: milk.id, qtyPerBatch: 2000 }, { ingredientId: yeast.id, qtyPerBatch: 100 }, { ingredientId: salt.id, qtyPerBatch: 80 }] };
  const cake = { id: uid(), name: 'Кексы', outputPerBatch: 48, archived: false, demo: true, recipe: [
    { ingredientId: flour.id, qtyPerBatch: 3000 }, { ingredientId: sugar.id, qtyPerBatch: 1800 }, { ingredientId: butter.id, qtyPerBatch: 1500 },
    { ingredientId: eggs.id, qtyPerBatch: 20 }, { ingredientId: milk.id, qtyPerBatch: 800 }, { ingredientId: bp.id, qtyPerBatch: 60 }, { ingredientId: salt.id, qtyPerBatch: 20 }] };
  const products = [bun, cake];
  const buy = (ing, qty, price, daysAgo) => ({ id: uid(), date: addDays(today, -daysAgo), ingredientId: ing.id, qty, price, note: '', demo: true });
  const purchases = [
    buy(flour, 50000, 25000, 6), buy(sugar, 25000, 17500, 6), buy(butter, 10000, 38000, 6), buy(eggs, 180, 9000, 6),
    buy(milk, 30000, 15000, 6), buy(yeast, 1000, 6000, 6), buy(salt, 1000, 300, 6), buy(bp, 500, 1500, 6),
  ];
  const batches = [];
  for (let d = 5; d >= 0; d--) {
    batches.push(buildBatch({ id: uid(), date: addDays(today, -d), product: bun, count: 1, note: '' }));
    if (d % 2 === 0) batches.push(buildBatch({ id: uid(), date: addDays(today, -d), product: cake, count: 1, note: '' }));
  }
  batches.forEach((b) => (b.demo = true));
  return { ingredients, products, purchases, batches, adjustments: [] };
}
/** Что удалить при «Удалить демо-данные». */
export function demoIds(state) {
  const pick = (arr) => arr.filter((x) => x.demo).map((x) => x.id);
  return { ingredients: pick(state.ingredients), products: pick(state.products), batches: pick(state.batches), purchases: pick(state.purchases), adjustments: pick(state.adjustments) };
}
