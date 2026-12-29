import { addDays, addMonths, type Day } from './date';
import type { DB } from './db';
import type { Cycle, Data, Photo, Purchase, Task } from './model';

/** サンプルの番号はこの文字で始める。自分の記録と見分けて、まとめて消せるようにする */
export const SAMPLE_PREFIX = 'sample-';
export const isSample = (x: { id: string }) => x.id.startsWith(SAMPLE_PREFIX);
export const hasSample = (data: Data) => data.purchases.some(isSample) || data.tasks.some(isSample);

/** すべて架空のデータ。日付は今日を基準に作るので、いつ入れても一通りの表示が見られる */
export function sampleData(now: Day, createdAt: number): Data {
  const base = { createdAt, updatedAt: createdAt };
  const purchase = (id: string, o: Partial<Purchase> & Pick<Purchase, 'name' | 'purchasedOn'>): Purchase => ({
    id: SAMPLE_PREFIX + id,
    warranty: { kind: 'none' },
    maker: '',
    model: '',
    shop: '',
    manualUrl: '',
    memo: '',
    ...base,
    ...o,
  });
  const tasks: Task[] = [];
  const logs: Data['logs'] = [];
  const task = (id: string, name: string, cycle: Cycle, dates: Day[], purchaseId: string | null = null, more: Partial<Task> = {}) => {
    tasks.push({
      id: SAMPLE_PREFIX + id,
      name,
      cycle,
      memo: '',
      purchaseId: purchaseId && SAMPLE_PREFIX + purchaseId,
      part: '',
      partUrl: '',
      stock: null,
      postponed: null,
      ...base,
      ...more,
    });
    dates.forEach((doneOn, i) => logs.push({ id: `${SAMPLE_PREFIX}${id}-${i}`, taskId: SAMPLE_PREFIX + id, doneOn, createdAt }));
  };
  const ago = (n: number) => addDays(now, -n);

  task('filter', 'フィルター掃除', { n: 2, unit: 'week' }, [ago(17), ago(34), ago(48), ago(65)], 'purifier');
  task('brush', '歯ブラシ', { n: 30, unit: 'day' }, [ago(30), ago(63)]);
  task('water', '浄水カートリッジ', { n: 90, unit: 'day' }, [ago(51)], null, { part: 'SW-3（架空）', partUrl: 'https://example.com/', stock: 1 });
  task('weed', '除草剤', null, [ago(95), ago(210)], null, { memo: '庭の北側' });
  return {
    purchases: [
      purchase('purifier', {
        name: '空気清浄機',
        purchasedOn: addMonths(now, -24),
        warranty: { kind: 'period', years: 5, months: 0 },
        maker: '見本電機',
        model: 'AP-20X',
        shop: 'サンプル電器 本店',
        manualUrl: 'https://example.com/',
        memo: '寝室で使用。架空のデータです。',
      }),
      purchase('cooker', {
        name: '炊飯器',
        purchasedOn: addMonths(addDays(now, 23), -12),
        warranty: { kind: 'until', until: addDays(now, 22) },
        maker: '見本電機',
        model: 'RC-100X',
      }),
      purchase('dryer', {
        name: 'ドライヤー',
        purchasedOn: addMonths(now, -30),
        warranty: { kind: 'period', years: 1, months: 0 },
        maker: 'サンプル工業',
        model: 'DR-10',
      }),
    ],
    tasks,
    logs,
    photos: [],
  };
}

/** 架空のレシートの絵を描く */
export async function drawReceipt(day: Day): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1200;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#7d8481';
  g.fillRect(0, 0, 900, 1200);
  g.fillStyle = '#fbfbf8';
  g.fillRect(150, 70, 600, 1060);
  g.fillStyle = '#333';
  g.textAlign = 'center';
  g.font = 'bold 44px sans-serif';
  g.fillText('サンプル電器 本店', 450, 160);
  g.font = '28px sans-serif';
  g.fillText('これは架空のレシートです', 450, 215);
  const lines: [string, string][] = [
    [day.replaceAll('-', '/'), 'No.000000'],
    ['空気清浄機 AP-20X', '1点'],
    ['見本電機', '¥19,800'],
    ['合計', '¥19,800'],
    ['（内消費税 10%）', '¥1,800'],
  ];
  lines.forEach(([a, b], i) => {
    g.textAlign = 'left';
    g.fillText(a, 200, 320 + i * 70);
    g.textAlign = 'right';
    g.fillText(b, 700, 320 + i * 70);
  });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'));
}

export async function addSample(db: DB, data: Data, photo?: { record: Photo; image: ArrayBuffer }): Promise<void> {
  const tx = db.transaction(['purchases', 'tasks', 'logs', 'photos', 'images'], 'readwrite');
  // put なので、二度押しても増えない
  await Promise.all([
    ...data.purchases.map((x) => tx.objectStore('purchases').put(x)),
    ...data.tasks.map((x) => tx.objectStore('tasks').put(x)),
    ...data.logs.map((x) => tx.objectStore('logs').put(x)),
    photo && tx.objectStore('photos').put(photo.record),
    photo && tx.objectStore('images').put(photo.image, photo.record.id),
    tx.done,
  ]);
}

/** サンプルだけを消す。サンプルの家電にひも付けた自分の作業は、ひも付けを外して残す */
export async function removeSample(db: DB): Promise<void> {
  const tx = db.transaction(['purchases', 'tasks', 'logs', 'photos', 'images'], 'readwrite');
  const [purchases, tasks, logs, photos] = await Promise.all([
    tx.objectStore('purchases').getAll(),
    tx.objectStore('tasks').getAll(),
    tx.objectStore('logs').getAll(),
    tx.objectStore('photos').getAll(),
  ]);
  const sample = (id: string | null) => !!id?.startsWith(SAMPLE_PREFIX);
  for (const x of purchases) if (isSample(x)) void tx.objectStore('purchases').delete(x.id);
  for (const x of tasks) {
    if (isSample(x)) void tx.objectStore('tasks').delete(x.id);
    else if (sample(x.purchaseId)) void tx.objectStore('tasks').put({ ...x, purchaseId: null });
  }
  for (const x of logs) if (sample(x.taskId)) void tx.objectStore('logs').delete(x.id);
  for (const x of photos) {
    if (sample(x.purchaseId)) {
      void tx.objectStore('photos').delete(x.id);
      void tx.objectStore('images').delete(x.id);
    }
  }
  await tx.done;
}
