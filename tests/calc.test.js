import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/calc.js';

const TODAY = '2026-03-15';
let n = 0;
const uid = () => 'id' + ++n;
const empty = () => ({ ingredients: [], products: [], batches: [], purchases: [], adjustments: [], settings: {} });
const ing = (name, baseUnit = 'g', extra = {}) => ({ id: uid(), name, baseUnit, minStock: 0, leadTimeDays: 2, archived: false, ...extra });

function world() {
  const s = empty();
  const flour = ing('Мука'), sugar = ing('Сахар'), eggs = ing('Яйца', 'pcs');
  s.ingredients.push(flour, sugar, eggs);
  const bun = { id: uid(), name: 'Булочки', archived: false, recipe: [{ ingredientId: flour.id, qtyPerBatch: 5000 }, { ingredientId: sugar.id, qtyPerBatch: 500 }, { ingredientId: eggs.id, qtyPerBatch: 6 }] };
  s.products.push(bun);
  return { s, flour, sugar, eggs, bun };
}
const addBatch = (s, product, date, count) => { const b = c.buildBatch({ id: uid(), date, product, count }); s.batches.push(b); return b; };
const buy = (s, ingredient, qty, date = '2026-03-01', price) => s.purchases.push({ id: uid(), date, ingredientId: ingredient.id, qty, price });

test('конвертация единиц', () => {
  assert.equal(c.toBase(2, 'kg'), 2000);
  assert.equal(c.toBase(1.5, 'l'), 1500);
  assert.equal(c.toBase(250, 'g'), 250);
  assert.equal(c.toBase(12, 'pcs'), 12);
  assert.throws(() => c.toBase(1, 'xx'));
});

test('форматирование количества: кг/л', () => {
  assert.equal(c.formatQty(999, 'g'), '999 г');
  assert.equal(c.formatQty(1000, 'g'), '1 кг');
  assert.equal(c.formatQty(1250, 'g'), '1,25 кг');
  assert.equal(c.formatQty(2500, 'ml'), '2,5 л');
  assert.equal(c.formatQty(-1500, 'g'), '-1,5 кг');
  assert.equal(c.formatQty(30, 'pcs'), '30 шт');
});

test('разбор числа: запятая и точка', () => {
  assert.equal(c.parseNumber('1,5'), 1.5);
  assert.equal(c.parseNumber('1.5'), 1.5);
  assert.equal(c.parseNumber(' 2 500,25 '), 2500.25);
  assert.equal(c.parseNumber('.5'), 0.5);
  assert.ok(Number.isNaN(c.parseNumber('')));
  assert.ok(Number.isNaN(c.parseNumber('abc')));
  assert.ok(Number.isNaN(c.parseNumber('1,2,3')));
  assert.ok(Number.isNaN(c.parseNumber('1e5')));
  assert.equal(c.parseNumber('-3'), -3);
});

test('валидация количества', () => {
  assert.ok(c.validateQty(NaN));
  assert.ok(c.validateQty(0));
  assert.ok(c.validateQty(-1));
  assert.ok(c.validateQty(1e12));
  assert.equal(c.validateQty(5), null);
  assert.equal(c.validateQty(-5, { allowNegative: true }), null);
  assert.equal(c.validateQty(0, { allowZero: true }), null);
  assert.ok(c.validatePrice(-1));
  assert.equal(c.validatePrice(NaN), null);
  assert.equal(c.validatePrice(100), null);
});

test('дубликаты названий без учёта регистра', () => {
  const list = [{ id: 'a', name: 'Мука' }];
  assert.ok(c.validateName('мука', list));
  assert.ok(c.validateName('  МУКА  ', list));
  assert.equal(c.validateName('мука', list, 'a'), null); // сам себя можно
  assert.equal(c.validateName('Сахар', list), null);
  assert.ok(c.validateName('   ', list));
});

test('дробные замесы', () => {
  const { s, flour, sugar, eggs, bun } = world();
  const b = addBatch(s, bun, TODAY, 0.5);
  const q = (id) => b.consumption.find((x) => x.ingredientId === id).qty;
  assert.equal(q(flour.id), 2500);
  assert.equal(q(sugar.id), 250);
  assert.equal(q(eggs.id), 3);
});

test('остаток = закупки + корректировки − расход', () => {
  const { s, flour, bun } = world();
  buy(s, flour, 50000);
  s.adjustments.push({ id: uid(), date: TODAY, ingredientId: flour.id, delta: -1000, reason: 'рассыпали' });
  addBatch(s, bun, TODAY, 2);
  assert.equal(c.stockOf(s, flour.id), 50000 - 1000 - 10000);
});

test('отрицательный остаток допускается', () => {
  const { s, flour, bun } = world();
  addBatch(s, bun, TODAY, 1);
  assert.equal(c.stockOf(s, flour.id), -5000);
  const a = c.analyzeIngredient(s, flour, TODAY);
  assert.equal(a.negative, true);
  assert.equal(a.status, 'red');
});

test('лимитирующий ингредиент', () => {
  const { s, flour, sugar, eggs, bun } = world();
  buy(s, flour, 22000); // 4 замеса
  buy(s, sugar, 1200); // 2 замеса
  buy(s, eggs, 100);
  const r = c.batchesPossibleAll(s)[0];
  assert.equal(r.count, 2);
  assert.equal(r.limiting.id, sugar.id);
});

test('замесов хватит: ноль и пустой рецепт', () => {
  const { s, bun } = world();
  let r = c.batchesPossibleAll(s)[0];
  assert.equal(r.count, 0);
  s.products.push({ id: uid(), name: 'Пустое', recipe: [] });
  r = c.batchesPossibleAll(s)[1];
  assert.equal(r.count, null);
  assert.equal(r.empty, true);
});

test('отрицательный остаток не даёт отрицательных замесов', () => {
  const { s, flour, bun } = world();
  addBatch(s, bun, TODAY, 1);
  assert.equal(c.batchesPossibleAll(s)[0].count, 0);
});

test('пустая история: нет данных о расходе', () => {
  const { s, flour } = world();
  buy(s, flour, 10000);
  assert.equal(c.avgDailyUsage(s, flour.id, TODAY, 14), null);
  const a = c.analyzeIngredient(s, flour, TODAY);
  assert.equal(a.avg, null);
  assert.equal(a.daysLeft, null);
  assert.equal(a.status, 'gray');
});

test('новое сырьё без движений — серое, не красное', () => {
  const { s, flour } = world();
  assert.equal(c.analyzeIngredient(s, flour, TODAY).status, 'gray');
});

test('средний расход: окно и минимум 3 дня', () => {
  const { s, flour, bun } = world();
  addBatch(s, bun, TODAY, 1); // 5000 г за 1 день истории → делим на 3
  assert.ok(Math.abs(c.avgDailyUsage(s, flour.id, TODAY, 14) - 5000 / 3) < 1e-9);
  addBatch(s, bun, '2026-03-12', 1); // история 4 дня
  assert.ok(Math.abs(c.avgDailyUsage(s, flour.id, TODAY, 14) - 10000 / 4) < 1e-9);
});

test('средний расход: старые записи вне окна не учитываются', () => {
  const { s, flour, bun } = world();
  addBatch(s, bun, '2026-01-01', 10);
  addBatch(s, bun, TODAY, 1);
  // история длинная → делим на окно 14
  assert.ok(Math.abs(c.avgDailyUsage(s, flour.id, TODAY, 14) - 5000 / 14) < 1e-9);
});

test('сырьё, которое не расходуется — зелёное', () => {
  const { s, flour, sugar, bun } = world();
  const other = { id: uid(), name: 'Другое', recipe: [{ ingredientId: flour.id, qtyPerBatch: 100 }] };
  s.products.push(other);
  buy(s, sugar, 1000); buy(s, flour, 100000);
  addBatch(s, other, TODAY, 1);
  const a = c.analyzeIngredient(s, sugar, TODAY);
  assert.equal(a.avg, 0);
  assert.equal(a.status, 'green');
});

test('дни до окончания, дата и «заказать до»', () => {
  const { s, flour, bun } = world();
  flour.leadTimeDays = 2;
  for (let d = 0; d < 14; d++) addBatch(s, bun, c.addDays(TODAY, -d), 1); // 5000 г/день
  buy(s, flour, 100000, '2026-02-01'); // расход 70000 → остаток 30000
  const a = c.analyzeIngredient(s, flour, TODAY, 14);
  assert.equal(a.stock, 30000);
  assert.equal(a.avg, 5000);
  assert.equal(a.daysLeft, 6);
  assert.equal(a.runOutDate, '2026-03-21');
  assert.equal(a.orderBy, '2026-03-19');
  assert.equal(a.status, 'green'); // 6 дней > 2+3
});

test('цветовые статусы по порогам', () => {
  const { s, flour, bun } = world();
  for (let d = 0; d < 14; d++) addBatch(s, bun, c.addDays(TODAY, -d), 1); // 5000/день, потрачено 70000
  const st = (stock) => {
    s.purchases = []; buy(s, flour, 70000 + stock);
    return c.analyzeIngredient(s, flour, TODAY, 14).status;
  };
  assert.equal(st(0), 'red'); // закончилось
  assert.equal(st(10000), 'red'); // 2 дня ≤ lead(2)
  assert.equal(st(25000), 'yellow'); // 5 дней ≤ lead+3
  assert.equal(st(60000), 'green'); // 12 дней
});

test('ниже minStock — жёлтый', () => {
  const { s, flour, bun } = world();
  for (let d = 0; d < 14; d++) addBatch(s, bun, c.addDays(TODAY, -d), 1);
  buy(s, flour, 70000 + 60000);
  flour.minStock = 100000;
  assert.equal(c.analyzeIngredient(s, flour, TODAY, 14).status, 'yellow');
});

test('сортировка по срочности', () => {
  const { s, flour, sugar, eggs, bun } = world();
  for (let d = 0; d < 14; d++) addBatch(s, bun, c.addDays(TODAY, -d), 1);
  buy(s, flour, 70000 + 100000); buy(s, sugar, 7000 + 200); buy(s, eggs, 84 + 1000);
  const list = c.analyzeAll(s, TODAY, 14);
  assert.equal(list[0].ingredient.id, sugar.id);
  assert.equal(list[list.length - 1].status, 'green');
});

test('список покупок: расход × N − остаток, округление вверх', () => {
  const { s, flour, sugar, eggs, bun } = world();
  for (let d = 0; d < 14; d++) addBatch(s, bun, c.addDays(TODAY, -d), 1); // мука 5000/д, сахар 500/д, яйца 6/д
  buy(s, flour, 70000 + 10000); buy(s, sugar, 7000 + 5000); buy(s, eggs, 84 + 100);
  const list = c.shoppingList(s, TODAY, 7, 14);
  const by = (i) => list.find((x) => x.ingredient.id === i.id);
  assert.equal(by(flour).need, 25000); // 35000 − 10000
  assert.equal(by(sugar), undefined); // 3500 − 5000 < 0
  assert.equal(by(eggs), undefined); // 42 − 100 < 0
  const text = c.shoppingText(list, 7);
  assert.match(text, /Мука — 25 кг/);
});

test('список покупок: яйца округляются до штуки', () => {
  const { s, eggs, bun } = world();
  for (let d = 0; d < 14; d++) addBatch(s, bun, c.addDays(TODAY, -d), 0.5); // 3 шт/день
  buy(s, eggs, 42 + 1);
  const it = c.shoppingList(s, TODAY, 7, 14).find((x) => x.ingredient.id === eggs.id);
  assert.equal(it.need, 20); // 21 − 1
});

test('редактирование записи замеса: история не меняется, recalc=true — по текущему рецепту', () => {
  const { s, flour, bun } = world();
  buy(s, flour, 100000);
  const b = addBatch(s, bun, TODAY, 1);
  assert.equal(c.stockOf(s, flour.id), 95000);
  // меняем рецепт: теперь 4000 г муки
  bun.recipe[0].qtyPerBatch = 4000;
  // старая запись не пересчитывается сама
  assert.equal(c.stockOf(s, flour.id), 95000);
  // правка количества: расход масштабируется по СТАРОМУ расходу записи (5000 × 2)
  s.batches[0] = c.rebuildBatch(b, { count: 2 }, bun);
  assert.equal(c.stockOf(s, flour.id), 100000 - 10000);
  // явный пересчёт по текущему рецепту: 4000 × 2
  s.batches[0] = c.rebuildBatch(s.batches[0], {}, bun, true);
  assert.equal(c.stockOf(s, flour.id), 100000 - 8000);
});

test('смена изделия в записи меняет расход', () => {
  const { s, flour, sugar, bun } = world();
  const other = { id: uid(), name: 'Кексы', recipe: [{ ingredientId: sugar.id, qtyPerBatch: 1000 }] };
  s.products.push(other);
  const b = addBatch(s, bun, TODAY, 1);
  s.batches[0] = c.rebuildBatch(b, {}, other);
  s.batches[0].productId = other.id;
  assert.equal(c.stockOf(s, flour.id), 0);
  assert.equal(c.stockOf(s, sugar.id), -1000);
});

test('удаление записи возвращает сырьё', () => {
  const { s, flour, bun } = world();
  buy(s, flour, 10000);
  addBatch(s, bun, TODAY, 1);
  s.batches = [];
  assert.equal(c.stockOf(s, flour.id), 10000);
});

test('архивирование: с историей — архив, без — удаление', () => {
  const { s, flour, sugar, bun } = world();
  assert.equal(c.productRemoveAction(s, bun.id).action, 'delete');
  addBatch(s, bun, TODAY, 1);
  assert.equal(c.productRemoveAction(s, bun.id).action, 'archive');
  // сырьё используется в рецепте — блок
  assert.equal(c.ingredientRemoveAction(s, flour.id).action, 'blocked');
  // архивное изделие не блокирует
  bun.archived = true;
  assert.equal(c.ingredientRemoveAction(s, flour.id).action, 'archive'); // есть расход в истории
  const lone = ing('Ваниль');
  s.ingredients.push(lone);
  assert.equal(c.ingredientRemoveAction(s, lone.id).action, 'delete');
  buy(s, lone, 10);
  assert.equal(c.ingredientRemoveAction(s, lone.id).action, 'archive');
});

test('архивное сырьё не попадает в дашборд, но остаток считается', () => {
  const { s, flour, bun } = world();
  buy(s, flour, 1000);
  bun.archived = true;
  flour.archived = true;
  assert.ok(!c.analyzeAll(s, TODAY).some((a) => a.ingredient.id === flour.id));
  assert.equal(c.stockOf(s, flour.id), 1000);
  assert.equal(c.batchesPossibleAll(s).length, 0);
});

test('даты', () => {
  assert.equal(c.addDays('2026-02-27', 3), '2026-03-02');
  assert.equal(c.addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(c.daysBetween('2026-03-01', '2026-03-15'), 14);
  assert.equal(c.daysBetween('2026-03-28', '2026-03-30'), 2); // переход на летнее время не ломает
  assert.equal(c.isValidISODate('2026-02-30'), false);
  assert.equal(c.isValidISODate('2026-02-28'), true);
  assert.equal(c.pluralDays(1), 'день');
  assert.equal(c.pluralDays(3), 'дня');
  assert.equal(c.pluralDays(11), 'дней');
  assert.equal(c.pluralDays(21), 'день');
});

test('резервная копия: сборка и проверка', () => {
  const { s, flour, bun } = world();
  buy(s, flour, 1000); addBatch(s, bun, TODAY, 1);
  const b = c.buildBackup(s);
  assert.equal(c.validateBackup(JSON.parse(JSON.stringify(b))), null);
  assert.ok(c.validateBackup(null));
  assert.ok(c.validateBackup({}));
  assert.ok(c.validateBackup({ ...b, app: 'other' }));
  assert.ok(c.validateBackup({ ...b, data: { ...b.data, batches: 5 } }));
  const bad = JSON.parse(JSON.stringify(b));
  bad.data.batches[0].productId = 'нет-такого';
  assert.ok(c.validateBackup(bad));
  const bad2 = JSON.parse(JSON.stringify(b));
  bad2.data.ingredients[0].baseUnit = 'kg';
  assert.ok(c.validateBackup(bad2));
});

test('напоминание о копии: больше 7 дней', () => {
  const now = new Date('2026-03-15T12:00:00Z');
  assert.equal(c.backupNeeded(null, now), true);
  assert.equal(c.backupNeeded('2026-03-14T12:00:00Z', now), false);
  assert.equal(c.backupNeeded('2026-03-07T12:00:00Z', now), true);
  assert.equal(c.backupNeeded('2026-03-08T12:00:00Z', now), false);
  assert.equal(c.backupAgeDays('мусор', now), null);
});

test('закупки: последняя цена за кг и расходы за месяц', () => {
  const { s, flour, eggs } = world();
  buy(s, flour, 50000, '2026-03-01', 25000);
  buy(s, flour, 10000, '2026-03-10', 6000);
  buy(s, eggs, 30, '2026-02-10', 1500);
  const p = c.lastUnitPrice(s, flour.id);
  assert.equal(p.price, 600);
  assert.equal(p.unit, 'кг');
  assert.equal(c.spentInMonth(s, TODAY), 31000);
  assert.equal(c.lastUnitPrice(s, eggs.id).price, 50);
});

test('демо-данные согласованы и проходят проверку', () => {
  const demo = c.buildDemo(TODAY, uid);
  const s = { ...empty(), ...demo };
  assert.equal(c.validateBackup(c.buildBackup(s)), null);
  assert.ok(c.analyzeAll(s, TODAY).length === 8);
  for (const i of s.ingredients) assert.ok(c.stockOf(s, i.id) >= 0, i.name);
  assert.equal(c.demoIds(s).ingredients.length, 8);
});
