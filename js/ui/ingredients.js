// Справочник сырья: список, форма, карточка с историей и корректировкой остатка.
import { h, clear, openSheet, confirmDialog, toast, field, numInput, qtyField, errorBox, showError, emptyState, badge } from './dom.js';
import { state, save, remove, uid } from '../store.js';
import * as C from '../calc.js';

const UNIT_OPTS = [['g', 'Вес (кг / г)'], ['ml', 'Объём (л / мл)'], ['pcs', 'Штуки']];

export function openIngredientsList() {
  openSheet('Сырьё', (body) => {
    body.appendChild(h('button', { class: 'btn btn-primary btn-wide', type: 'button', onclick: () => openIngredientForm(null), text: '+ Новое сырьё' }));
    const active = state.ingredients.filter((i) => !i.archived).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const arch = state.ingredients.filter((i) => i.archived).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    if (!active.length) body.appendChild(emptyState('Сырья пока нет', 'Добавьте муку, сахар, масло — всё, что покупаете для выпечки.'));
    const stocks = C.allStocks(state);
    const list = h('div', { class: 'list' });
    for (const i of active) {
      list.appendChild(h('button', { class: 'row', type: 'button', onclick: () => openIngredientCard(i.id) },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: i.name }), h('div', { class: 'row-sub', text: `Остаток: ${C.formatQty(stocks.get(i.id) || 0, i.baseUnit)}` })),
        h('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })));
    }
    body.appendChild(list);
    if (arch.length) {
      body.appendChild(h('h3', { class: 'sub-title', text: 'Архив' }));
      const al = h('div', { class: 'list' });
      for (const i of arch) {
        al.appendChild(h('div', { class: 'row static' },
          h('div', { class: 'row-main' }, h('div', { class: 'row-title muted', text: i.name })),
          h('button', { class: 'btn btn-small', type: 'button', text: 'Вернуть', onclick: async () => {
            await save('ingredients', { ...i, archived: false });
          } })));
      }
      body.appendChild(al);
    }
  }, { live: true });
}

/** Форма сырья. onSaved(ingredient) — после сохранения. */
export function openIngredientForm(ing, onSaved) {
  const isNew = !ing;
  const hasHist = !isNew && C.ingredientHasHistory(state, ing.id);
  openSheet(isNew ? 'Новое сырьё' : 'Сырьё', (body, api) => {
    const name = h('input', { type: 'text', value: ing ? ing.name : '', maxlength: '60', autocomplete: 'off', placeholder: 'Например: Мука' });
    const unit = h('select', { disabled: hasHist }, UNIT_OPTS.map(([v, t]) => h('option', { value: v, text: t })));
    unit.value = ing ? ing.baseUnit : 'g';
    const minQ = qtyField({ baseUnit: unit.value, baseQty: ing && ing.minStock > 0 ? ing.minStock : null, label: 'Минимальный остаток' });
    unit.addEventListener('change', () => minQ.setBaseUnit(unit.value));
    const lead = numInput({ value: ing ? ing.leadTimeDays : 2, label: 'За сколько дней заказывать' });
    const err = errorBox();
    body.append(
      field('Название', name),
      field('Как считаем', unit, hasHist ? 'Единицу нельзя менять, пока есть история' : null),
      field('Минимальный остаток (необязательно)', minQ.el, 'Когда остаток ниже — сырьё станет жёлтым'),
      field('За сколько дней нужно заказывать', lead, 'По умолчанию 2 дня'),
      err,
      h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Сохранить', onclick: async () => {
        const nm = C.normName(name.value);
        let e = C.validateName(nm, state.ingredients, ing && ing.id);
        let minStock = 0;
        if (!e && !minQ.isEmpty()) { minStock = minQ.get(); e = C.validateQty(minStock, { allowZero: true, label: 'Минимальный остаток' }); }
        const ld = C.parseNumber(lead.value);
        if (!e) e = C.validateQty(ld, { allowZero: true, max: 365, label: 'Дней на заказ' });
        if (e) return showError(err, e);
        const obj = { ...(ing || {}), id: ing ? ing.id : uid(), name: nm, baseUnit: unit.value, minStock, leadTimeDays: Math.round(ld), archived: ing ? !!ing.archived : false };
        await save('ingredients', obj);
        api.close();
        if (onSaved) onSaved(obj);
      } }));
    if (!isNew) {
      body.appendChild(h('button', { class: 'btn btn-danger btn-wide', type: 'button', text: hasHist ? 'Убрать в архив' : 'Удалить', onclick: async () => {
        if (await removeIngredient(ing)) api.close();
      } }));
    }
  });
}

export async function removeIngredient(ing) {
  const r = C.ingredientRemoveAction(state, ing.id);
  if (r.action === 'blocked') {
    await confirmDialog({ title: 'Сырьё используется', text: `«${ing.name}» есть в рецептах: ${r.products.map((p) => p.name).join(', ')}. Сначала уберите его из рецептов.`, okText: 'Понятно', single: true });
    return false;
  }
  if (r.action === 'archive') {
    const ok = await confirmDialog({ title: 'Убрать в архив?', text: `У «${ing.name}» есть история закупок и расхода. Её нельзя стереть, чтобы остатки и записи не сломались. Сырьё уйдёт в архив — вернуть можно в любой момент.`, okText: 'В архив' });
    if (!ok) return false;
    await save('ingredients', { ...ing, archived: true });
    toast('Убрано в архив');
    return true;
  }
  const ok = await confirmDialog({ title: 'Удалить сырьё?', text: `«${ing.name}» будет удалено.`, okText: 'Удалить', danger: true });
  if (!ok) return false;
  await remove('ingredients', ing.id);
  return true;
}

/** Быстрое создание сырья (из формы изделия/закупки). */
export function quickCreateIngredient(onCreated) {
  openIngredientForm(null, onCreated);
}

export function openIngredientCard(id) {
  openSheet('Сырьё', (body, api) => {
    const ing = state.ingredients.find((i) => i.id === id);
    if (!ing) { api.close(); return; }
    const today = C.todayISO();
    const a = C.analyzeIngredient(state, ing, today, state.settings.horizonDays);
    api.titleEl.textContent = ing.name;
    body.appendChild(h('div', { class: 'card' },
      h('div', { class: 'big-num' + (a.negative ? ' neg' : ''), text: C.formatQty(a.stock, ing.baseUnit) }),
      a.negative ? h('div', { class: 'warn-text', text: 'Остаток отрицательный — проверьте закупки' }) : null,
      h('div', { class: 'row-sub', text: a.avg != null ? `Расход в день: ${C.formatQty(a.avg, ing.baseUnit)}` : 'Расход: пока нет данных' }),
      a.daysLeft != null ? h('div', { class: 'row-sub', text: `Хватит на ${Math.floor(a.daysLeft)} ${C.pluralDays(Math.floor(a.daysLeft))} (до ${C.fmtDate(a.runOutDate)})` }) : null));
    body.appendChild(h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary', type: 'button', text: 'Корректировка остатка', onclick: () => openAdjustForm(ing) }),
      h('button', { class: 'btn', type: 'button', text: 'Изменить', onclick: () => openIngredientForm(ing) })));

    // История движения
    const ev = [];
    for (const p of state.purchases) if (p.ingredientId === id) ev.push({ date: p.date, kind: 'in', qty: p.qty, text: 'Закупка' + (p.note ? ` · ${p.note}` : ''), ts: p.id });
    for (const x of state.adjustments) if (x.ingredientId === id) ev.push({ date: x.date, kind: 'adj', qty: x.delta, text: 'Корректировка' + (x.reason ? ` · ${x.reason}` : ''), adj: x });
    const prodName = new Map(state.products.map((p) => [p.id, p.name]));
    for (const b of state.batches) {
      for (const c of b.consumption || []) if (c.ingredientId === id) ev.push({ date: b.date, kind: 'out', qty: -c.qty, text: `Замесы: ${prodName.get(b.productId) || '—'} × ${C.fmtNum(b.count, 2)}` });
    }
    ev.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0));
    body.appendChild(h('h3', { class: 'sub-title', text: 'История движения' }));
    if (!ev.length) body.appendChild(emptyState('Движений нет', 'Появятся после закупки или записи замесов.'));
    const list = h('div', { class: 'list' });
    for (const e of ev.slice(0, 200)) {
      list.appendChild(h('div', { class: 'row static' },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: e.text }), h('div', { class: 'row-sub', text: C.fmtDate(e.date, true) })),
        h('div', { class: 'qty ' + (e.qty < 0 ? 'neg' : 'pos'), text: (e.qty > 0 ? '+' : '') + C.formatQty(e.qty, ing.baseUnit) }),
        e.adj ? h('button', { class: 'btn btn-small', type: 'button', text: '✕', 'aria-label': 'Удалить корректировку', onclick: async () => {
          if (await confirmDialog({ title: 'Удалить корректировку?', text: 'Остаток изменится.', okText: 'Удалить', danger: true })) await remove('adjustments', e.adj.id);
        } }) : null));
    }
    body.appendChild(list);
  }, { live: true });
}

function openAdjustForm(ing) {
  openSheet('Корректировка остатка', (body, api) => {
    const cur = C.stockOf(state, ing.id);
    const q = qtyField({ baseUnit: ing.baseUnit, label: 'Фактический остаток', preferSmall: ing.baseUnit !== 'pcs' && cur < 1000 });
    const reason = h('input', { type: 'text', maxlength: '100', placeholder: 'Пересчитали, рассыпали, испортилось…', autocomplete: 'off' });
    const date = h('input', { type: 'date', value: C.todayISO() });
    const err = errorBox();
    const preview = h('div', { class: 'row-sub' });
    const upd = () => {
      if (q.isEmpty()) { preview.textContent = ''; return; }
      const v = q.get();
      preview.textContent = Number.isFinite(v) ? `Изменение: ${(v - cur > 0 ? '+' : '') + C.formatQty(v - cur, ing.baseUnit)}` : '';
    };
    q.input.addEventListener('input', upd); q.select.addEventListener('change', upd);
    body.append(
      h('div', { class: 'card' }, h('div', { class: 'row-sub', text: `Сейчас в программе: ${C.formatQty(cur, ing.baseUnit)}` })),
      field('Сколько реально осталось', q.el, 'Посчитайте руками и введите факт — программа сама найдёт разницу'),
      preview, field('Дата', date), field('Причина (необязательно)', reason), err,
      h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Сохранить', onclick: async () => {
        const v = q.get();
        let e = C.validateQty(v, { allowZero: true, label: 'Остаток' });
        if (!e && !C.isValidISODate(date.value)) e = 'Укажите дату';
        const delta = Math.round((v - cur) * 1e6) / 1e6;
        if (!e && delta === 0) e = 'Остаток совпадает с программой — менять нечего';
        if (e) return showError(err, e);
        await save('adjustments', { id: uid(), date: date.value, ingredientId: ing.id, delta, reason: C.normName(reason.value) });
        api.close(); toast('Остаток исправлен');
      } }));
  });
}
