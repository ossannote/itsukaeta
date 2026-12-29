import { describe, expect, it } from 'vitest';
import { averageInterval, byDistance, dueRatio, leftRatio, nextDue, normalizeUrl, recentIntervals, remaining, remainingText, search, searchTasks, soon, taskDue, warrantyUntil } from '../src/lib/model';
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
    photos: [],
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

describe('延期', () => {
  const last = log('a', 't', '2026-12-01');
  const t = (until: string, logId = 'a', n = 10) => task('t', { cycle: { n, unit: 'day' }, postponed: { logId, until } });
  it('延期した日が次の予定になる', () => {
    expect(taskDue(t('2026-12-25'), last)).toEqual({ due: '2026-12-25', original: '2026-12-11', postponed: true });
  });
  it('別の記録への延期や、もとの予定より前の延期は効かない', () => {
    expect(taskDue(t('2026-12-25', 'old'), last)).toMatchObject({ due: '2026-12-11', postponed: false });
    expect(taskDue(t('2026-12-25', 'a', 60), last)).toMatchObject({ due: '2027-01-30', postponed: false });
  });
  it('一覧の並びにも効く', () => {
    const data = { purchases: [], tasks: [t('2026-12-25')], logs: [last], photos: [] };
    expect(soon(data, now).due[0]!.due).toBe('2026-12-25');
  });
  it('周期なしには予定がない', () => expect(taskDue(task('t', { postponed: { logId: 'a', until: '2026-12-25' } }), last)).toBeNull());
});

describe('期限の遠さで分ける', () => {
  it('当日と30日後は近いもの、31日後からはそれ以降', () => {
    const until = (id: string, day: string) => purchase(id, { warranty: { kind: 'until', until: day } });
    const data = {
      purchases: [until('today', '2026-12-28'), until('d30', '2027-01-27'), until('d31', '2027-01-28')],
      tasks: [task('over', { cycle: { n: 1, unit: 'day' } })],
      logs: [log('1', 'over', '2026-12-26')],
      photos: [],
    };
    const { over, near, far } = byDistance(soon(data, now).due, now);
    expect([over, near, far].map((x) => x.map((r) => r.key))).toEqual([['t-over'], ['w-today', 'w-d30'], ['w-d31']]);
  });
});

describe('くり返すことの検索', () => {
  const things = [purchase('p', { name: '空気清浄機', shop: 'サンプル電器' })];
  const list = [task('a', { name: 'フィルター掃除', purchaseId: 'p' }), task('b', { name: '歯ブラシ', memo: 'やわらかめ' })];
  const ids = (q: string) => searchTasks(list, things, q).map((t) => t.id);
  it.each([
    ['ふぃるたー', ['a']],
    ['清浄機 掃除', ['a']],
    ['やわらか', ['b']],
    ['電池', []],
  ])('「%s」', (q, expected) => expect(ids(q)).toEqual(expected));
  it('買ったものは購入店からも見つかる', () => expect(search(things, 'サンプル電器')).toHaveLength(1));
});

describe('実際の平均間隔', () => {
  const logs = (...days: string[]) => days.map((doneOn) => ({ doneOn }));
  it('最初と最後の記録から求める。順番は問わない', () => {
    expect(averageInterval(logs('2026-12-11', '2026-10-24', '2026-11-24', '2026-11-10'))).toBe(16);
    expect(averageInterval(logs('2024-02-28', '2024-03-01'))).toBe(2);
  });
  it('1件以下では求めない', () => {
    expect(averageInterval([])).toBeNull();
    expect(averageInterval(logs('2026-12-11'))).toBeNull();
  });
});

describe('検索', () => {
  const list = [
    purchase('a', { name: '空気清浄機', maker: '見本電機', model: 'AP-20X', memo: '寝室' }),
    purchase('b', { name: 'ドライヤー', maker: 'サンプル工業', model: 'ｄｒ１０' }),
  ];
  const ids = (q: string) => search(list, q).map((p) => p.id);
  it.each([
    ['', ['a', 'b']],
    ['　', ['a', 'b']],
    ['清浄', ['a']],
    ['見本', ['a']],
    ['ap-20', ['a']],
    ['AP20x', ['a']],
    ['ＤＲ10', ['b']],
    ['どらいやー', ['b']],
    ['ﾄﾞﾗｲﾔｰ', ['b']],
    ['寝室 見本', ['a']],
    ['寝室 サンプル', []],
  ])('「%s」', (q, expected) => expect(ids(q)).toEqual(expected));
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

describe('残りの割合', () => {
  it('始まりは1、期限の日は0', () => {
    expect(leftRatio('2026-12-28', '2027-01-07', now)).toBe(1);
    expect(leftRatio('2026-12-23', '2027-01-02', now)).toBe(0.5);
    expect(leftRatio('2026-12-18', now, now)).toBe(0);
  });
  it('0〜1の範囲に収める', () => {
    expect(leftRatio('2026-12-01', '2026-12-20', now)).toBe(0);
    expect(leftRatio('2027-01-10', '2027-01-20', now)).toBe(1);
    expect(leftRatio('2027-01-20', '2027-01-20', now)).toBe(0);
    expect(leftRatio('2027-02-01', '2027-01-20', now)).toBe(0);
  });
  it('作業は前回の日から、保証は購入日から数える。延期も含める', () => {
    const data = {
      purchases: [purchase('p', { purchasedOn: '2026-12-08', warranty: { kind: 'until', until: '2027-01-07' } })],
      tasks: [task('t', { cycle: { n: 10, unit: 'day' }, postponed: { logId: 'a', until: '2027-01-06' } })],
      logs: [log('a', 't', '2026-12-16')],
      photos: [],
    };
    expect(soon(data, now).due.map((r) => [r.key, dueRatio(r, now)])).toEqual([
      ['t-t', 9 / 21],
      ['w-p', 10 / 30],
    ]);
  });
});

describe('直近のやった間隔', () => {
  const logs = ['2026-12-11', '2026-11-24', '2026-11-10', '2026-10-24', '2026-10-01'].map((doneOn) => ({ doneOn }));
  it('新しい3回を、古い順に返す', () => {
    expect(recentIntervals(logs, 3)).toEqual([
      { day: '2026-11-10', days: 17 },
      { day: '2026-11-24', days: 14 },
      { day: '2026-12-11', days: 17 },
    ]);
  });
  it('記録が足りなければ、ある分だけ返す', () => {
    expect(recentIntervals(logs.slice(0, 2), 3)).toEqual([{ day: '2026-12-11', days: 17 }]);
    expect(recentIntervals(logs.slice(0, 1), 3)).toEqual([]);
  });
});
