/**
 * 日付は時刻を持たない「YYYY-MM-DD」の文字列で扱う。
 * 計算は UTC の日数に直して行うので、端末の時間帯や夏時間の影響を受けない。
 */
export type Day = string;

const MS_PER_DAY = 86_400_000;
const JST_OFFSET_MS = 9 * 3_600_000; // 日本に夏時間はない

function parts(day: Day): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number);
  return [y!, m!, d!];
}

function format(ms: number): Day {
  return new Date(ms).toISOString().slice(0, 10);
}

function toMs(day: Day): number {
  const [y, m, d] = parts(day);
  return Date.UTC(y, m - 1, d);
}

/** 実在する日付か（2月30日などを弾く）。扱う範囲は 1900〜2199 年 */
export function isDay(value: unknown): value is Day {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = parts(value);
  if (y < 1900 || y > 2199 || m < 1 || m > 12 || d < 1) return false;
  return format(Date.UTC(y, m - 1, d)) === value;
}

/** 日本時間での今日 */
export function today(now: Date = new Date()): Day {
  return format(now.getTime() + JST_OFFSET_MS);
}

export function addDays(day: Day, n: number): Day {
  return format(toMs(day) + n * MS_PER_DAY);
}

/** to − from の日数 */
export function daysBetween(from: Day, to: Day): number {
  return Math.round((toMs(to) - toMs(from)) / MS_PER_DAY);
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function shiftMonth(day: Day, n: number): { y: number; m: number; d: number; clamped: boolean } {
  const [y0, m0, d0] = parts(day);
  const index = y0 * 12 + (m0 - 1) + n;
  const y = Math.floor(index / 12);
  const m = index - y * 12 + 1;
  const last = daysInMonth(y, m);
  return { y, m, d: Math.min(d0, last), clamped: d0 > last };
}

/** n か月後の同じ日。その日がない月は月末にする（1/31 の1か月後は 2/28 か 2/29） */
export function addMonths(day: Day, n: number): Day {
  const { y, m, d } = shiftMonth(day, n);
  return format(Date.UTC(y, m - 1, d));
}

/**
 * 保証の最終日。購入日の n か月後の「前日」まで。
 * 同じ日がない月に終わるときは、その月の末日まで（民法143条の数え方と同じ）。
 */
export function warrantyEnd(purchasedOn: Day, months: number): Day {
  const { y, m, d, clamped } = shiftMonth(purchasedOn, months);
  const same = format(Date.UTC(y, m - 1, d));
  return clamped ? same : addDays(same, -1);
}

/** from から to までの満の月数（from ≦ to のとき） */
export function wholeMonths(from: Day, to: Day): number {
  const [y1, m1] = parts(from);
  const [y2, m2] = parts(to);
  const n = (y2 - y1) * 12 + (m2 - m1);
  return addMonths(from, n) > to ? n - 1 : n;
}

export function formatLong(day: Day): string {
  const [y, m, d] = parts(day);
  return `${y}年${m}月${d}日`;
}

/** 今年なら「1/9」、ほかの年なら「2027/1/9」 */
export function formatShort(day: Day, base: Day): string {
  const [y, m, d] = parts(day);
  return y === parts(base)[0] ? `${m}/${d}` : `${y}/${m}/${d}`;
}

export function weekday(day: Day): string {
  return '日月火水木金土'[new Date(toMs(day)).getUTCDay()]!;
}
