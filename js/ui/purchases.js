import { h, openSheet, confirmDialog, toast, field, numInput, qtyField, errorBox, showError, emptyState, section, pickSelect } from './dom.js';
import { state, save, write, remove, uid } from '../store.js';
import * as C from '../calc.js';
import { quickCreateIngredient } from './ingredients.js';

export function renderPurchases(root) {
  const cur = state.settings.currency;
  const ingById = new Map(state.ingredients.map((i) => [i.id, i]));
  const hasIng = state.ingredients.some((i) => !i.archived);

  root.appendChild(h('button', { class: 'btn btn-primary btn-big btn-wide', type: 'button', text: '+ Записать закупку', onclick: () => openPurchaseForm(null) }));
  if (!hasIng) {
    root.appendChild(emptyState('Сначала добавьте сырьё', 'Можно прямо в форме закупки нажать «+ Новое сырьё».'));
  }
  if (!state.purchases.length) {
    root.appendChild(emptyState('Закупок пока нет', 'Записывайте, что купили — так программа знает остатки. Можно внести сразу несколько позиций, как в накладной.'));
    return;
  }

  // Статистика
  const spent = C.spentInMonth(state, C.todayISO());
  const prices = state.ingredients.map((i) => ({ i, p: C.lastUnitPrice(state, i.id) })).filter((x) => x.p);
  const stat = section('Статистика');
  stat.appendChild(h('div', { class: 'card' }, h('div', { class: 'row-sub', text: 'Потрачено в этом месяце' }), h('div', { class: 'big-num', text: C.fmtMoney(spent, cur) })));
  if (prices.length) {
    const det = h('details', { class: 'details' }, h('summary', { text: 'Последние цены за единицу' }));
    const l = h('div', { class: 'list' });
    for (const { i, p } of prices.sort((a, b) => a.i.name.localeCompare(b.i.name, 'ru'))) {
      l.appendChild(h('div', { class: 'row static' }, h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: i.name }), h('div', { class: 'row-sub', text: C.fmtDate(p.date, true) })), h('div', { class: 'qty', text: `${C.fmtMoney(p.price, cur)} / ${p.unit}` })));
    }
    det.appendChild(l);
    stat.appendChild(det);
  }
  root.appendChild(stat);

  const sorted = [...state.purchases].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const groups = new Map();
  for (const p of sorted) { if (!groups.has(p.date)) groups.set(p.date, []); groups.get(p.date).push(p); }
  for (const [date, items] of groups) {
    const total = items.reduce((s, x) => s + (x.price || 0), 0);
    const sec = section(C.fmtDate(date, true) + (total ? ` · ${C.fmtMoney(total, cur)}` : ''));
    const list = h('div', { class: 'list' });
    for (const p of items) {
      const ing = ingById.get(p.ingredientId);
      list.appendChild(h('button', { class: 'row', type: 'button', onclick: () => openPurchaseForm(p) },
        h('div', { class: 'row-main' },
          h('div', { class: 'row-title', text: ing ? ing.name : '—' }),
          h('div', { class: 'row-sub', text: [p.price ? C.fmtMoney(p.price, cur) : null, p.note].filter(Boolean).join(' · ') || 'без цены' })),
        h('div', { class: 'qty pos', text: '+' + (ing ? C.formatQty(p.qty, ing.baseUnit) : p.qty) }),
        h('span', { class: 'chev', 'aria-hidden': 'true', text: '›' })));
    }
    sec.appendChild(list);
    root.appendChild(sec);
  }
}

/** Форма закупки. purchase=null — «накладная» из нескольких строк. */
function openPurchaseForm(purchase) {
  const isNew = !purchase;
  openSheet(isNew ? 'Закупка' : 'Изменить закупку', (body, api) => {
    const date = h('input', { type: 'date', value: purchase ? purchase.date : C.todayISO(), max: C.addDays(C.todayISO(), 1) });
    const note = h('input', { type: 'text', maxlength: '100', value: purchase ? purchase.note || '' : '', placeholder: 'Где купили, № накладной…', autocomplete: 'off' });
    const rowsBox = h('div', { class: 'recipe-rows' });
    const rows = [];
    const err = errorBox();
    const choices = () => state.ingredients.filter((i) => !i.archived || (purchase && i.id === purchase.ingredientId)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));

    function addRow(init) {
      const r = {};
      const ing0 = init ? state.ingredients.find((i) => i.id === init.ingredientId) : null;
      r.pick = pickSelect(choices(), { value: init ? init.ingredientId : '', placeholder: 'Выберите сырьё', onChange: (v) => { const i = state.ingredients.find((x) => x.id === v); if (i) r.q.setBaseUnit(i.baseUnit); } });
      r.q = qtyField({ baseUnit: ing0 ? ing0.baseUnit : 'g', baseQty: init ? init.qty : null, label: 'Количество' });
      r.price = numInput({ value: init && init.price ? init.price : '', placeholder: `Сумма, ${state.settings.currency} (необязательно)`, label: 'Общая сумма' });
      r.el = h('div', { class: 'recipe-row' }, r.pick.el,
        h('div', { class: 'recipe-qty' }, r.q.el, isNew ? h('button', { class: 'btn btn-small', type: 'button', 'aria-label': 'Убрать позицию', text: '✕', onclick: () => { if (rows.length > 1) { rows.splice(rows.indexOf(r), 1); r.el.remove(); } } }) : null),
        r.price);
      rows.push(r); rowsBox.appendChild(r.el);
    }
    addRow(purchase);

    body.append(field('Дата', date), rowsBox);
    if (isNew) {
      body.appendChild(h('div', { class: 'btn-row' },
        h('button', { class: 'btn', type: 'button', text: '+ Ещё позиция', onclick: () => addRow() }),
        h('button', { class: 'btn', type: 'button', text: '+ Новое сырьё', onclick: () => quickCreateIngredient((ing) => {
          for (const r of rows) r.pick.setItems(choices());
          let t = rows.find((r) => !r.pick.get());
          if (!t) { addRow(); t = rows[rows.length - 1]; }
          t.pick.set(ing.id); t.q.setBaseUnit(ing.baseUnit);
        }) })));
    }
    body.append(field('Заметка', note), err,
      h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Сохранить', onclick: async () => {
        let e = C.isValidISODate(date.value) ? null : 'Укажите дату';
        if (!e && date.value > C.addDays(C.todayISO(), 1)) e = 'Дата в будущем — проверьте её';
        const out = [];
        if (!e) {
          for (const r of rows) {
            const id = r.pick.get();
            const emptyRow = !id && r.q.isEmpty() && r.price.value.trim() === '';
            if (emptyRow && rows.length > 1) continue;
            if (!id) { e = 'Выберите сырьё'; break; }
            const q = r.q.get();
            e = C.validateQty(q, { label: 'Количество' });
            if (e) break;
            let price = null;
            if (r.price.value.trim() !== '') { price = C.parseNumber(r.price.value); e = Number.isFinite(price) ? C.validatePrice(price) : 'Цена: введите число'; if (e) break; }
            out.push({ ingredientId: id, qty: q, price });
          }
        }
        if (!e && !out.length) e = 'Добавьте хотя бы одну позицию';
        if (e) return showError(err, e);
        const nt = C.normName(note.value);
        if (isNew) {
          await write({ puts: { purchases: out.map((x) => ({ id: uid(), date: date.value, ingredientId: x.ingredientId, qty: x.qty, price: x.price, note: nt })) } });
        } else {
          const x = out[0];
          await save('purchases', { ...purchase, date: date.value, ingredientId: x.ingredientId, qty: x.qty, price: x.price, note: nt });
        }
        api.close(); toast(isNew ? `Записано позиций: ${out.length}` : 'Сохранено');
      } }));
    if (!isNew) body.appendChild(h('button', { class: 'btn btn-danger btn-wide', type: 'button', text: 'Удалить закупку', onclick: async () => {
      if (await confirmDialog({ title: 'Удалить закупку?', text: 'Остаток сырья уменьшится на эту закупку.', okText: 'Удалить', danger: true })) { await remove('purchases', purchase.id); api.close(); toast('Удалено'); }
    } }));
  });
}
