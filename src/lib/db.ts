import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Day } from './date';
import { UserError } from './errors';
import type { Data, Log, Purchase, Task } from './model';

/** 同じドメインの他アプリと混ざらないよう、名前は必ず itsukaeta で始める */
export const DB_NAME = __PREVIEW__ ? 'itsukaeta-preview' : 'itsukaeta';
export const DB_VERSION = 1;

interface Schema extends DBSchema {
  purchases: { key: string; value: Purchase };
  tasks: { key: string; value: Task };
  logs: { key: string; value: Log; indexes: { taskDay: [string, string] } };
  meta: { key: string; value: string };
}
export type DB = IDBPDatabase<Schema>;

export function openStore(name = DB_NAME, onStale?: () => void): Promise<DB> {
  return openDB<Schema>(name, DB_VERSION, {
    // 版を上げるときは「if (from < 2) …」を下に足していく。既存の段は書き換えない
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore('purchases', { keyPath: 'id' });
        db.createObjectStore('tasks', { keyPath: 'id' });
        db.createObjectStore('logs', { keyPath: 'id' }).createIndex('taskDay', ['taskId', 'doneOn'], { unique: true });
        db.createObjectStore('meta');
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
  const tx = db.transaction(['purchases', 'tasks', 'logs', 'meta']);
  const [purchases, tasks, logs, last] = await Promise.all([
    tx.objectStore('purchases').getAll(),
    tx.objectStore('tasks').getAll(),
    tx.objectStore('logs').getAll(),
    tx.objectStore('meta').get('lastBackupOn'),
    tx.done,
  ]);
  return { purchases, tasks, logs, lastBackupOn: last ?? null };
}

export const setLastBackup = (db: DB, day: Day) => db.put('meta', day, 'lastBackupOn');

export async function savePurchase(db: DB, purchase: Purchase): Promise<void> {
  await db.put('purchases', purchase);
}

/** 家電を消す。ひも付いた作業は残し、ひも付けだけを外す */
export async function deletePurchase(db: DB, id: string): Promise<void> {
  const tx = db.transaction(['purchases', 'tasks'], 'readwrite');
  const tasks = tx.objectStore('tasks');
  for (const task of await tasks.getAll()) {
    if (task.purchaseId === id) void tasks.put({ ...task, purchaseId: null });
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

export const deleteLog = (db: DB, id: string) => db.delete('logs', id);
