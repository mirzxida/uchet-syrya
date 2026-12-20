// Мини-помощники для интерфейса. Пользовательский текст — только через textContent.
import { unitsFor, parseNumber, splitForInput } from '../calc.js';

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else if (k instanceof Node) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}
export function clear(el) { el.replaceChildren(); return el; }

// ---------- Всплывающее сообщение ----------
let toastTimer;
export function toast(text, ms = 2600) {
  let t = document.getElementById('toast');
  if (!t) { t = h('div', { id: 'toast', role: 'status' }); document.body.appendChild(t); }
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Листы (модальные окна на весь экран) ----------
const sheets = [];
export function openSheet(title, build, { live = false } = {}) {
  const body = h('div', { class: 'sheet-body' });
  const titleEl = h('div', { class: 'sheet-title', text: title });
  const api = {
    live, body, titleEl,
    close() {
      const i = sheets.indexOf(api);
      if (i >= 0) sheets.splice(i, 1);
      overlay.remove();
    },
    rebuild() {
      const st = body.scrollTop;
      clear(body);
      build(body, api);
      body.scrollTop = st;
    },
  };
  const overlay = h('div', { class: 'sheet-overlay' },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'sheet-head' },
        h('button', { class: 'link-btn', type: 'button', onclick: () => api.close(), text: 'Закрыть' }),
        titleEl, h('span', { class: 'sheet-spacer' })),
      body));
  document.body.appendChild(overlay);
  sheets.push(api);
  build(body, api);
  return api;
}
/** Перестроить «живые» листы (списки) после изменения данных. */
export function refreshSheets() {
  for (const s of [...sheets]) if (s.live) s.rebuild();
}

// ---------- Подтверждение ----------
export function confirmDialog({ title, text, okText = 'ОК', cancelText = 'Отмена', danger = false, single = false }) {
  return new Promise((resolve) => {
    const finish = (v) => { overlay.remove(); resolve(v); };
    const overlay = h('div', { class: 'dialog-overlay' },
      h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true' },
        h('div', { class: 'dialog-title', text: title }),
        text ? h('div', { class: 'dialog-text', text }) : null,
        h('div', { class: 'dialog-actions' },
          single ? null : h('button', { class: 'btn', type: 'button', onclick: () => finish(false), text: cancelText }),
          h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), type: 'button', onclick: () => finish(true), text: okText }))));
    document.body.appendChild(overlay);
  });
}

// ---------- Поля ввода ----------
export function numInput({ value = '', placeholder = '', label = '', onInput } = {}) {
  return h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder, 'aria-label': label || placeholder, value: String(value).replace('.', ','), oninput: onInput });
}
export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), control, hint ? h('span', { class: 'field-hint', text: hint }) : null);
}
export function errorBox() {
  return h('div', { class: 'form-error', role: 'alert', hidden: true });
}
export function showError(box, msg) {
  if (!msg) { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false; box.textContent = msg;
  box.scrollIntoView({ block: 'nearest' });
}

/** Поле «количество + единица». get() возвращает число в базовых единицах (NaN, если пусто/неверно). */
export function qtyField({ baseUnit = 'g', baseQty = null, preferSmall = false, label = 'Количество' } = {}) {
  const input = numInput({ placeholder: '0', label });
  const select = h('select', { 'aria-label': 'Единица' });
  const wrap = h('div', { class: 'qty-field' }, input, select);
  let curBase = baseUnit;
  function fillUnits(unit, selectedId) {
    clear(select);
    const list = unitsFor(unit);
    for (const u of list) select.appendChild(h('option', { value: u.id, text: u.label }));
    select.value = selectedId || (preferSmall ? list[list.length - 1].id : list[0].id);
    select.disabled = list.length === 1;
  }
  fillUnits(baseUnit);
  if (baseQty != null) {
    const sp = splitForInput(baseQty, baseUnit);
    fillUnits(baseUnit, sp.unitId);
    input.value = String(Math.round(sp.value * 1000) / 1000).replace('.', ',');
  }
  return {
    el: wrap, input, select,
    setBaseUnit(u) { if (u !== curBase) { curBase = u; fillUnits(u); } },
    get() {
      const v = parseNumber(input.value);
      if (!Number.isFinite(v)) return NaN;
      const f = unitsFor(curBase).find((x) => x.id === select.value);
      return Math.round(v * (f ? f.factor : 1) * 1e6) / 1e6;
    },
    isEmpty() { return input.value.trim() === ''; },
  };
}

/** Выбор из списка с поиском (если пунктов много). items: [{id, name}] */
export function pickSelect(initialItems, { value = '', placeholder = 'Выберите…', onChange } = {}) {
  let items = initialItems;
  const select = h('select', { 'aria-label': placeholder, onchange: () => onChange && onChange(select.value) });
  const search = h('input', { type: 'search', placeholder: 'Поиск…', autocomplete: 'off', 'aria-label': 'Поиск' });
  function fill() {
    const q = search.value.trim().toLocaleLowerCase('ru');
    const cur = select.value || value;
    clear(select);
    select.appendChild(h('option', { value: '', text: placeholder }));
    for (const it of items) {
      if (q && !it.name.toLocaleLowerCase('ru').includes(q) && it.id !== cur) continue;
      select.appendChild(h('option', { value: it.id, text: it.name }));
    }
    select.value = cur && [...select.options].some((o) => o.value === cur) ? cur : '';
  }
  search.addEventListener('input', fill);
  fill();
  const el = h('div', { class: 'pick' }, search, select);
  const upd = () => { search.hidden = items.length <= 7; };
  upd();
  return { el, select, get: () => select.value, set(v) { select.value = v; }, setItems(list) { items = list; upd(); fill(); } };
}

export function emptyState(title, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-title', text: title }), text ? h('div', { class: 'empty-text', text }) : null, action || null);
}
export function section(title, ...kids) {
  return h('section', { class: 'block' }, title ? h('h2', { class: 'block-title', text: title }) : null, ...kids);
}
export function badge(text, kind = '') {
  return h('span', { class: 'badge ' + kind, text });
}

/** Плавающие кнопки внизу справа (над панелью вкладок). items: [{text, primary, onclick, disabled}] */
export function fab(root, items) {
  root.appendChild(h('div', { class: 'fab' }, items.map((it) => h('button', { type: 'button', class: 'btn fab-btn' + (it.primary ? ' btn-primary' : ''), text: it.text, disabled: it.disabled, onclick: it.onclick }))));
}
