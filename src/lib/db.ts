import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Day } from './date';
import { UserError } from './errors';
import type { Data, Log, Photo, PhotoKind, Purchase, Task } from './model';

export const DB_VERSION = 2;

interface Schema extends DBSchema {
  purchases: { key: string; value: Purchase };
  tasks: { key: string; value: Task };
  logs: { key: string; value: Log; indexes: { taskDay: [string, string] } };
  photos: { key: string; value: Photo; indexes: { purchaseId: string } };
  /** 写真の本体。キーは photos と同じ */
  images: { key: string; value: ArrayBuffer };
  meta: { key: string; value: string };
}
export type DB = IDBPDatabase<Schema>;

export function openStore(name: string, onStale?: () => void): Promise<DB> {
  return openDB<Schema>(name, DB_VERSION, {
    // 版を上げるときは「if (from < 2) …」を下に足していく。既存の段は書き換えない
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore('purchases', { keyPath: 'id' });
        db.createObjectStore('tasks', { keyPath: 'id' });
        db.createObjectStore('logs', { keyPath: 'id' }).createIndex('taskDay', ['taskId', 'doneOn'], { unique: true });
        db.createObjectStore('meta');
      }
      if (from < 2) {
        db.createObjectStore('photos', { keyPath: 'id' }).createIndex('purchaseId', 'purchaseId');
        db.createObjectStore('images');
      }
    },
    // 別の画面で新しい版が開かれたら、場所を譲って読み直しを促す
    blocking(_cur, _next, event) {
      (event.target as IDBDatabase).close();
      onStale?.();
    },
  });
}

export async function loadAll(db: DB): Promise<Data & { lastBackupOn: Day | null }> {
  const tx = db.transaction(['purchases', 'tasks', 'logs', 'photos', 'meta']);
  const [purchases, tasks, logs, photos, last] = await Promise.all([
    tx.objectStore('purchases').getAll(),
    tx.objectStore('tasks').getAll(),
    tx.objectStore('logs').getAll(),
    tx.objectStore('photos').getAll(),
    tx.objectStore('meta').get('lastBackupOn'),
    tx.done,
  ]);
  photos.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  return { purchases, tasks, logs, photos, lastBackupOn: last ?? null };
}

export const setLastBackup = (db: DB, day: Day) => db.put('meta', day, 'lastBackupOn');

export async function savePurchase(db: DB, purchase: Purchase): Promise<void> {
  await db.put('purchases', purchase);
}

/** 家電と写真を消す。ひも付いた作業は残し、ひも付けだけを外す */
export async function deletePurchase(db: DB, id: string): Promise<void> {
  const tx = db.transaction(['purchases', 'tasks', 'photos', 'images'], 'readwrite');
  const tasks = tx.objectStore('tasks');
  for (const task of await tasks.getAll()) {
    if (task.purchaseId === id) void tasks.put({ ...task, purchaseId: null });
  }
  for (const key of await tx.objectStore('photos').index('purchaseId').getAllKeys(id)) {
    void tx.objectStore('photos').delete(key);
    void tx.objectStore('images').delete(key);
  }
  void tx.objectStore('purchases').delete(id);
  await tx.done;
}

const sameDay = (day: Day) => new UserError(`${day.replaceAll('-', '/')} はすでに記録があります。`);

export async function createTask(db: DB, task: Task, first: Log): Promise<void> {
  const tx = db.transaction(['tasks', 'logs'], 'readwrite');
  void tx.objectStore('tasks').put(task);
  void tx.objectStore('logs').put(first);
  await tx.done;
}

/** 作業の内容を直す。lastOn が変わっていれば、最新の記録の日付も直す */
export async function updateTask(db: DB, task: Task, lastOn: Day): Promise<void> {
  const tx = db.transaction(['tasks', 'logs'], 'readwrite');
  const logs = tx.objectStore('logs');
  const [latest, previous] = (await logs.getAll())
    .filter((l) => l.taskId === task.id)
    .sort((a, b) => (a.doneOn < b.doneOn ? 1 : -1));
  if (previous && lastOn <= previous.doneOn) {
    tx.abort();
    await tx.done.catch(() => {});
    throw new UserError(`ひとつ前の記録（${previous.doneOn.replaceAll('-', '/')}）より後の日付にしてください。`);
  }
  if (latest && latest.doneOn !== lastOn) void logs.put({ ...latest, doneOn: lastOn });
  void tx.objectStore('tasks').put(task);
  await tx.done;
}

export async function deleteTask(db: DB, id: string): Promise<void> {
  const tx = db.transaction(['tasks', 'logs'], 'readwrite');
  const logs = tx.objectStore('logs');
  for (const log of await logs.getAll()) if (log.taskId === id) void logs.delete(log.id);
  void tx.objectStore('tasks').delete(id);
  await tx.done;
}

/** 記録を足す、または記録の日付を直す。同じ日の記録が別にあれば UserError */
export async function putLog(db: DB, log: Log): Promise<void> {
  const tx = db.transaction('logs', 'readwrite');
  const same = await tx.store.index('taskDay').get([log.taskId, log.doneOn]);
  if (same && same.id !== log.id) {
    await tx.done;
    throw sameDay(log.doneOn);
  }
  void tx.store.put(log);
  await tx.done;
}

/** 記録を消す。作業には「前回の日付」が必ず要るので、最後の1件は消せない */
export async function deleteLog(db: DB, id: string): Promise<void> {
  const tx = db.transaction('logs', 'readwrite');
  const log = await tx.store.get(id);
  if (log) {
    const rest = (await tx.store.getAll()).filter((l) => l.taskId === log.taskId);
    if (rest.length < 2) {
      await tx.done;
      throw new UserError('記録が1件だけのときは消せません。日付を直すか、作業ごと削除してください。');
    }
    void tx.store.delete(id);
  }
  await tx.done;
}

export async function addPhoto(db: DB, photo: Photo, image: ArrayBuffer): Promise<void> {
  const tx = db.transaction(['purchases', 'photos', 'images'], 'readwrite');
  if (!(await tx.objectStore('purchases').getKey(photo.purchaseId))) {
    await tx.done;
    throw new UserError('この家電は削除されています。');
  }
  await Promise.all([tx.objectStore('photos').add(photo), tx.objectStore('images').add(image, photo.id), tx.done]);
}

export const loadImage = (db: DB, id: string) => db.get('images', id);

export async function setPhotoKind(db: DB, id: string, kind: PhotoKind): Promise<void> {
  const tx = db.transaction('photos', 'readwrite');
  const photo = await tx.store.get(id);
  if (photo) void tx.store.put({ ...photo, kind });
  await tx.done;
}

export async function deletePhoto(db: DB, id: string): Promise<void> {
  const tx = db.transaction(['photos', 'images'], 'readwrite');
  void tx.objectStore('photos').delete(id);
  void tx.objectStore('images').delete(id);
  await tx.done;
}
