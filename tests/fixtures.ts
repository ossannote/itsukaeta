import type { Data, Log, Photo, Purchase, Task } from '../src/lib/model';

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
  part: '',
  partUrl: '',
  stock: null,
  postponed: null,
  createdAt: 1,
  updatedAt: 1,
  ...o,
});
export const log = (id: string, taskId: string, doneOn: string): Log => ({ id, taskId, doneOn, createdAt: 1 });

/** JPEG の目印だけを持つ、テスト用の中身 */
export const jpeg = (size: number, seed: number): ArrayBuffer => {
  const b = new Uint8Array(size).map((_, i) => (i * 31 + seed) & 255);
  b.set([0xff, 0xd8, 0xff]);
  return b.buffer;
};
export const photo = (id: string, purchaseId: string, o: Partial<Photo> = {}): Photo => ({
  id,
  purchaseId,
  kind: 'receipt',
  width: 1800,
  height: 2400,
  bytes: 5000,
  thumb: jpeg(200, 7),
  createdAt: 1,
  ...o,
});

/** 写真以外のすべての項目を使った架空のデータ */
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
    task('t1', { cycle: { n: 2, unit: 'week' }, purchaseId: 'p1', memo: 'メモ', part: 'F-20', partUrl: 'https://example.com/f', stock: 2 }),
    task('t2', { cycle: { n: 1, unit: 'month' } }),
    task('t3', { cycle: { n: 90, unit: 'day' }, stock: 0, postponed: { logId: 'l4', until: '2026-12-30' } }),
    task('t4'),
  ],
  logs: [
    log('l1', 't1', '2026-11-24'),
    log('l2', 't1', '2026-12-11'),
    log('l3', 't2', '2026-01-31'),
    log('l4', 't3', '2024-02-29'),
    log('l5', 't4', '2026-09-24'),
  ],
  photos: [],
});
