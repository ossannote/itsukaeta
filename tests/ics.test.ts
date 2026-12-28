import { expect, it, describe } from 'vitest';
import { calendarRows, toIcs } from '../src/lib/ics';
import { log, purchase, task } from './fixtures';

const now = '2026-12-28';
const stamp = new Date('2026-12-28T01:02:03.456Z');
const data = {
  purchases: [
    purchase('p1', { name: '炊飯器, "大"; 5\\合', warranty: { kind: 'until' as const, until: '2026-12-31' }, maker: '見本電機', model: 'RC-100X' }),
    purchase('p2', { warranty: { kind: 'until' as const, until: '2026-12-27' } }),
  ],
  tasks: [
    task('t1', { name: 'フィルター掃除', cycle: { n: 2, unit: 'week' }, purchaseId: 'p1' }),
    task('t2', { name: 'とても長い名前'.repeat(12), cycle: { n: 1, unit: 'month' } }),
    task('t3', { name: '周期なし' }),
  ],
  logs: [log('a', 't1', '2026-12-11'), log('b', 't2', '2027-01-31'), log('c', 't3', '2026-01-01')],
  photos: [],
};
const ics = (alarm: 'none' | 'day' | 'before' | 'week' = 'none', key?: string) => toIcs(data, calendarRows(data, now, key), now, alarm, stamp);
const unfold = (s: string) => s.replace(/\r\n /g, '');
const event = (text: string, uid: string) => unfold(text).split('BEGIN:VEVENT').find((e) => e.includes(`UID:${uid}@`))!;

describe('カレンダー用の書き出し', () => {
  it('期限のあるものだけを入れる（周期なし、切れた保証は入れない）', () => {
    expect([...ics().matchAll(/UID:(.+)@itsukaeta/g)].map((m) => m[1])).toEqual(['t-t1', 'w-p1', 't-t2']);
  });
  it('終日の予定。終わりは翌日で、年をまたいでも正しい', () => {
    expect(event(ics(), 'w-p1')).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n');
    expect(event(ics(), 't-t2')).toContain('DTSTART;VALUE=DATE:20270228\r\n');
  });
  it('過ぎた作業は今日の予定にする', () => expect(event(ics(), 't-t1')).toContain('DTSTART;VALUE=DATE:20261228\r\n'));
  it('記号と改行をエスケープする', () => {
    expect(event(ics(), 'w-p1')).toContain('SUMMARY:炊飯器\\, "大"\\; 5\\\\合の保証 最終日\r\n');
    expect(event(ics(), 'w-p1')).toContain('DESCRIPTION:見本電機\\nRC-100X\r\n');
  });
  it('どの行も75バイト以内で、文字の途中で切れない', () => {
    const text = ics('week');
    expect(text).not.toMatch(/[^\r]\n/);
    for (const line of text.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(event(text, 't-t2')).toContain(`SUMMARY:${'とても長い名前'.repeat(12)}\r\n`);
  });
  it('通知を選んだときだけ入れる', () => {
    expect(ics()).not.toContain('VALARM');
    expect(ics('day')).toContain('TRIGGER:PT9H');
    expect(ics('before')).toContain('TRIGGER:-PT15H');
  });
  it('1件だけ書き出せる', () => expect(ics('none', 't-t1').match(/BEGIN:VEVENT/g)).toHaveLength(1));
  it('作成日時は世界標準時で書く', () => expect(ics()).toContain('DTSTAMP:20261228T010203Z'));
});
