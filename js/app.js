import { h, clear, toast, refreshSheets } from './ui/dom.js';
import * as store from './store.js';
import { renderDashboard } from './ui/dashboard.js';
import { renderProducts } from './ui/products.js';
import { renderBatches } from './ui/batches.js';
import { renderPurchases } from './ui/purchases.js';
import { renderMore } from './ui/more.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SUBS = { home: 'Что докупить и на сколько хватит сырья', products: 'Что печёте и сколько сырья идёт на один замес', batches: 'Отмечайте замесы — сырьё спишется само', purchases: 'Записывайте, что купили — так остатки будут верными', more: 'Резервная копия и настройки' };
const TABS = [
  { id: 'home', title: 'Главная', icon: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', render: renderDashboard },
  { id: 'products', title: 'Изделия', icon: 'M4 10a8 6 0 0 1 16 0v1H4zM5 13h14l-1.5 7h-11z', render: renderProducts },
  { id: 'batches', title: 'Замесы', icon: 'M4 12h16M6 12v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6M8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4', render: renderBatches },
  { id: 'purchases', title: 'Закупки', icon: 'M3 4h2l2.5 11h10L20 7H6.5M9 20a1 1 0 1 0 0 .01M17 20a1 1 0 1 0 0 .01', render: renderPurchases },
  { id: 'more', title: 'Ещё', icon: 'M5 12h.01M12 12h.01M19 12h.01', render: renderMore },
];

let current = localStorage.getItem('tab') || 'home';
if (!TABS.some((t) => t.id === current)) current = 'home';
const main = document.getElementById('main');
const tabbar = document.getElementById('tabbar');

function icon(d) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS(SVG_NS, 'path'); p.setAttribute('d', d); svg.appendChild(p);
  return svg;
}

export function go(id) {
  current = id;
  localStorage.setItem('tab', id);
  main.scrollTop = 0;
  render();
}

function render() {
  const keep = main.scrollTop;
  clear(main);
  const tab = TABS.find((t) => t.id === current);
  main.appendChild(h('h1', { class: 'page-title', text: tab.title === 'Главная' ? 'Главная' : tab.title }));
  main.appendChild(h('p', { class: 'page-sub', text: SUBS[tab.id] }));
  try { tab.render(main, go); } catch (e) { console.error(e); main.appendChild(h('div', { class: 'form-error', text: 'Ошибка отображения: ' + e.message })); }
  main.scrollTop = keep;
  for (const b of tabbar.children) {
    const on = b.dataset.tab === current;
    b.classList.toggle('active', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  }
}

function buildTabbar() {
  for (const t of TABS) {
    tabbar.appendChild(h('button', { type: 'button', class: 'tab', 'data-tab': t.id, onclick: () => go(t.id) }, icon(t.icon), h('span', { text: t.title })));
  }
}

// ---------- Обновление приложения ----------
function showUpdateBanner(reg) {
  if (document.getElementById('update-banner')) return;
  const bar = h('div', { id: 'update-banner', class: 'update-banner' },
    h('span', { text: 'Доступна новая версия' }),
    h('button', { class: 'btn btn-small btn-primary', type: 'button', text: 'Обновить', onclick: () => {
      if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' }); else location.reload();
    } }));
  document.body.appendChild(bar);
}
function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller; // при первой установке перезагрузка не нужна
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading || !hadController) return; reloading = true; location.reload(); });
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner(reg);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(reg); });
    });
    // проверять обновления при возврате в приложение
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch((e) => console.warn('SW:', e));
}

async function init() {
  buildTabbar();
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    await store.load();
  } catch (e) {
    console.error(e);
    main.appendChild(h('div', { class: 'form-error', text: 'Не удалось открыть хранилище данных: ' + e.message + '. Проверьте, что страница открыта не в режиме «Частный доступ».' }));
    return;
  }
  store.onChange(() => { render(); refreshSheets(); });
  render();
  setupServiceWorker();
}

window.addEventListener('error', (e) => console.error(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Ошибка: ' + (e.reason && e.reason.message ? e.reason.message : 'что-то пошло не так')); });
init();
