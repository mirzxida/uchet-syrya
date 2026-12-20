import { h, openSheet, toast, section, emptyState, field, numInput, confirmDialog } from './dom.js';
import { state, setSetting, save, write, uid } from '../store.js';
import * as C from '../calc.js';
import { openIngredientCard } from './ingredients.js';
import { exportBackup } from './more.js';
import { loadDemo } from './demo.js';

const STATUS_TEXT = { red: 'Купить срочно', yellow: 'Скоро кончится', green: 'Хватает', gray: 'Нет данных' };

export function renderDashboard(root, go) {
  const today = C.todayISO();
  const s = state.settings;
  const noData = !state.ingredients.length && !state.products.length;

  if (noData) { root.appendChild(onboarding(go)); return; }

  const analysis = C.analyzeAll(state, today, s.horizonDays);
  const red = analysis.filter((a) => a.status === 'red');
  const yellow = analysis.filter((a) => a.status === 'yellow');

  const todo = red.length ? `Срочно купить: ${red.slice(0, 3).map((a) => a.ingredient.name).join(', ')}${red.length > 3 ? ' и др.' : ''}`
    : yellow.length ? `Скоро закончится: ${yellow.slice(0, 3).map((a) => a.ingredient.name).join(', ')}` : 'Сырья хватает, покупать ничего не нужно';
  root.appendChild(h('div', { class: 'hint-card' }, h('strong', { text: 'Что сделать сейчас' }), todo));
  // Сводка
  const sum = h('div', { class: 'summary' },
    h('div', { class: 'sum-item red' }, h('div', { class: 'sum-num', text: String(red.length) }), h('div', { class: 'sum-label', text: 'купить срочно' })),
    h('div', { class: 'sum-item yellow' }, h('div', { class: 'sum-num', text: String(yellow.length) }), h('div', { class: 'sum-label', text: 'скоро кончится' })),
    h('div', { class: 'sum-item green' }, h('div', { class: 'sum-num', text: String(analysis.filter((a) => a.status === 'green').length) }), h('div', { class: 'sum-label', text: 'в порядке' })));
  root.appendChild(sum);

  // Резервная копия
  const age = C.backupAgeDays(s.lastBackupAt);
  if (C.backupNeeded(s.lastBackupAt)) {
    root.appendChild(h('div', { class: 'alert' },
      h('div', { class: 'alert-text' },
        h('strong', { text: 'Сделайте резервную копию' }),
        h('div', { text: s.lastBackupAt ? `Последняя копия: ${C.fmtDate(C.toISODate(new Date(s.lastBackupAt)), true)} (${age} ${C.pluralDays(age)} назад)` : 'Резервной копии ещё не было. Если телефон потеряется, данные пропадут.' })),
      h('button', { class: 'btn btn-primary', type: 'button', text: 'Сохранить', onclick: () => exportBackup() })));
  } else {
    root.appendChild(h('div', { class: 'ok-line', text: `Резервная копия: ${C.fmtDate(C.toISODate(new Date(s.lastBackupAt)), true)}` }));
  }

  // Что докупить
  const buyBlock = section('Что докупить');
  buyBlock.appendChild(h('button', { class: 'btn btn-wide', type: 'button', text: 'Список покупок', onclick: openShopping }));
  if (!analysis.length) {
    buyBlock.appendChild(emptyState('Сырья пока нет', 'Откройте «Изделия» → «Сырьё» и добавьте первое сырьё.'));
  } else {
    const list = h('div', { class: 'list' });
    for (const a of analysis) list.appendChild(ingredientRow(a));
    buyBlock.appendChild(list);
  }
  root.appendChild(buyBlock);

  // Сколько замесов хватит
  const bp = C.batchesPossibleAll(state);
  const bb = section('Сколько замесов хватит');
  if (!bp.length) bb.appendChild(emptyState('Изделий пока нет', 'Добавьте изделие с рецептом во вкладке «Изделия».'));
  else {
    const list = h('div', { class: 'list' });
    for (const r of bp) {
      let sub, cls = '';
      if (r.empty) sub = 'В рецепте нет сырья';
      else if (r.count === 0) { sub = `Не хватит: ${r.limiting ? r.limiting.name.toLocaleLowerCase('ru') : 'сырья'}`; cls = 'neg'; }
      else sub = `Ограничивает: ${r.limiting ? r.limiting.name.toLocaleLowerCase('ru') : '—'}`;
      list.appendChild(h('div', { class: 'row static' },
        h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: r.product.name }), h('div', { class: 'row-sub ' + cls, text: sub })),
        h('div', { class: 'qty big ' + (r.count === 0 ? 'neg' : ''), text: r.empty ? '—' : `${r.count} ${r.count === 1 ? 'замес' : r.count >= 2 && r.count <= 4 ? 'замеса' : 'замесов'}` })));
    }
    bb.appendChild(list);
  }
  root.appendChild(bb);
}

function ingredientRow(a) {
  const ing = a.ingredient;
  const lines = [];
  lines.push(`Остаток: ${C.formatQty(a.stock, ing.baseUnit)}`);
  if (a.avg != null) lines.push(a.avg > 0 ? `Расход: ${C.formatQty(a.avg, ing.baseUnit)}/день` : 'Не расходуется');
  else lines.push(a.reason === 'нет движений' ? 'Пока нет движений' : 'Расход: пока нет данных');
  const extra = [];
  if (a.stock <= 0 && a.reason !== 'нет движений') extra.push(a.negative ? 'Закончилось · проверьте закупки' : 'Закончилось');
  else if (a.daysLeft != null) {
    const d = Math.floor(a.daysLeft);
    extra.push(`Хватит на ${d} ${C.pluralDays(d)} (до ${C.fmtDate(a.runOutDate)})`);
    extra.push(`Заказать до: ${C.fmtDate(a.orderBy)}`);
  }
  if (a.negative && a.stock <= 0 && !extra.some((x) => x.includes('проверьте'))) extra.push('проверьте закупки');
  return h('button', { class: 'row status-' + a.status, type: 'button', onclick: () => openIngredientCard(ing.id) },
    h('span', { class: 'dot ' + a.status, 'aria-hidden': 'true' }),
    h('div', { class: 'row-main' },
      h('div', { class: 'row-title', text: ing.name }),
      h('div', { class: 'row-sub' + (a.negative ? ' neg' : ''), text: lines.join(' · ') }),
      ...extra.map((t) => h('div', { class: 'row-sub' + (a.status === 'red' ? ' neg' : ''), text: t }))),
    h('span', { class: 'badge ' + a.status, text: STATUS_TEXT[a.status] }));
}

function openShopping() {
  openSheet('Список покупок', (body, api) => {
    const days = h('input', { type: 'text', inputmode: 'decimal', value: String(state.settings.shopDays), autocomplete: 'off', 'aria-label': 'На сколько дней' });
    const out = h('div');
    const draw = () => {
      let d = C.parseNumber(days.value);
      if (!Number.isFinite(d) || d <= 0 || d > 365) d = state.settings.shopDays;
      d = Math.round(d);
      const list = C.shoppingList(state, C.todayISO(), d, state.settings.horizonDays);
      const text = C.shoppingText(list, d);
      out.replaceChildren();
      if (!list.length) out.appendChild(emptyState('Покупать нечего', 'На выбранный срок всего хватает (или ещё нет данных о расходе).'));
      else {
        const l = h('div', { class: 'list' });
        for (const x of list) l.appendChild(h('div', { class: 'row static' },
          h('span', { class: 'dot ' + x.status, 'aria-hidden': 'true' }),
          h('div', { class: 'row-main' }, h('div', { class: 'row-title', text: x.ingredient.name }), h('div', { class: 'row-sub', text: `Сейчас: ${C.formatQty(x.stock, x.ingredient.baseUnit)}` })),
          h('div', { class: 'qty big', text: C.formatQty(x.need, x.ingredient.baseUnit) })));
        out.appendChild(l);
        out.appendChild(h('div', { class: 'btn-row' },
          h('button', { class: 'btn btn-primary', type: 'button', text: 'Поделиться', onclick: () => shareText(text) }),
          h('button', { class: 'btn', type: 'button', text: 'Скопировать', onclick: () => copyText(text) })));
      }
    };
    days.addEventListener('input', draw);
    body.append(field('На сколько дней вперёд', days, 'Нужно = средний расход × дни − остаток'), out);
    draw();
  });
}

async function shareText(text) {
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  copyText(text);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Скопировано');
  } catch {
    const ta = h('textarea', { value: text, class: 'hidden-ta' });
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('Скопировано'); } catch { toast('Не удалось скопировать'); }
    ta.remove();
  }
}

function onboarding(go) {
  const step = (n, t, d) => h('div', { class: 'step' }, h('div', { class: 'step-n', text: String(n) }), h('div', null, h('div', { class: 'row-title', text: t }), h('div', { class: 'row-sub', text: d })));
  return h('div', { class: 'onboard' },
    h('h1', { class: 'hero', text: 'Учёт сырья' }),
    h('p', { class: 'lead', text: 'Программа считает остатки муки, масла, яиц и подсказывает, что пора докупить. Всё хранится на вашем телефоне и работает без интернета.' }),
    step(1, 'Добавьте сырьё и изделия', 'Вкладка «Изделия»: сначала сырьё, затем рецепт (сколько сырья на один замес).'),
    step(2, 'Запишите закупки', 'Вкладка «Закупки»: что и сколько купили. Можно сразу несколько позиций — как в накладной.'),
    step(3, 'Отмечайте замесы', 'Вкладка «Замесы»: нажмите «+1 замес» — остатки пересчитаются сами.'),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-primary', type: 'button', text: 'Начать: добавить сырьё', onclick: () => go('products') }),
      h('button', { class: 'btn', type: 'button', text: 'Загрузить демо-данные', onclick: async () => { await loadDemo(); toast('Демо-данные загружены. Удалить их можно в «Ещё»'); } })));
}
