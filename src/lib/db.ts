import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Day } from './date';
import { UserError } from './errors';
import { LIMITS, type Data, type Log, type Photo, type PhotoKind, type Postponed, type Purchase, type Task } from './model';

export const DB_VERSION = 3;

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
    async upgrade(db, from, _to, tx) {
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
      if (from < 3) {
        // 交換品の情報と延期を足した
        const tasks = tx.objectStore('tasks');
        for (const task of await tasks.getAll()) void tasks.put({ ...task, part: '', partUrl: '', stock: null, postponed: null });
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

/** 家電を保存する。登録と同時に選んだ写真も、まとめて保存する（片方だけ残ることはない） */
export async function savePurchase(db: DB, purchase: Purchase, photos: { photo: Photo; image: ArrayBuffer }[] = []): Promise<void> {
  const tx = db.transaction(['purchases', 'photos', 'images'], 'readwrite');
  await Promise.all([
    tx.objectStore('purchases').put(purchase),
    ...photos.flatMap(({ photo, image }) => [tx.objectStore('photos').add(photo), tx.objectStore('images').add(image, photo.id)]),
    tx.done,
  ]);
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

/** 作業の内容を直す。記録の日付は putLog で直す */
export async function updateTask(db: DB, task: Task): Promise<void> {
  await db.put('tasks', task);
}

export async function deleteTask(db: DB, id: string): Promise<void> {
  const tx = db.transaction(['tasks', 'logs'], 'readwrite');
  const logs = tx.objectStore('logs');
  for (const log of await logs.getAll()) if (log.taskId === id) void logs.delete(log.id);
  void tx.objectStore('tasks').delete(id);
  await tx.done;
}

/**
 * 記録を足す、または記録の日付を直す。同じ日の記録が別にあれば UserError。
 * 最新の記録を足したときは、交換品の在庫を1つ減らす。減らしたら true を返す。
 */
export async function putLog(db: DB, log: Log): Promise<boolean> {
  const tx = db.transaction(['logs', 'tasks'], 'readwrite');
  const logs = tx.objectStore('logs');
  const tasks = tx.objectStore('tasks');
  const same = await logs.index('taskDay').get([log.taskId, log.doneOn]);
  if (same && same.id !== log.id) {
    await tx.done;
    throw sameDay(log.doneOn);
  }
  const others = (await logs.getAll()).filter((l) => l.taskId === log.taskId);
  const latest = others.every((l) => l.id !== log.id && l.doneOn < log.doneOn);
  const task = await tasks.get(log.taskId);
  const used = latest && !!task?.stock;
  if (used) void tasks.put({ ...task, stock: task.stock! - 1 });
  void logs.put(log);
  await tx.done;
  return used;
}

/** 交換品の在庫を増減する。数えていない作業は変えない */
export async function changeStock(db: DB, taskId: string, by: number): Promise<void> {
  const tx = db.transaction('tasks', 'readwrite');
  const task = await tx.store.get(taskId);
  if (task && task.stock !== null) void tx.store.put({ ...task, stock: Math.min(LIMITS.stock, Math.max(0, task.stock + by)) });
  await tx.done;
}

/** 次の予定を延期する。null なら延期をやめる */
export async function postpone(db: DB, taskId: string, postponed: Postponed | null): Promise<void> {
  const tx = db.transaction('tasks', 'readwrite');
  const task = await tx.store.get(taskId);
  if (task) void tx.store.put({ ...task, postponed });
  await tx.done;
}

/** 記録を消す。作業には「前回の日付」が必ず要るので、最後の1件は消せない。restock なら、記録で減らした在庫も戻す */
export async function deleteLog(db: DB, id: string, restock = false): Promise<void> {
  const tx = db.transaction(['logs', 'tasks'], 'readwrite');
  const logs = tx.objectStore('logs');
  const tasks = tx.objectStore('tasks');
  const log = await logs.get(id);
  if (log) {
    const rest = (await logs.getAll()).filter((l) => l.taskId === log.taskId);
    if (rest.length < 2) {
      await tx.done;
      throw new UserError('記録が1件だけのときは消せません。日付を直すか、作業ごと削除してください。');
    }
    void logs.delete(id);
    const task = restock ? await tasks.get(log.taskId) : undefined;
    if (task && task.stock !== null) void tasks.put({ ...task, stock: task.stock + 1 });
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
