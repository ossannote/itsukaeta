import { isDay, today, type Day } from './date';
import type { DB } from './db';
import { UserError } from './errors';
import { LIMITS, normalizeUrl, type Cycle, type Data, type Log, type Purchase, type Task, type Warranty } from './model';

/** 書き出しファイルの版。形を変えたら上げて、migrations に変換を足す */
export const FORMAT = 1;

export interface Backup {
  exportedAt: string;
  data: Data;
}

type Raw = Record<string, unknown>;

/** 古い版 → 次の版への変換。キー n は「n 版を n+1 版にする」 */
const migrations: Record<number, (raw: Raw) => Raw> = {};

export function serialize(data: Data, now: Date = new Date()): string {
  const { purchases, tasks, logs } = data;
  return JSON.stringify(
    { app: 'itsukaeta', format: FORMAT, exportedAt: now.toISOString(), data: { purchases, tasks, logs } },
    null,
    1,
  );
}

export const backupFileName = (day: Day) => `itsukaeta-${day}.json`;

const broken = (what: string) => new UserError(`ファイルの内容が正しくありません（${what}）。`);

function record(v: unknown, what: string): Raw {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw broken(what);
  return v as Raw;
}
function str(v: unknown, max: number, what: string): string {
  if (typeof v !== 'string' || v.length > max) throw broken(what);
  return v;
}
function id(v: unknown, what: string): string {
  if (typeof v !== 'string' || !/^[\w-]{1,64}$/.test(v)) throw broken(what);
  return v;
}
function name(v: unknown, what: string): string {
  if (!str(v, LIMITS.name, what).trim()) throw broken(what);
  return v as string;
}
function day(v: unknown, what: string): Day {
  if (!isDay(v)) throw broken(what);
  return v;
}
function int(v: unknown, min: number, max: number, what: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw broken(what);
  return v;
}
const time = (v: unknown, what: string) => int(v, 0, 8.64e15, what);

function warranty(v: unknown, what: string): Warranty {
  const w = record(v, what);
  if (w.kind === 'none') return { kind: 'none' };
  if (w.kind === 'until') return { kind: 'until', until: day(w.until, what) };
  if (w.kind === 'period') {
    const years = int(w.years, 0, LIMITS.years, what);
    const months = int(w.months, 0, LIMITS.months, what);
    if (years + months === 0) throw broken(what);
    return { kind: 'period', years, months };
  }
  throw broken(what);
}
function purchase(v: unknown, i: number): Purchase {
  const at = `買ったもの ${i + 1}件目`;
  const r = record(v, at);
  const url = normalizeUrl(str(r.manualUrl, LIMITS.url, at));
  if (url === null) throw broken(`${at}のURL`);
  return {
    id: id(r.id, at),
    name: name(r.name, `${at}の名前`),
    purchasedOn: day(r.purchasedOn, `${at}の購入日`),
    warranty: warranty(r.warranty, `${at}の保証`),
    maker: str(r.maker, LIMITS.text, at),
    model: str(r.model, LIMITS.text, at),
    shop: str(r.shop, LIMITS.text, at),
    manualUrl: url,
    memo: str(r.memo, LIMITS.memo, at),
    createdAt: time(r.createdAt, at),
    updatedAt: time(r.updatedAt, at),
  };
}
function cycle(v: unknown, what: string): Cycle {
  if (v === null) return null;
  const c = record(v, what);
  if (c.unit !== 'day' && c.unit !== 'week' && c.unit !== 'month') throw broken(what);
  return { n: int(c.n, 1, LIMITS.cycle, what), unit: c.unit };
}
function task(v: unknown, i: number): Task {
  const at = `くり返すこと ${i + 1}件目`;
  const r = record(v, at);
  return {
    id: id(r.id, at),
    name: name(r.name, `${at}の名前`),
    cycle: cycle(r.cycle, `${at}の周期`),
    memo: str(r.memo, LIMITS.memo, at),
    purchaseId: r.purchaseId === null ? null : id(r.purchaseId, at),
    createdAt: time(r.createdAt, at),
    updatedAt: time(r.updatedAt, at),
  };
}
function log(v: unknown, i: number): Log {
  const at = `記録 ${i + 1}件目`;
  const r = record(v, at);
  return {
    id: id(r.id, at),
    taskId: id(r.taskId, at),
    doneOn: day(r.doneOn, `${at}の日付`),
    createdAt: time(r.createdAt, at),
  };
}
function list<T>(v: unknown, f: (v: unknown, i: number) => T, what: string): T[] {
  if (!Array.isArray(v)) throw broken(what);
  return v.map(f);
}
function unique(keys: string[], what: string): Set<string> {
  const set = new Set(keys);
  if (set.size !== keys.length) throw broken(`${what}の重複`);
  return set;
}

/** 全件を検査して読み取る。おかしな点が1つでもあれば UserError を投げ、何も返さない */
export function parse(text: string): Backup {
  let raw: Raw;
  try {
    raw = record(JSON.parse(text), '形式');
  } catch {
    throw new UserError('「いつかえた」の書き出しファイルではないか、ファイルが壊れています。');
  }
  if (raw.app !== 'itsukaeta') throw new UserError('「いつかえた」の書き出しファイルではありません。');
  let format = int(raw.format, 1, 1e6, '版番号');
  if (format > FORMAT) {
    throw new UserError('新しい版のアプリで書き出されたファイルです。アプリを更新してから読み込んでください。');
  }
  for (; format < FORMAT; format++) raw = migrations[format]!(raw);

  const exportedAt = str(raw.exportedAt, 40, '書き出し日時');
  if (Number.isNaN(Date.parse(exportedAt)) || !isDay(today(new Date(exportedAt)))) throw broken('書き出し日時');
  const d = record(raw.data, 'データ');
  const data: Data = {
    purchases: list(d.purchases, purchase, '買ったもの'),
    tasks: list(d.tasks, task, 'くり返すこと'),
    logs: list(d.logs, log, '記録'),
  };

  const purchaseIds = unique(data.purchases.map((p) => p.id), '買ったもの');
  const taskIds = unique(data.tasks.map((t) => t.id), 'くり返すこと');
  unique(data.logs.map((l) => l.id), '記録');
  unique(data.logs.map((l) => `${l.taskId} ${l.doneOn}`), '同じ日の記録');
  const logged = new Set(data.logs.map((l) => l.taskId));
  if (data.logs.some((l) => !taskIds.has(l.taskId))) throw broken('対象のない記録');
  if (data.tasks.some((t) => !logged.has(t.id))) throw broken('前回の日付がない作業');
  if (data.tasks.some((t) => t.purchaseId !== null && !purchaseIds.has(t.purchaseId))) throw broken('ひも付け先');
  return { exportedAt, data };
}

/** 「追加」で実際に足すもの。すでに端末にあるものは端末側を残して飛ばす */
export function additions(current: Data, incoming: Data): Data {
  const pick = <T extends { id: string }>(cur: T[], inc: T[]) => {
    const ids = new Set(cur.map((x) => x.id));
    return inc.filter((x) => !ids.has(x.id));
  };
  const days = new Set(current.logs.map((l) => `${l.taskId} ${l.doneOn}`));
  return {
    purchases: pick(current.purchases, incoming.purchases),
    tasks: pick(current.tasks, incoming.tasks),
    logs: pick(current.logs, incoming.logs).filter((l) => !days.has(`${l.taskId} ${l.doneOn}`)),
  };
}

/**
 * 読み込む。ひとつの処理（トランザクション）にまとめるので、
 * 途中で失敗したときは全部が元に戻る。
 */
export async function restore(db: DB, backup: Backup, mode: 'add' | 'replace'): Promise<Data> {
  const tx = db.transaction(['purchases', 'tasks', 'logs', 'meta'], 'readwrite');
  const stores = { purchases: tx.objectStore('purchases'), tasks: tx.objectStore('tasks'), logs: tx.objectStore('logs') };
  try {
    let data = backup.data;
    if (mode === 'replace') {
      await Promise.all([stores.purchases.clear(), stores.tasks.clear(), stores.logs.clear()]);
      // 端末の内容がこのファイルと同じになるので、最終バックアップ日もそろえる
      await tx.objectStore('meta').put(today(new Date(backup.exportedAt)), 'lastBackupOn');
    } else {
      const [purchases, tasks, logs] = await Promise.all([
        stores.purchases.getAll(),
        stores.tasks.getAll(),
        stores.logs.getAll(),
      ]);
      data = additions({ purchases, tasks, logs }, data);
    }
    await Promise.all([
      ...data.purchases.map((x) => stores.purchases.add(x)),
      ...data.tasks.map((x) => stores.tasks.add(x)),
      ...data.logs.map((x) => stores.logs.add(x)),
    ]);
    await tx.done;
    return data;
  } catch (e) {
    try {
      tx.abort();
    } catch {
      /* すでに取り消されている */
    }
    await tx.done.catch(() => {});
    throw e;
  }
}
