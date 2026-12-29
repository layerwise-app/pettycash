/** 2 small boxes on this device: lines that wait, and the sample's photos. */
type Box = 'waiting' | 'photos' | 'kept';

let opened: Promise<IDBDatabase> | undefined;
function database() {
  opened ??= new Promise((done, fail) => {
    const request = indexedDB.open('petty-cash', 1);
    request.onupgradeneeded = () => {
      for (const box of ['waiting', 'photos', 'kept']) request.result.createObjectStore(box);
    };
    request.onsuccess = () => done(request.result);
    request.onerror = () => {
      opened = undefined;
      fail(request.error);
    };
  });
  return opened;
}

async function use<T>(box: Box, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((done, fail) => {
    const change = db.transaction(box, mode);
    const request = work(change.objectStore(box));
    change.oncomplete = () => done(request.result);
    change.onerror = change.onabort = () => fail(change.error);
  });
}

export const keep = (box: Box, key: string, value: unknown) =>
  use(box, 'readwrite', (s) => s.put(value, key));
export const find = <T>(box: Box, key: string) =>
  use(box, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
export const findAll = <T>(box: Box) => use(box, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
export const drop = (box: Box, key: string) => use(box, 'readwrite', (s) => s.delete(key));
export const empty = (box: Box) => use(box, 'readwrite', (s) => s.clear());
