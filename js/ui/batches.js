import { h, openSheet, confirmDialog, toast, field, numInput, errorBox, showError, emptyState, section, clear } from './dom.js';
import { state, save, remove, uid } from '../store.js';
import * as C from '../calc.js';

const expanded = new Set();

export function renderBatches(root) {
  const today = C.todayISO();
  const products = state.products.filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const ingById = new Map(state.ingredients.map((i) => [i.id, i]));
  const prodById = new Map(state.products.map((p) => [p.id, p]));

  root.appendChild(h('button', { class: 'btn btn-primary btn-big btn-wide', type: 'button', text: '+ Записать замесы', disabled: !products.length, onclick: () => openBatchForm(null) }));

  if (!products.length) {
    root.appendChild(emptyState('Сначала добавьте изделие', 'Во вкладке «Изделия» создайте изделие с рецептом — потом здесь можно будет записывать замесы.'));
  } else {
    const quick = section('Сегодня — быстрый ввод');
    const todayCount = new Map();
    for (const b of state.batches) if (b.date === today) todayCount.set(b.productId, (todayCount.get(b.productId) || 0) + b.count);
    const list = h('div', { class: 'list' });
    for (const p of products) {
      const n = todayCount.get(p.id) || 0;
      list.appendChild(h('div', { class: 'row static' },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: p.name }), h('div', { class: 'row-sub', text: n ? `Сегодня: ${C.fmtNum(n, 2)}` : 'Сегодня пока нет' })),
        h('button', { class: 'btn btn-primary', type: 'button', text: '+1 замес', onclick: async () => {
          await save('batches', C.buildBatch({ id: uid(), date: today, product: p, count: 1, note: '' }));
          toast(`${p.name}: +1 замес`);
        } })));
    }
    quick.appendChild(list);
    root.appendChild(quick);
  }

  // История по датам
  const sorted = [...state.batches].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  if (!sorted.length) {
    if (products.length) root.appendChild(emptyState('Записей пока нет', 'Нажмите «+1 замес» или «Записать замесы».'));
    return;
  }
  const groups = new Map();
  for (const b of sorted) { if (!groups.has(b.date)) groups.set(b.date, []); groups.get(b.date).push(b); }
  for (const [date, items] of groups) {
    const sec = section(date === today ? 'Сегодня, ' + C.fmtDate(date) : C.fmtDate(date, true));
    const list = h('div', { class: 'list' });
    for (const b of items) {
      const p = prodById.get(b.productId);
      const open = expanded.has(b.id);
      const cons = h('div', { class: 'consumption', hidden: !open });
      for (const c of b.consumption || []) {
        const ing = ingById.get(c.ingredientId);
        cons.appendChild(h('div', { class: 'cons-line' }, h('span', { text: ing ? ing.name : '—' }), h('span', { text: ing ? C.formatQty(c.qty, ing.baseUnit) : '' })));
      }
      if (!(b.consumption || []).length) cons.appendChild(h('div', { class: 'row-sub', text: 'Расход сырья не записан' }));
      list.appendChild(h('div', { class: 'row-block' },
        h('button', { class: 'row', type: 'button', 'aria-expanded': String(open), onclick: () => { if (expanded.has(b.id)) expanded.delete(b.id); else expanded.add(b.id); cons.hidden = !expanded.has(b.id); } },
          h('div', { class: 'row-main' },
            h('div', { class: 'row-title', text: (p ? p.name : 'Изделие удалено') + (p && p.archived ? ' (архив)' : '') }),
            b.note ? h('div', { class: 'row-sub', text: b.note }) : null,
            h('div', { class: 'row-sub', text: 'Показать расход сырья' })),
          h('div', { class: 'qty big', text: '× ' + C.fmtNum(b.count, 2) })),
        cons,
        h('div', { class: 'btn-row tight' },
          h('button', { class: 'btn btn-small', type: 'button', text: 'Изменить', onclick: () => openBatchForm(b) }),
          h('button', { class: 'btn btn-small btn-danger-text', type: 'button', text: 'Удалить', onclick: async () => {
            if (await confirmDialog({ title: 'Удалить запись?', text: `${p ? p.name : 'Запись'} × ${C.fmtNum(b.count, 2)} за ${C.fmtDate(b.date)}. Сырьё вернётся в остаток.`, okText: 'Удалить', danger: true })) { await remove('batches', b.id); toast('Удалено'); }
          } }))));
    }
    sec.appendChild(list);
    root.appendChild(sec);
  }
}

function openBatchForm(batch) {
  const isNew = !batch;
  openSheet(isNew ? 'Записать замесы' : 'Изменить запись', (body, api) => {
    // в списке: активные изделия + изделие этой записи (даже если в архиве)
    const prods = state.products.filter((p) => !p.archived || (batch && p.id === batch.productId)).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const date = h('input', { type: 'date', value: batch ? batch.date : C.todayISO(), max: C.addDays(C.todayISO(), 1) });
    const prod = h('select', { 'aria-label': 'Изделие' }, prods.map((p) => h('option', { value: p.id, text: p.name })));
    if (batch) prod.value = batch.productId;
    const count = numInput({ value: batch ? batch.count : 1, label: 'Количество замесов' });
    const note = h('input', { type: 'text', maxlength: '100', value: batch ? batch.note || '' : '', placeholder: 'Заметка (необязательно)', autocomplete: 'off' });
    const err = errorBox();
    const recalc = h('input', { type: 'checkbox' });
    const preview = h('div', { class: 'consumption' });
    const val = () => C.parseNumber(count.value);
    const drawPreview = () => {
      clear(preview);
      const p = state.products.find((x) => x.id === prod.value);
      const v = val();
      if (!p || !Number.isFinite(v) || v <= 0) return;
      preview.appendChild(h('div', { class: 'row-sub', text: 'Уйдёт сырья:' }));
      for (const c of C.computeConsumption(p.recipe, v)) {
        const ing = state.ingredients.find((i) => i.id === c.ingredientId);
        if (ing) preview.appendChild(h('div', { class: 'cons-line' }, h('span', { text: ing.name }), h('span', { text: C.formatQty(c.qty, ing.baseUnit) })));
      }
    };
    const step = (d) => {
      let v = val();
      if (!Number.isFinite(v)) v = 0;
      v = Math.round((v + d) * 100) / 100;
      if (v <= 0) v = d < 0 && val() > 0 ? val() : 1; // меньше нуля не опускаем
      count.value = String(v).replace('.', ',');
      drawPreview();
    };
    count.addEventListener('input', drawPreview);
    prod.addEventListener('change', drawPreview);
    body.append(
      field('Дата', date), field('Изделие', prod),
      field('Количество замесов', h('div', { class: 'stepper' },
        h('button', { class: 'btn step-btn', type: 'button', 'aria-label': 'Минус', text: '−', onclick: () => step(-1) }),
        count,
        h('button', { class: 'btn step-btn', type: 'button', 'aria-label': 'Плюс', text: '+', onclick: () => step(1) })), 'Можно дробное: 0,5'),
      preview, field('Заметка', note), err,
      h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Сохранить', onclick: async () => {
        const p = state.products.find((x) => x.id === prod.value);
        const v = val();
        let e = !p ? 'Выберите изделие' : C.validateQty(v, { max: C.MAX_COUNT, label: 'Число замесов' });
        if (!e && !C.isValidISODate(date.value)) e = 'Укажите дату';
        if (!e && date.value > C.addDays(C.todayISO(), 1)) e = 'Дата в будущем — проверьте её';
        if (e) return showError(err, e);
        const rounded = Math.round(v * 100) / 100;
        const obj = isNew ? C.buildBatch({ id: uid(), date: date.value, product: p, count: rounded, note: C.normName(note.value) })
          : C.rebuildBatch(batch, { date: date.value, count: rounded, note: C.normName(note.value) }, p, recalc.checked);
        await save('batches', obj);
        api.close(); toast(isNew ? 'Записано' : 'Сохранено, остатки пересчитаны');
      } }));
    if (!isNew) body.append(
      h('label', { class: 'check' }, recalc, h('span', { text: 'Пересчитать по текущему рецепту' })),
      h('div', { class: 'note', text: 'По умолчанию расход остаётся таким, каким был в тот день (меняется только пропорционально числу замесов). Галочка — если рецепт изменился и запись нужно пересчитать по новому.' }));
    drawPreview();
  });
}
