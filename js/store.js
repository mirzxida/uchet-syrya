// Хранилище в памяти + запись в IndexedDB. После любого изменения данные перечитываются.
import * as db from './db.js';

export const DEFAULTS = { lastBackupAt: null, currency: '₸', horizonDays: 14, shopDays: 7, onboarded: false };

export const state = {
  ingredients: [], products: [], batches: [], purchases: [], adjustments: [],
  settings: { ...DEFAULTS },
};

let listener = () => {};
export function onChange(fn) { listener = fn; }

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export async function load() {
  for (const s of db.DATA_STORES) state[s] = await db.getAll(s);
  state.settings = { ...DEFAULTS, ...(await db.getSettings()) };
}
async function changed() { await load(); listener(); }

export async function save(store, obj) {
  if (!obj.id) obj.id = uid();
  await db.put(store, obj);
  await changed();
  return obj;
}
export async function remove(store, id) {
  await db.del(store, id);
  await changed();
}
/** Несколько изменений сразу (атомарно). */
export async function write(op) {
  await db.batchWrite(op);
  await changed();
}
export async function setSetting(key, value) {
  await db.setSetting(key, value);
  await changed();
}
export async function replaceAll(data, settings) {
  await db.replaceAll(data, { ...DEFAULTS, ...settings });
  await changed();
}
export async function clearAll() {
  await db.clearAll();
  await changed();
}
