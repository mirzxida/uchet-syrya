import { state, write, uid } from '../store.js';
import * as C from '../calc.js';

export function hasDemo() {
  return Object.values(C.demoIds(state)).some((a) => a.length);
}

export async function loadDemo() {
  const d = C.buildDemo(C.todayISO(), uid);
  // Если такое сырьё/изделие уже есть — не дублируем, а пропускаем демо целиком.
  const names = new Set([...state.ingredients, ...state.products].map((x) => C.normName(x.name).toLocaleLowerCase('ru')));
  if ([...d.ingredients, ...d.products].some((x) => names.has(x.name.toLocaleLowerCase('ru')))) {
    throw new Error('Демо-данные не загружены: у вас уже есть сырьё или изделия с такими названиями.');
  }
  await write({ puts: d });
}

/** Удаляет демо-записи и всё, что на них ссылается. */
export async function removeDemo() {
  const ids = C.demoIds(state);
  const ing = new Set(ids.ingredients), prod = new Set(ids.products);
  const del = { ingredients: [...ing], products: [...prod], batches: [], purchases: [], adjustments: [] };
  for (const b of state.batches) if (b.demo || prod.has(b.productId)) del.batches.push(b.id);
  for (const p of state.purchases) if (p.demo || ing.has(p.ingredientId)) del.purchases.push(p.id);
  for (const a of state.adjustments) if (a.demo || ing.has(a.ingredientId)) del.adjustments.push(a.id);
  // Пользовательские замесы, расходовавшие демо-сырьё, — убираем расход демо-сырья
  const puts = { products: [], batches: [] };
  for (const p of state.products) {
    if (prod.has(p.id)) continue;
    if ((p.recipe || []).some((r) => ing.has(r.ingredientId))) puts.products.push({ ...p, recipe: p.recipe.filter((r) => !ing.has(r.ingredientId)) });
  }
  for (const b of state.batches) {
    if (del.batches.includes(b.id)) continue;
    if ((b.consumption || []).some((c) => ing.has(c.ingredientId))) puts.batches.push({ ...b, consumption: b.consumption.filter((c) => !ing.has(c.ingredientId)) });
  }
  await write({ puts, deletes: del });
}
