// Keeps the open files and the plan in this browser (IndexedDB), because saving the assistant's
// key reloads the page. Nothing is sent anywhere. "Close all designs" erases it.
const DB = "hoopside";
const STORE = "bench";

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, work) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const load = (key) => run("readonly", (store) => store.get(key));
export const save = (key, value) => run("readwrite", (store) => store.put(value, key));
export const erase = () => run("readwrite", (store) => store.clear());
