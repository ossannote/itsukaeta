import { strFromU8, strToU8, unzipSync, Zip, ZipPassThrough } from 'fflate';
import { isDay, today, type Day } from './date';
import { loadAll, loadImage, type DB } from './db';
import { UserError } from './errors';
import { LIMITS, normalizeUrl, type Cycle, type Data, type Log, type Photo, type Postponed, type Purchase, type Task, type Warranty } from './model';

/** 書き出しファイルの版。形を変えたら上げて、migrations に変換を足す */
export const FORMAT = 3;

export interface Backup {
  /** ファイルに書かれていた版 */
  format: number;
  exportedAt: string;
  data: Data;
  /** 写真の本体。キーは写真のID */
  images: Map<string, ArrayBuffer>;
}

type Raw = Record<string, unknown>;

/** 古い版 → 次の版への変換。キー n は「n 版を n+1 版にする」 */
const migrations: Record<number, (raw: Raw) => Raw> = {
  // 第2版で写真を足した
  1: (raw) => ({ ...raw, data: { ...record(raw.data, 'データ'), photos: [] } }),
  // 第3版で、作業に交換品の情報と延期を足した
  2: (raw) => {
    const data = record(raw.data, 'データ');
    const tasks = list(data.tasks, (t) => ({ ...record(t, 'くり返すこと'), part: '', partUrl: '', stock: null, postponed: null }), 'くり返すこと');
    return { ...raw, data: { ...data, tasks } };
  },
};

const JSON_NAME = 'itsukaeta.json';
const imagePath = (id: string) => `photos/${id}.jpg`;
const thumbPath = (id: string) => `thumbs/${id}.jpg`;

export function serialize(data: Data, now: Date = new Date()): string {
  const { purchases, tasks, logs } = data;
  const photos = data.photos.map(({ thumb: _thumb, ...rest }) => rest);
  return JSON.stringify(
    { app: 'itsukaeta', format: FORMAT, exportedAt: now.toISOString(), data: { purchases, tasks, logs, photos } },
    null,
    1,
  );
}

/**
 * 書き出すファイルを作る。写真があれば ZIP、なければ JSON。
 * 写真は1枚ずつ読んで Blob に移し、全部を一度にメモリへ載せない。
 */
export async function exportFile(db: DB, now: Date = new Date()): Promise<File> {
  const data = await loadAll(db);
  const json = serialize(data, now);
  const name = `itsukaeta-${today(now)}`;
  if (!data.photos.length) return new File([json], `${name}.json`, { type: 'application/json' });

  const parts: Blob[] = [];
  let failure: Error | null = null;
  const zip = new Zip((error, chunk) => {
    if (error) failure = error;
    else parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]));
  });
  const put = (path: string, bytes: Uint8Array) => {
    const entry = new ZipPassThrough(path); // JPEG はこれ以上縮まないので、圧縮せずに入れる
    entry.mtime = now;
    zip.add(entry);
    entry.push(bytes, true);
  };
  put(JSON_NAME, strToU8(json));
  for (const photo of data.photos) {
    const image = await loadImage(db, photo.id);
    if (!image) throw new Error(`写真の本体がありません: ${photo.id}`);
    put(imagePath(photo.id), new Uint8Array(image));
    put(thumbPath(photo.id), new Uint8Array(photo.thumb));
  }
  zip.end();
  if (failure) throw failure;
  return new File(parts, `${name}.zip`, { type: 'application/zip' });
}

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
function postponed(v: unknown, what: string): Postponed | null {
  if (v === null) return null;
  const p = record(v, what);
  return { logId: id(p.logId, what), until: day(p.until, what) };
}
function task(v: unknown, i: number): Task {
  const at = `くり返すこと ${i + 1}件目`;
  const r = record(v, at);
  const partUrl = normalizeUrl(str(r.partUrl, LIMITS.url, at));
  if (partUrl === null) throw broken(`${at}のURL`);
  return {
    id: id(r.id, at),
    name: name(r.name, `${at}の名前`),
    cycle: cycle(r.cycle, `${at}の周期`),
    memo: str(r.memo, LIMITS.memo, at),
    purchaseId: r.purchaseId === null ? null : id(r.purchaseId, at),
    part: str(r.part, LIMITS.text, at),
    partUrl,
    stock: r.stock === null ? null : int(r.stock, 0, LIMITS.stock, `${at}の在庫`),
    postponed: postponed(r.postponed, `${at}の延期`),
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
const isJpeg = (b: Uint8Array | undefined): b is Uint8Array => !!b && b.length > 3 && b[0] === 0xff && b[1] === 0xd8;
const buffer = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;

function photo(v: unknown, i: number, files: Record<string, Uint8Array>, images: Map<string, ArrayBuffer>): Photo {
  const at = `写真 ${i + 1}枚目`;
  const r = record(v, at);
  if (r.kind !== 'receipt' && r.kind !== 'warranty' && r.kind !== 'other') throw broken(at);
  const key = id(r.id, at);
  const image = files[imagePath(key)];
  const thumb = files[thumbPath(key)];
  if (!isJpeg(image) || !isJpeg(thumb) || image.length !== r.bytes) throw broken(`${at}の画像`);
  images.set(key, buffer(image));
  return {
    id: key,
    purchaseId: id(r.purchaseId, at),
    kind: r.kind,
    width: int(r.width, 1, 20000, at),
    height: int(r.height, 1, 20000, at),
    bytes: image.length,
    thumb: buffer(thumb),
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

const LIMIT_ENTRY = 50_000_000;

/** JSON か ZIP かを中身で見分けて読み取る */
export function parseFile(bytes: Uint8Array): Backup {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return parse(new TextDecoder().decode(bytes));
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) =>
        f.originalSize <= LIMIT_ENTRY && (f.name === JSON_NAME || /^(photos|thumbs)\/[\w-]{1,64}\.jpg$/.test(f.name)),
    });
  } catch {
    throw new UserError('ファイルが壊れています。');
  }
  const json = files[JSON_NAME];
  if (!json) throw new UserError('「いつかえた」の書き出しファイルではありません。');
  return parse(strFromU8(json), files);
}

/** 全件を検査して読み取る。おかしな点が1つでもあれば UserError を投げ、何も返さない */
export function parse(text: string, files: Record<string, Uint8Array> = {}): Backup {
  let raw: Raw;
  try {
    raw = record(JSON.parse(text), '形式');
  } catch {
    throw new UserError('「いつかえた」の書き出しファイルではないか、ファイルが壊れています。');
  }
  if (raw.app !== 'itsukaeta') throw new UserError('「いつかえた」の書き出しファイルではありません。');
  const written = int(raw.format, 1, 1e6, '版番号');
  let format = written;
  if (format > FORMAT) {
    throw new UserError('新しい版のアプリで書き出されたファイルです。アプリを更新してから読み込んでください。');
  }
  for (; format < FORMAT; format++) raw = migrations[format]!(raw);

  const exportedAt = str(raw.exportedAt, 40, '書き出し日時');
  if (Number.isNaN(Date.parse(exportedAt)) || !isDay(today(new Date(exportedAt)))) throw broken('書き出し日時');
  const d = record(raw.data, 'データ');
  const images = new Map<string, ArrayBuffer>();
  const data: Data = {
    purchases: list(d.purchases, purchase, '買ったもの'),
    tasks: list(d.tasks, task, 'くり返すこと'),
    logs: list(d.logs, log, '記録'),
    photos: list(d.photos, (v, i) => photo(v, i, files, images), '写真'),
  };

  const purchaseIds = unique(data.purchases.map((p) => p.id), '買ったもの');
  const taskIds = unique(data.tasks.map((t) => t.id), 'くり返すこと');
  unique(data.logs.map((l) => l.id), '記録');
  unique(data.logs.map((l) => `${l.taskId} ${l.doneOn}`), '同じ日の記録');
  unique(data.photos.map((p) => p.id), '写真');
  if (data.photos.some((p) => !purchaseIds.has(p.purchaseId))) throw broken('対象のない写真');
  const logged = new Set(data.logs.map((l) => l.taskId));
  if (data.logs.some((l) => !taskIds.has(l.taskId))) throw broken('対象のない記録');
  if (data.tasks.some((t) => !logged.has(t.id))) throw broken('前回の日付がない作業');
  if (data.tasks.some((t) => t.purchaseId !== null && !purchaseIds.has(t.purchaseId))) throw broken('ひも付け先');
  return { format: written, exportedAt, data, images };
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
    photos: pick(current.photos, incoming.photos),
  };
}

/**
 * 読み込む。ひとつの処理（トランザクション）にまとめるので、
 * 途中で失敗したときは全部が元に戻る。
 */
export async function restore(db: DB, backup: Backup, mode: 'add' | 'replace'): Promise<Data> {
  const tx = db.transaction(['purchases', 'tasks', 'logs', 'photos', 'images', 'meta'], 'readwrite');
  const stores = {
    purchases: tx.objectStore('purchases'),
    tasks: tx.objectStore('tasks'),
    logs: tx.objectStore('logs'),
    photos: tx.objectStore('photos'),
  };
  const images = tx.objectStore('images');
  try {
    let data = backup.data;
    if (mode === 'replace') {
      await Promise.all([...Object.values(stores).map((s) => s.clear()), images.clear()]);
      // 端末の内容がこのファイルと同じになるので、最終バックアップ日もそろえる
      await tx.objectStore('meta').put(today(new Date(backup.exportedAt)), 'lastBackupOn');
    } else {
      const [purchases, tasks, logs, photos] = await Promise.all([
        stores.purchases.getAll(),
        stores.tasks.getAll(),
        stores.logs.getAll(),
        stores.photos.getAll(),
      ]);
      data = additions({ purchases, tasks, logs, photos }, data);
    }
    await Promise.all([
      ...data.purchases.map((x) => stores.purchases.add(x)),
      ...data.tasks.map((x) => stores.tasks.add(x)),
      ...data.logs.map((x) => stores.logs.add(x)),
      ...data.photos.map((x) => stores.photos.add(x)),
      ...data.photos.map((x) => images.add(backup.images.get(x.id)!, x.id)),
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
