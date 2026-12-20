import { h, openSheet, confirmDialog, toast, field, numInput, errorBox, showError, section } from './dom.js';
import { state, setSetting, replaceAll, clearAll } from '../store.js';
import * as C from '../calc.js';
import { APP_VERSION } from '../version.js';
import { loadDemo, removeDemo, hasDemo } from './demo.js';

/** Сохранить резервную копию: Поделиться (iOS), иначе обычное скачивание. */
export function exportBackup() {
  const backup = C.buildBackup(state);
  const json = JSON.stringify(backup, null, 1);
  const name = `uchet-syrya-${C.todayISO()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  const markDone = () => setSetting('lastBackupAt', new Date().toISOString()).then(() => toast('Резервная копия сохранена'));
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    // Вызов share должен быть сразу в обработчике нажатия — без await до него.
    navigator.share({ files: [file], title: 'Резервная копия' }).then(markDone).catch((e) => {
      if (e && e.name === 'AbortError') { toast('Отменено — копия не сохранена'); return; }
      download(json, name).then(markDone);
    });
    return;
  }
  download(json, name).then(markDone);
}
function download(json, name) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return Promise.resolve();
}

async function importFile(file) {
  let obj;
  try { obj = JSON.parse(await file.text()); } catch { return confirmDialog({ title: 'Не удалось прочитать файл', text: 'Это не файл резервной копии (JSON).', okText: 'Понятно', single: true }); }
  const bad = C.validateBackup(obj);
  if (bad) return confirmDialog({ title: 'Файл не подходит', text: bad, okText: 'Понятно', single: true });
  const d = obj.data;
  const when = obj.exportedAt ? C.fmtDate(C.toISODate(new Date(obj.exportedAt)), true) : 'неизвестно';
  const ok = await confirmDialog({
    title: 'Восстановить из копии?',
    text: `Копия от ${when}: сырья ${d.ingredients.length}, изделий ${d.products.length}, записей замесов ${d.batches.length}, закупок ${d.purchases.length}.\n\nТекущие данные будут заменены.`,
    okText: 'Заменить данные', danger: true });
  if (!ok) return;
  await replaceAll(d, obj.settings || {});
  toast('Данные восстановлены');
}

export function renderMore(root, go) {
  const s = state.settings;
  const age = C.backupAgeDays(s.lastBackupAt);

  const bk = section('Резервная копия');
  bk.appendChild(h('div', { class: 'card' }, h('div', { class: 'row-sub', text: s.lastBackupAt ? `Последняя копия: ${C.fmtDate(C.toISODate(new Date(s.lastBackupAt)), true)} (${age} ${C.pluralDays(age)} назад)` : 'Копий ещё не было' }),
    h('div', { class: 'row-sub', text: 'Данные хранятся только на этом телефоне. Делайте копию раз в неделю и отправляйте в «Файлы» / iCloud Drive или в Telegram.' })));
  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', class: 'file-in', onchange: async () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) await importFile(f); } });
  bk.appendChild(h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Сохранить резервную копию', onclick: exportBackup }));
  bk.appendChild(h('button', { class: 'btn btn-wide', type: 'button', text: 'Восстановить из копии', onclick: () => fileIn.click() }));
  bk.appendChild(fileIn);
  root.appendChild(bk);

  const st = section('Настройки');
  const horizon = numInput({ value: s.horizonDays, label: 'Горизонт расчёта расхода' });
  const shop = numInput({ value: s.shopDays, label: 'Дней в списке покупок' });
  const cur = h('input', { type: 'text', value: s.currency, maxlength: '4', autocomplete: 'off', 'aria-label': 'Валюта' });
  const err = errorBox();
  st.append(
    field('Средний расход считать за … дней', horizon, 'От 3 до 90. По умолчанию 14'),
    field('Список покупок — на … дней вперёд', shop, 'От 1 до 60. По умолчанию 7'),
    field('Валюта', cur), err,
    h('button', { class: 'btn btn-wide', type: 'button', text: 'Сохранить настройки', onclick: async () => {
      const hz = C.parseNumber(horizon.value), sd = C.parseNumber(shop.value);
      let e = null;
      if (!(hz >= 3 && hz <= 90)) e = 'Горизонт расчёта: число от 3 до 90';
      else if (!(sd >= 1 && sd <= 60)) e = 'Дней в списке покупок: число от 1 до 60';
      else if (!cur.value.trim()) e = 'Укажите валюту';
      if (e) return showError(err, e);
      showError(err, '');
      await setSetting('horizonDays', Math.round(hz));
      await setSetting('shopDays', Math.round(sd));
      await setSetting('currency', cur.value.trim());
      toast('Настройки сохранены');
    } }));
  root.appendChild(st);

  const demo = section('Демо-данные');
  if (hasDemo()) {
    demo.appendChild(h('button', { class: 'btn btn-wide', type: 'button', text: 'Удалить демо-данные', onclick: async () => {
      if (await confirmDialog({ title: 'Удалить демо-данные?', text: 'Будут удалены демо-сырьё, изделия, закупки и замесы. Ваши собственные записи останутся.', okText: 'Удалить', danger: true })) { await removeDemo(); toast('Демо-данные удалены'); }
    } }));
  } else {
    demo.appendChild(h('button', { class: 'btn btn-wide', type: 'button', text: 'Загрузить демо-данные', onclick: async () => {
      try { await loadDemo(); toast('Демо-данные загружены'); } catch (e) { await confirmDialog({ title: 'Не получилось', text: e.message, okText: 'Понятно', single: true }); }
    } }));
  }
  root.appendChild(demo);

  const ab = section('О приложении');
  ab.appendChild(h('button', { class: 'btn btn-wide', type: 'button', text: 'О приложении и инструкция', onclick: openAbout }));
  root.appendChild(ab);

  const danger = section('Опасная зона');
  danger.appendChild(h('button', { class: 'btn btn-danger btn-wide', type: 'button', text: 'Очистить все данные', onclick: async () => {
    if (!await confirmDialog({ title: 'Очистить все данные?', text: 'Будут удалены ВСЕ сырьё, изделия, замесы и закупки. Сначала сделайте резервную копию.', okText: 'Продолжить', danger: true })) return;
    if (!await confirmDialog({ title: 'Точно удалить всё?', text: 'Это нельзя отменить.', okText: 'Да, удалить всё', danger: true })) return;
    await clearAll(); toast('Все данные удалены');
  } }));
  root.appendChild(danger);
}

function openAbout() {
  openSheet('О приложении', (body) => {
    const p = (t) => h('p', { class: 'para', text: t });
    body.append(
      h('div', { class: 'card' }, h('div', { class: 'row-title', text: 'Учёт сырья' }), h('div', { class: 'row-sub', text: `Версия ${APP_VERSION}` }), h('div', { class: 'row-sub', text: 'Данные хранятся только на вашем телефоне. Интернет не нужен.' })),
      h('h3', { class: 'sub-title', text: 'Как установить на iPhone' }),
      p('1. Откройте ссылку на приложение именно в Safari.'),
      p('2. Нажмите «Поделиться» (квадрат со стрелкой) → «На экран “Домой”».'),
      p('3. Запускайте с иконки на главном экране. Устанавливать нужно ДО ввода данных.'),
      h('h3', { class: 'sub-title', text: 'Резервная копия' }),
      p('«Ещё» → «Сохранить резервную копию» → выберите «Сохранить в Файлы» или отправьте себе в Telegram. Раз в неделю.'),
      p('Новый телефон: установите приложение, «Ещё» → «Восстановить из копии» → выберите файл.'),
      h('h3', { class: 'sub-title', text: 'Важно' }),
      p('Не меняйте адрес сайта и не удаляйте иконку с телефона без свежей резервной копии — данные привязаны к адресу и иконке.'));
  });
}
