// Небольшая обёртка над IndexedDB. Без библиотек.
const DB_NAME = 'uchet-syrya';
const DB_VERSION = 1;
export const DATA_STORES = ['ingredients', 'products', 'batches', 'purchases', 'adjustments'];

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of DATA_STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('База данных заблокирована другой вкладкой'));
  });
  return dbPromise;
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Операция отменена'));
  });
}
function result(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(store) {
  const db = await open();
  return result(db.transaction(store, 'readonly').objectStore(store).getAll());
}
export async function put(store, obj) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(obj);
  await done(tx);
}
export async function putMany(store, list) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  for (const o of list) tx.objectStore(store).put(o);
  await done(tx);
}
export async function del(store, id) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  await done(tx);
}
/** Атомарно: удалить/записать несколько записей в разных хранилищах. */
export async function batchWrite({ puts = {}, deletes = {} }) {
  const db = await open();
  const names = [...new Set([...Object.keys(puts), ...Object.keys(deletes)])];
  const tx = db.transaction(names, 'readwrite');
  for (const [s, list] of Object.entries(puts)) for (const o of list) tx.objectStore(s).put(o);
  for (const [s, ids] of Object.entries(deletes)) for (const id of ids) tx.objectStore(s).delete(id);
  await done(tx);
}

export async function getSettings() {
  const db = await open();
  const rows = await result(db.transaction('settings', 'readonly').objectStore('settings').getAll());
  const out = {};
  for (const r of rows) out[r.key] = r.value;
  return out;
}
export async function setSetting(key, value) {
  await put('settings', { key, value });
}

/** Полная замена данных одной транзакцией (импорт). */
export async function replaceAll(data, settings) {
  const db = await open();
  const tx = db.transaction([...DATA_STORES, 'settings'], 'readwrite');
  for (const s of DATA_STORES) {
    const os = tx.objectStore(s);
    os.clear();
    for (const o of data[s] || []) os.put(o);
  }
  const ss = tx.objectStore('settings');
  ss.clear();
  for (const [k, v] of Object.entries(settings || {})) ss.put({ key: k, value: v });
  await done(tx);
}
export async function clearAll() {
  await replaceAll({}, {});
}
