import { describe, expect, it } from 'vitest';
import { nextDue, normalizeUrl, remaining, remainingText, soon, warrantyUntil } from '../src/lib/model';
import { log, purchase, task } from './fixtures';

const now = '2026-12-28';
const text = (due: string) => remainingText(remaining(due, now));

describe('残りの表示', () => {
  it('前日、当日、翌日', () => {
    expect(text('2026-12-27')).toBe('1日過ぎています');
    expect(text('2026-12-28')).toBe('今日');
    expect(text('2026-12-29')).toBe('あと1日');
  });
  it('離れた日', () => {
    expect(text('2026-12-25')).toBe('3日過ぎています');
    expect(text('2027-01-09')).toBe('あと12日');
    expect(text('2027-12-28')).toBe('あと365日');
    expect(text('2027-12-29')).toBe('あと1年');
    expect(text('2029-12-19')).toBe('あと2年11か月');
  });
});

describe('次の予定', () => {
  it('実際にやった日から数える', () => {
    expect(nextDue('2026-12-11', { n: 2, unit: 'week' })).toBe('2026-12-25');
    expect(nextDue('2026-01-31', { n: 1, unit: 'month' })).toBe('2026-02-28');
    expect(nextDue('2024-02-28', { n: 1, unit: 'day' })).toBe('2024-02-29');
    expect(nextDue('2026-01-31', null)).toBeNull();
  });
});

describe('そろそろの一覧', () => {
  const data = {
    purchases: [
      purchase('last', { warranty: { kind: 'until', until: now } }),
      purchase('expired', { warranty: { kind: 'until', until: '2026-12-27' } }),
      purchase('later', { purchasedOn: '2026-01-20', warranty: { kind: 'period', years: 1, months: 0 } }),
      purchase('none'),
    ],
    tasks: [task('over', { cycle: { n: 1, unit: 'day' } }), task('free'), task('older')],
    logs: [log('a', 'over', '2026-12-01'), log('b', 'over', '2026-12-20'), log('c', 'free', '2026-09-24'), log('d', 'older', '2026-01-01')],
  };
  it('期限の近い順。保証は当日まで出し、翌日に外す。作業は過ぎても残す', () => {
    expect(soon(data, now).due.map((r) => r.key)).toEqual(['t-over', 'w-last', 'w-later']);
    expect(soon(data, '2026-12-29').due.map((r) => r.key)).toEqual(['t-over', 'w-later']);
  });
  it('最新の記録から次の予定を出す', () => expect(soon(data, now).due[0]!.due).toBe('2026-12-21'));
  it('周期なしは別枠で、間があいている順', () => {
    expect(soon(data, now).free.map((r) => r.task.id)).toEqual(['older', 'free']);
  });
  it('保証期間から最終日を計算する', () => expect(warrantyUntil(data.purchases[2]!)).toBe('2027-01-19'));
});

describe('説明書のURL', () => {
  it('http と https だけを通す', () => {
    expect(normalizeUrl('')).toBe('');
    expect(normalizeUrl(' https://example.com/a ')).toBe('https://example.com/a');
    expect(normalizeUrl('example.com/a')).toBe('https://example.com/a');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('data:text/html,x')).toBeNull();
    expect(normalizeUrl('https://')).toBeNull();
  });
});
