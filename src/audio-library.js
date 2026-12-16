(() => {
  'use strict';

  const DB_NAME = 'music-audio-analyzer-library';
  const DB_VERSION = 1;
  const STORE = 'audio-files';
  let databasePromise;

  function openDatabase() {
    if (databasePromise) return databasePromise;
    databasePromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('This browser does not support local IndexedDB storage.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('addedAt', 'addedAt', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open the local audio library.'));
      request.onblocked = () => reject(new Error('The audio library is busy in another tab. Close the other tab and retry.'));
    }).catch(error => {
      databasePromise = null;
      throw error;
    });
    return databasePromise;
  }

  function transact(mode, operation) {
    return openDatabase().then(db => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      let result;
      try {
        result = operation(store);
      } catch (error) {
        reject(error);
        return;
      }
      tx.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
      tx.onerror = () => reject(tx.error || new Error('Local library transaction failed.'));
      tx.onabort = () => reject(tx.error || new Error('Local library transaction was aborted.'));
    }));
  }

  function makeId() {
    return window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : 'audio-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  async function add(file) {
    if (!file || typeof file.arrayBuffer !== 'function') throw new Error('Invalid audio file.');
    const record = {
      id: makeId(),
      name: file.name || 'Untitled audio',
      type: file.type || 'application/octet-stream',
      size: Number(file.size) || 0,
      lastModified: Number(file.lastModified) || Date.now(),
      addedAt: Date.now(),
      duration: null,
      bpm: null,
      segmentCount: null,
      analyzedAt: null,
      blob: file.slice(0, file.size, file.type || 'application/octet-stream')
    };
    await transact('readwrite', store => store.put(record));
    return { ...record, blob: undefined };
  }

  async function list() {
    const records = await transact('readonly', store => store.getAll());
    return (records || []).sort((a, b) => b.addedAt - a.addedAt);
  }

  async function get(id) {
    return transact('readonly', store => store.get(id));
  }

  async function update(id, patch) {
    const record = await get(id);
    if (!record) return false;
    const safePatch = {};
    for (const key of ['duration', 'bpm', 'segmentCount', 'analyzedAt']) {
      if (Object.prototype.hasOwnProperty.call(patch || {}, key)) safePatch[key] = patch[key];
    }
    await transact('readwrite', store => store.put({ ...record, ...safePatch }));
    return true;
  }

  async function remove(id) {
    await transact('readwrite', store => store.delete(id));
    return true;
  }

  async function clear() {
    await transact('readwrite', store => store.clear());
    return true;
  }

  window.AudioLibrary = { add, list, get, update, remove, clear };
})();
