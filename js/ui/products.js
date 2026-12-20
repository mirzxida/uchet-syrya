import { h, fab, openSheet, confirmDialog, toast, field, numInput, qtyField, errorBox, showError, emptyState, section, pickSelect } from './dom.js';
import { state, save, remove, uid } from '../store.js';
import * as C from '../calc.js';
import { openIngredientsList, quickCreateIngredient } from './ingredients.js';

function pencil() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of [['viewBox', '0 0 24 24'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
  const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4'); svg.appendChild(p);
  return svg;
}

export function renderProducts(root) {
  fab(root, [{ text: 'Сырьё', onclick: openIngredientsList }, { text: '+ Изделие', primary: true, onclick: () => openProductForm(null) }]);

  const active = state.products.filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const arch = state.products.filter((p) => p.archived).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  const byId = new Map(state.ingredients.map((i) => [i.id, i]));

  if (!state.ingredients.length) {
    root.appendChild(emptyState('Сначала добавьте сырьё', 'Порядок такой: сырьё → изделие с рецептом → закупка → замесы. Нажмите «Сырьё» и добавьте муку, сахар, масло.'));
  } else if (!active.length) {
    root.appendChild(emptyState('Изделий пока нет', 'Нажмите «+ Новое изделие» и укажите, сколько сырья уходит на один замес.'));
  }
  const grid = h('div', { class: 'cards' });
  for (const p of active) {
    const items = (p.recipe || []).map((r) => ({ ing: byId.get(r.ingredientId), qty: r.qtyPerBatch })).filter((x) => x.ing);
    grid.appendChild(h('div', { class: 'pcard', role: 'button', tabindex: '0', onclick: () => openProductForm(p) },
      h('div', { class: 'pcard-head' },
        h('div', { class: 'pcard-title', text: p.name }),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Изменить ' + p.name, onclick: (e) => { e.stopPropagation(); openProductForm(p); } }, pencil())),
      h('div', { class: 'pcard-sub', text: 'Ингр. на 1 замес:' + (p.outputPerBatch ? ` (≈${C.fmtNum(p.outputPerBatch, 0)} шт)` : '') }),
      h('ul', { class: 'pcard-list' }, items.map((x) => h('li', null, h('span', { text: x.ing.name }), h('b', { text: C.formatQty(x.qty, x.ing.baseUnit) }))))));
  }
  root.appendChild(grid);
  if (arch.length) {
    root.appendChild(h('h3', { class: 'sub-title', text: 'Архив изделий' }));
    const al = h('div', { class: 'list' });
    for (const p of arch) al.appendChild(h('div', { class: 'row static' },
      h('div', { class: 'row-main' }, h('div', { class: 'row-title muted', text: p.name })),
      h('button', { class: 'btn btn-small', type: 'button', text: 'Вернуть', onclick: () => save('products', { ...p, archived: false }) })));
    root.appendChild(al);
  }
}

function openProductForm(product) {
  const isNew = !product;
  openSheet(isNew ? 'Новое изделие' : 'Изделие', (body, api) => {
    const name = h('input', { type: 'text', value: product ? product.name : '', maxlength: '60', autocomplete: 'off', placeholder: 'Например: Булочки' });
    const out = numInput({ value: product && product.outputPerBatch ? product.outputPerBatch : '', label: 'Выход штук с замеса', placeholder: 'необязательно' });
    const rowsBox = h('div', { class: 'recipe-rows' });
    const rows = [];
    const err = errorBox();

    function ingredientChoices() {
      return state.ingredients.filter((i) => !i.archived).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    }
    function addRow(ingredientId = '', qty = null) {
      const r = {};
      const items = ingredientChoices();
      const pick = pickSelect(items, { value: ingredientId, placeholder: 'Выберите сырьё', onChange: (v) => {
        const ing = state.ingredients.find((i) => i.id === v);
        if (ing) r.q.setBaseUnit(ing.baseUnit);
      } });
      const ing0 = state.ingredients.find((i) => i.id === ingredientId);
      r.pick = pick;
      r.q = qtyField({ baseUnit: ing0 ? ing0.baseUnit : 'g', baseQty: qty, preferSmall: true, label: 'Количество на замес' });
      r.el = h('div', { class: 'recipe-row' },
        pick.el,
        h('div', { class: 'recipe-qty' }, r.q.el,
          h('button', { class: 'btn btn-small', type: 'button', 'aria-label': 'Убрать ингредиент', text: '✕', onclick: () => { rows.splice(rows.indexOf(r), 1); r.el.remove(); } })));
      rows.push(r); rowsBox.appendChild(r.el);
    }
    for (const r of (product ? product.recipe : [])) addRow(r.ingredientId, r.qtyPerBatch);
    if (isNew) addRow();

    body.append(
      field('Название', name),
      field('Выход штук с одного замеса (необязательно)', out),
      h('h3', { class: 'sub-title', text: 'Рецепт на ОДИН замес' }),
      rowsBox,
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn', type: 'button', text: '+ Ингредиент', onclick: () => addRow() }),
        h('button', { class: 'btn', type: 'button', text: '+ Новое сырьё', onclick: () => quickCreateIngredient((ing) => {
          const items = ingredientChoices();
          for (const r of rows) r.pick.setItems(items);
          let target = rows.find((r) => !r.pick.get());
          if (!target) { addRow(); target = rows[rows.length - 1]; }
          target.pick.set(ing.id); target.q.setBaseUnit(ing.baseUnit);
        }) })),
      err,
      h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Сохранить', onclick: async () => {
        const nm = C.normName(name.value);
        let e = C.validateName(nm, state.products, product && product.id);
        let output = null;
        if (!e && out.value.trim() !== '') { output = C.parseNumber(out.value); e = C.validateQty(output, { max: 1e6, label: 'Выход с замеса' }); }
        const recipe = [];
        const seen = new Set();
        if (!e) {
          for (const r of rows) {
            const id = r.pick.get();
            if (!id && r.q.isEmpty()) continue;
            if (!id) { e = 'Выберите сырьё в каждой строке рецепта'; break; }
            if (seen.has(id)) { e = 'Одно сырьё указано в рецепте дважды'; break; }
            seen.add(id);
            const q = r.q.get();
            const qe = C.validateQty(q, { label: 'Количество в рецепте' });
            if (qe) { e = qe; break; }
            recipe.push({ ingredientId: id, qtyPerBatch: q });
          }
        }
        if (!e && !recipe.length) e = 'Добавьте в рецепт хотя бы одно сырьё';
        if (e) return showError(err, e);
        const obj = { ...(product || {}), id: product ? product.id : uid(), name: nm, outputPerBatch: output, recipe, archived: product ? !!product.archived : false };
        await save('products', obj);
        api.close();
        toast(isNew ? 'Изделие добавлено' : 'Сохранено');
      } }));
    if (!isNew) {
      const hist = C.productHasHistory(state, product.id);
      if (hist) body.appendChild(h('div', { class: 'note', text: 'Старые записи замесов сохраняют прежний расход. Новый рецепт применится к новым записям и к тем, что вы отредактируете.' }));
      body.appendChild(h('button', { class: 'btn btn-danger btn-wide', type: 'button', text: hist ? 'Убрать в архив' : 'Удалить', onclick: async () => {
        if (hist) {
          if (!await confirmDialog({ title: 'Убрать в архив?', text: `У «${product.name}» есть история замесов — её нельзя стереть, чтобы остатки не сломались. Изделие уйдёт в архив и пропадёт из быстрых кнопок. Вернуть можно в любой момент.`, okText: 'В архив' })) return;
          await save('products', { ...product, archived: true });
          toast('Убрано в архив');
        } else {
          if (!await confirmDialog({ title: 'Удалить изделие?', text: `«${product.name}» будет удалено.`, okText: 'Удалить', danger: true })) return;
          await remove('products', product.id);
        }
        api.close();
      } }));
    }
  });
}
