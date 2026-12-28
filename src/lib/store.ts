import { today, type Day } from './date';
import { loadAll, openStore, type DB } from './db';
import { UserError } from './errors';
import type { Data } from './model';

/** 同じドメインの他アプリと混ざらないよう、名前は必ず itsukaeta で始める */
const DB_NAME = __PREVIEW__ ? 'itsukaeta-preview' : 'itsukaeta';

export interface Snapshot extends Data {
  lastBackupOn: Day | null;
  now: Day;
}

/** 画面が読むデータの置き場。変更はすべて IndexedDB に書いてから読み直す */
export class Store {
  snapshot: Snapshot;
  private listeners = new Set<() => void>();
  private constructor(readonly db: DB, initial: Snapshot) {
    this.snapshot = initial;
  }

  static async open(onStale: () => void): Promise<Store> {
    const db = await openStore(DB_NAME, onStale);
    return new Store(db, { ...(await loadAll(db)), now: today() });
  }

  subscribe(f: () => void): () => void {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }

  async refresh(): Promise<void> {
    this.snapshot = { ...(await loadAll(this.db)), now: today() };
    this.listeners.forEach((f) => f());
  }

  /** 日付が変わっていたら表示を直す */
  tick(): void {
    if (this.snapshot.now !== today()) void this.refresh();
  }

  async run<T>(f: (db: DB) => Promise<T>): Promise<T> {
    try {
      return await f(this.db);
    } finally {
      await this.refresh();
    }
  }
}

export function messageOf(e: unknown): string {
  if (e instanceof UserError) return e.message;
  if (e instanceof DOMException && e.name === 'QuotaExceededError') {
    return '端末の空き容量が足りないため、保存できませんでした。';
  }
  console.error(e);
  return '保存できませんでした。アプリを開き直して、もう一度お試しください。';
}

/** 消されにくい保存を端末に頼む。対応していない環境では何もしない */
export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* 断られても通常の保存は続けられる */
  }
}
