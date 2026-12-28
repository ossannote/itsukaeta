import type { Data, Log, Purchase, Task } from '../src/lib/model';

export const purchase = (id: string, o: Partial<Purchase> = {}): Purchase => ({
  id,
  name: `家電${id}`,
  purchasedOn: '2026-01-20',
  warranty: { kind: 'none' },
  maker: '',
  model: '',
  shop: '',
  manualUrl: '',
  memo: '',
  createdAt: 1,
  updatedAt: 1,
  ...o,
});
export const task = (id: string, o: Partial<Task> = {}): Task => ({
  id,
  name: `作業${id}`,
  cycle: null,
  memo: '',
  purchaseId: null,
  createdAt: 1,
  updatedAt: 1,
  ...o,
});
export const log = (id: string, taskId: string, doneOn: string): Log => ({ id, taskId, doneOn, createdAt: 1 });

/** すべての項目を使った架空のデータ */
export const sample = (): Data => ({
  purchases: [
    purchase('p1', {
      name: '空気清浄機 "AP" <20>',
      warranty: { kind: 'period', years: 5, months: 6 },
      maker: '見本電機',
      model: 'AP-20X',
      shop: 'サンプル電器',
      manualUrl: 'https://example.com/a?b=c#d',
      memo: '1行目\n2行目 \u{1F600}',
    }),
    purchase('p2', { warranty: { kind: 'until', until: '2028-02-29' } }),
    purchase('p3'),
  ],
  tasks: [
    task('t1', { cycle: { n: 2, unit: 'week' }, purchaseId: 'p1', memo: 'メモ' }),
    task('t2', { cycle: { n: 1, unit: 'month' } }),
    task('t3', { cycle: { n: 90, unit: 'day' } }),
    task('t4'),
  ],
  logs: [
    log('l1', 't1', '2026-11-24'),
    log('l2', 't1', '2026-12-11'),
    log('l3', 't2', '2026-01-31'),
    log('l4', 't3', '2024-02-29'),
    log('l5', 't4', '2026-09-24'),
  ],
});
