import type { Song } from "../types/music";

const DB_NAME = "minitune-library";
const STORE_NAME = "songs";
const DB_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open music library."));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Music library operation failed."));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => reject(transaction.error ?? new Error("Database transaction failed."));
  });
}

export const musicDb = {
  getAll: () => withStore<Song[]>("readonly", (store) => store.getAll()),
  get: (id: string) => withStore<Song | undefined>("readonly", (store) => store.get(id)),
  put: (song: Song) => withStore<IDBValidKey>("readwrite", (store) => store.put(song)),
  delete: (id: string) => withStore<undefined>("readwrite", (store) => store.delete(id))
};