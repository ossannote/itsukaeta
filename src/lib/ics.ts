import { addDays, type Day } from './date';
import { cycleText, soon, type Data, type DueRow } from './model';

/** 知らせる時期。値は iCalendar の TRIGGER（終日の予定の、当日0時からの差） */
export const ALARMS = {
  none: null,
  day: 'PT9H', // 当日の朝9時
  before: '-PT15H', // 前日の朝9時
  week: '-P6DT15H', // 1週間前の朝9時
} as const;
export type Alarm = keyof typeof ALARMS;

const escape = (text: string) =>
  text
    .replace(/\\/g, '\\\\')
    .replace(/([;,])/g, '\\$1')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');

/** 1行は75バイトまで。日本語の途中で切れないよう、文字の単位で折り返す */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = '';
  let size = 0;
  for (const c of line) {
    const n = encoder.encode(c).length;
    if (size + n > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += c;
    size += n;
  }
  return out;
}

const compact = (day: Day) => day.replaceAll('-', '');

function describe(row: DueRow, data: Data): { title: string; note: string } {
  if (row.kind === 'warranty') {
    const p = row.purchase;
    return { title: `${p.name}の保証 最終日`, note: [p.maker, p.model, p.shop].filter(Boolean).join('\n') };
  }
  const thing = data.purchases.find((p) => p.id === row.task.purchaseId);
  return {
    title: thing ? `${row.task.name}（${thing.name}）` : row.task.name,
    note: `前回 ${row.lastOn.replaceAll('-', '/')}・${cycleText(row.task.cycle)}`,
  };
}

/** 予定にできるもの。周期なしと、保証が切れたものは入らない */
export const calendarRows = (data: Data, now: Day, key?: string): DueRow[] =>
  soon(data, now).due.filter((r) => !key || r.key === key);

/**
 * 終日の予定として書き出す。
 * 過ぎている作業は、過去の日付では気づけないので今日の予定にする。
 * 次の予定は実際にやった日で変わるため、くり返しの予定にはせず、次の1回だけを入れる。
 */
export function toIcs(data: Data, rows: DueRow[], now: Day, alarm: Alarm, stamp: Date = new Date()): string {
  const at = stamp.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ossannote//itsukaeta//JA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:いつかえた',
  ];
  for (const row of rows) {
    const { title, note } = describe(row, data);
    const day = row.due < now ? now : row.due;
    lines.push(
      'BEGIN:VEVENT',
      // 同じ項目は同じ番号にする。対応するカレンダーでは、書き出し直すと前の予定が更新される
      `UID:${row.key}@itsukaeta`,
      `DTSTAMP:${at}`,
      `SEQUENCE:${Math.floor(stamp.getTime() / 60_000)}`,
      `DTSTART;VALUE=DATE:${compact(day)}`,
      `DTEND;VALUE=DATE:${compact(addDays(day, 1))}`,
      `SUMMARY:${escape(title)}`,
    );
    if (note) lines.push(`DESCRIPTION:${escape(note)}`);
    lines.push('TRANSP:TRANSPARENT');
    const trigger = ALARMS[alarm];
    if (trigger) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escape(title)}`, `TRIGGER:${trigger}`, 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
