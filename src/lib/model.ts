import { addDays, addMonths, daysBetween, warrantyEnd, wholeMonths, type Day } from './date';

export type Warranty =
  | { kind: 'none' }
  | { kind: 'period'; years: number; months: number }
  | { kind: 'until'; until: Day };

export interface Purchase {
  id: string;
  name: string;
  purchasedOn: Day;
  warranty: Warranty;
  maker: string;
  model: string;
  shop: string;
  manualUrl: string;
  memo: string;
  createdAt: number;
  updatedAt: number;
}

export type Unit = 'day' | 'week' | 'month';
export type Cycle = { n: number; unit: Unit } | null;

export interface Task {
  id: string;
  name: string;
  cycle: Cycle;
  memo: string;
  /** ひも付け先の「買ったもの」。なければ null */
  purchaseId: string | null;
  /** 交換品の品番や商品名 */
  part: string;
  /** 交換品の購入先 */
  partUrl: string;
  /** 交換品の残りの数。数えないなら null */
  stock: number | null;
  postponed: Postponed | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * 次の予定だけの延期。logId の記録が最新の間だけ効く。
 * 新しく記録すれば自然に終わり、その記録を取り消せば延期も元に戻る。
 */
export interface Postponed {
  logId: string;
  until: Day;
}

/** 作業を1回行った記録。同じ作業は1日1件 */
export interface Log {
  id: string;
  taskId: string;
  doneOn: Day;
  createdAt: number;
}

export type PhotoKind = 'receipt' | 'warranty' | 'other';
export const PHOTO_KINDS: [PhotoKind, string][] = [
  ['receipt', 'レシート'],
  ['warranty', '保証書'],
  ['other', 'その他'],
];
export const photoKindText = (kind: PhotoKind) => PHOTO_KINDS.find(([k]) => k === kind)![1];

/** 写真の情報と一覧用の縮小画像。大きい画像の本体は別に保存し、見るときだけ読む */
export interface Photo {
  id: string;
  purchaseId: string;
  kind: PhotoKind;
  width: number;
  height: number;
  /** 本体のバイト数 */
  bytes: number;
  thumb: ArrayBuffer;
  createdAt: number;
}

export interface Data {
  purchases: Purchase[];
  tasks: Task[];
  logs: Log[];
  photos: Photo[];
}

export const LIMITS = { years: 99, months: 1188, cycle: 9999, name: 100, text: 200, url: 2000, memo: 5000, stock: 9999 };

export function warrantyUntil(p: Pick<Purchase, 'purchasedOn' | 'warranty'>): Day | null {
  const w = p.warranty;
  if (w.kind === 'until') return w.until;
  if (w.kind === 'period') return warrantyEnd(p.purchasedOn, w.years * 12 + w.months);
  return null;
}

/** 次の予定は、予定日ではなく実際に行った日から数える */
export function nextDue(lastOn: Day, cycle: Cycle): Day | null {
  if (!cycle) return null;
  if (cycle.unit === 'month') return addMonths(lastOn, cycle.n);
  return addDays(lastOn, cycle.unit === 'week' ? cycle.n * 7 : cycle.n);
}

/** 延期していれば、その日付。もとの予定より前にはならない */
function postponedTo(task: Task, last: Log, next: Day): Day | null {
  const p = task.postponed;
  return p && p.logId === last.id && p.until > next ? p.until : null;
}

/** 作業の次の予定。last は最新の記録。postponed は延期の結果かどうか */
export function taskDue(task: Task, last: Log | undefined): { due: Day; original: Day; postponed: boolean } | null {
  const original = last ? nextDue(last.doneOn, task.cycle) : null;
  if (!last || !original) return null;
  const until = postponedTo(task, last, original);
  return { due: until ?? original, original, postponed: !!until };
}

export function cycleText(cycle: Cycle): string {
  if (!cycle) return '周期なし';
  return `${cycle.n}${{ day: '日', week: '週', month: 'か月' }[cycle.unit]}ごと`;
}

/** 作業の記録を新しい順に返す */
export function logsOf(logs: Log[], taskId: string): Log[] {
  return logs.filter((l) => l.taskId === taskId).sort((a, b) => (a.doneOn < b.doneOn ? 1 : -1));
}

/** 実際の平均間隔（日）。記録が2件以上あるときだけ求まる */
export function averageInterval(logs: Pick<Log, 'doneOn'>[]): number | null {
  if (logs.length < 2) return null;
  const days = logs.map((l) => l.doneOn).sort();
  return Math.round(daysBetween(days[0]!, days.at(-1)!) / (days.length - 1));
}

/** 検索用に表記をそろえる：全角と半角、大文字と小文字、カタカナとひらがな、型番のハイフン */
function fold(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[-\u2010-\u2015\u2212]/g, '');
}

/** 空白で区切った言葉をすべて含むものを返す。言葉がなければ全部 */
function matching<T>(items: T[], query: string, textOf: (item: T) => string[]): T[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((item) => {
    const text = fold(textOf(item).join('\n'));
    return words.every((w) => text.includes(w));
  });
}

/** 買ったものを、名前、メーカー、型番、購入店、メモから探す */
export const search = (purchases: Purchase[], query: string): Purchase[] =>
  matching(purchases, query, (p) => [p.name, p.maker, p.model, p.shop, p.memo]);

/** くり返すことを、名前、メモ、交換品、ひも付けた家電の名前から探す */
export const searchTasks = (tasks: Task[], purchases: Purchase[], query: string): Task[] =>
  matching(tasks, query, (t) => [t.name, t.memo, t.part, purchases.find((p) => p.id === t.purchaseId)?.name ?? '']);

export interface Remaining {
  state: 'over' | 'today' | 'ahead';
  lead: string;
  main: string;
  tail: string;
}

/** 期限までの残り。1年以上先は年と月で表す */
export function remaining(due: Day, now: Day): Remaining {
  const n = daysBetween(now, due);
  if (n < 0) return { state: 'over', lead: '', main: `${-n}日`, tail: '過ぎています' };
  if (n === 0) return { state: 'today', lead: '', main: '今日', tail: '' };
  if (n < 366) return { state: 'ahead', lead: 'あと', main: `${n}日`, tail: '' };
  const months = wholeMonths(now, due);
  const y = Math.floor(months / 12);
  const m = months % 12;
  return { state: 'ahead', lead: 'あと', main: `${y}年${m ? `${m}か月` : ''}`, tail: '' };
}

export const remainingText = (r: Remaining) => r.lead + r.main + r.tail;

export type DueRow =
  | { kind: 'warranty'; key: string; due: Day; purchase: Purchase }
  | { kind: 'task'; key: string; due: Day; task: Task; lastOn: Day };

export interface FreeRow {
  task: Task;
  lastOn: Day;
}

/** 「そろそろ」に出すもの。保証は最終日の翌日から出さない */
export function soon(data: Data, now: Day): { due: DueRow[]; free: FreeRow[] } {
  const due: DueRow[] = [];
  const free: FreeRow[] = [];
  for (const purchase of data.purchases) {
    const until = warrantyUntil(purchase);
    if (until && until >= now) due.push({ kind: 'warranty', key: `w-${purchase.id}`, due: until, purchase });
  }
  for (const task of data.tasks) {
    const last = logsOf(data.logs, task.id)[0];
    if (!last) continue;
    const lastOn = last.doneOn;
    const next = taskDue(task, last);
    if (next) due.push({ kind: 'task', key: `t-${task.id}`, due: next.due, task, lastOn });
    else free.push({ task, lastOn });
  }
  const name = (r: DueRow) => (r.kind === 'task' ? r.task.name : r.purchase.name);
  due.sort((a, b) => (a.due === b.due ? name(a).localeCompare(name(b), 'ja') : a.due < b.due ? -1 : 1));
  free.sort((a, b) =>
    a.lastOn === b.lastOn ? a.task.name.localeCompare(b.task.name, 'ja') : a.lastOn < b.lastOn ? -1 : 1,
  );
  return { due, free };
}

/** 残りの割合（0〜1）。from から due までのうち、まだ残っている分 */
export function leftRatio(from: Day, due: Day, now: Day): number {
  const total = daysBetween(from, due);
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, daysBetween(now, due) / total));
}

/** 作業は前回から次の予定まで、保証は購入日から最終日までで割る */
export const dueRatio = (r: DueRow, now: Day): number => leftRatio(r.kind === 'task' ? r.lastOn : r.purchase.purchasedOn, r.due, now);

/** 直近の「やった間隔」を古い順に返す。logs は新しい順。day はその間隔が終わった日 */
export function recentIntervals(logs: Pick<Log, 'doneOn'>[], max: number): { day: Day; days: number }[] {
  return logs
    .slice(0, max)
    .flatMap((l, i) => (logs[i + 1] ? [{ day: l.doneOn, days: daysBetween(logs[i + 1]!.doneOn, l.doneOn) }] : []))
    .reverse();
}

/** この日数より先のものは「それ以降」として畳む */
export const NEAR_DAYS = 30;

/** 期限の近い順の並びを、過ぎたもの、近いもの（当日を含む）、それ以降に分ける */
export function byDistance(due: DueRow[], now: Day): { over: DueRow[]; near: DueRow[]; far: DueRow[] } {
  const limit = addDays(now, NEAR_DAYS);
  return {
    over: due.filter((r) => r.due < now),
    near: due.filter((r) => r.due >= now && r.due <= limit),
    far: due.filter((r) => r.due > limit),
  };
}

/** 説明書のURL。http と https だけを許す。不正なら null */
export function normalizeUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return '';
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || candidate.length > LIMITS.url) return null;
    return candidate;
  } catch {
    return null;
  }
}

export const BACKUP_NOTICE_DAYS = 30;
