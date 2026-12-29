import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { openDB } from 'idb';
import { additions, exportFile, FORMAT, parse, parseFile, restore, serialize } from '../src/lib/backup';
import { addPhoto, changeStock, createTask, deleteLog, deletePhoto, deletePurchase, deleteTask, loadAll, loadImage, openStore, postpone, putLog, savePurchase, setLastBackup, setPhotoKind, updateTask, type DB } from '../src/lib/db';
import { logsOf, taskDue, type Data } from '../src/lib/model';
import { jpeg, log, photo, purchase, sample, task } from './fixtures';

let db: DB;
let n = 0;
beforeEach(async () => {
  db = await openStore(`itsukaeta-test-${n++}`);
});

const sorted = (d: Data) => ({
  purchases: [...d.purchases].sort((a, b) => a.id.localeCompare(b.id)),
  tasks: [...d.tasks].sort((a, b) => a.id.localeCompare(b.id)),
  logs: [...d.logs].sort((a, b) => a.id.localeCompare(b.id)),
  photos: [...d.photos].sort((a, b) => a.id.localeCompare(b.id)),
});
const stored = async (target = db) => sorted(await loadAll(target));
const file = (data: Data) => parse(serialize(data, new Date('2026-12-28T00:00:00Z')));

describe('記録と取り消し', () => {
  it('取り消すと、記録する前とまったく同じに戻る', async () => {
    await restore(db, file(sample()), 'replace');
    const before = await stored();
    await putLog(db, log('new', 't1', '2026-12-28'));
    expect(await stored()).not.toEqual(before);
    await deleteLog(db, 'new', true);
    expect(await stored()).toEqual(before);
  });
  it('在庫は、最新の記録を足したときだけ1つ減る', async () => {
    const stock = async () => (await stored()).tasks[0]!.stock;
    await createTask(db, task('t', { stock: 1 }), log('a', 't', '2026-12-01'));
    expect(await stock()).toBe(1);
    expect(await putLog(db, log('old', 't', '2026-11-01'))).toBe(false);
    expect(await putLog(db, log('a', 't', '2026-12-02'))).toBe(false);
    expect(await stock()).toBe(1);
    expect(await putLog(db, log('b', 't', '2026-12-10'))).toBe(true);
    expect(await stock()).toBe(0);
    // なくなったら、減らさずに記録だけする
    expect(await putLog(db, log('c', 't', '2026-12-20'))).toBe(false);
    expect(await stock()).toBe(0);
    await deleteLog(db, 'c');
    expect(await stock()).toBe(0);
    await deleteLog(db, 'b', true);
    expect(await stock()).toBe(1);
  });
  it('在庫を増減する。0より減らず、数えていない作業は変えない', async () => {
    await createTask(db, task('t', { stock: 1 }), log('a', 't', '2026-12-01'));
    await createTask(db, task('u'), log('b', 'u', '2026-12-01'));
    await changeStock(db, 't', -1);
    await changeStock(db, 't', -1);
    await changeStock(db, 'u', 1);
    expect((await stored()).tasks.map((t) => t.stock)).toEqual([0, null]);
    await changeStock(db, 't', 1);
    expect((await stored()).tasks[0]!.stock).toBe(1);
  });
  it('延期は次の記録で終わり、取り消すと元に戻る', async () => {
    await createTask(db, task('t', { cycle: { n: 10, unit: 'day' } }), log('a', 't', '2026-12-01'));
    await postpone(db, 't', { logId: 'a', until: '2026-12-25' });
    const due = async () => {
      const d = await stored();
      return taskDue(d.tasks[0]!, logsOf(d.logs, 't')[0])!.due;
    };
    expect(await due()).toBe('2026-12-25');
    await putLog(db, log('b', 't', '2026-12-20'));
    expect(await due()).toBe('2026-12-30');
    await deleteLog(db, 'b', true);
    expect(await due()).toBe('2026-12-25');
    await postpone(db, 't', null);
    expect(await due()).toBe('2026-12-11');
  });
  it('同じ作業は1日1件。2件目は断り、元の記録を残す', async () => {
    await createTask(db, task('t'), log('a', 't', '2026-12-28'));
    await expect(putLog(db, log('b', 't', '2026-12-28'))).rejects.toThrow('すでに記録があります');
    expect((await stored()).logs.map((l) => l.id)).toEqual(['a']);
  });
  it('記録の日付を直せる', async () => {
    await createTask(db, task('t'), log('a', 't', '2026-12-28'));
    await putLog(db, log('a', 't', '2026-12-27'));
    expect((await stored()).logs).toEqual([log('a', 't', '2026-12-27')]);
  });
  it('作業を編集しても、記録は変わらない', async () => {
    await restore(db, file(sample()), 'replace');
    const before = await stored();
    await updateTask(db, { ...before.tasks[0]!, name: '変更', cycle: { n: 9, unit: 'day' } });
    const after = await stored();
    expect(after.tasks[0]!.name).toBe('変更');
    expect(after.logs).toEqual(before.logs);
  });
});

describe('写真つきの登録', () => {
  it('家電と写真をまとめて保存する', async () => {
    await savePurchase(db, purchase('p'), [
      { photo: photo('a', 'p'), image: jpeg(5000, 1) },
      { photo: photo('b', 'p', { kind: 'warranty' }), image: jpeg(6000, 2) },
    ]);
    expect((await stored()).photos.map((p) => p.id)).toEqual(['a', 'b']);
    expect(await loadImage(db, 'b')).toEqual(jpeg(6000, 2));
  });
  it('写真を保存できなければ、家電も残さない', async () => {
    await savePurchase(db, purchase('p'), [{ photo: photo('a', 'p'), image: jpeg(5000, 1) }]);
    await expect(
      savePurchase(db, purchase('q'), [
        { photo: photo('b', 'q'), image: jpeg(10, 1) },
        { photo: photo('a', 'q'), image: jpeg(10, 1) },
      ]),
    ).rejects.toThrow();
    const d = await stored();
    expect(d.purchases.map((p) => p.id)).toEqual(['p']);
    expect(d.photos.map((p) => p.id)).toEqual(['a']);
    expect(await loadImage(db, 'b')).toBeUndefined();
  });
});

describe('削除', () => {
  it('家電を消しても、ひも付いた作業と記録は残る', async () => {
    await restore(db, file(sample()), 'replace');
    await deletePurchase(db, 'p1');
    const d = await stored();
    expect(d.purchases.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(d.tasks[0]).toEqual({ ...sample().tasks[0], purchaseId: null });
    expect(d.logs).toHaveLength(5);
    expect(() => file(d)).not.toThrow();
  });
  it('作業を消すと、その記録も消える', async () => {
    await restore(db, file(sample()), 'replace');
    await deleteTask(db, 't1');
    expect((await stored()).logs.map((l) => l.id)).toEqual(['l3', 'l4', 'l5']);
  });
});

describe('書き出しと読み込み', () => {
  it('書き出して別の場所に読み込むと、内容が一致する', async () => {
    await restore(db, file(sample()), 'replace');
    const text = serialize(await loadAll(db));
    const other = await openStore(`itsukaeta-other-${n}`);
    await restore(other, parse(text), 'replace');
    expect(await stored(other)).toEqual(sorted(sample()));
    expect(await stored(other)).toEqual(await stored());
  });
  it('空のデータも往復できる', () => {
    const empty = { purchases: [], tasks: [], logs: [], photos: [] };
    expect(file(empty).data).toEqual(empty);
  });
  it('置き換えは元のデータを残さず、最終バックアップ日をファイルにそろえる', async () => {
    await savePurchase(db, purchase('old'));
    await setLastBackup(db, '2020-01-01');
    await restore(db, file(sample()), 'replace');
    expect(await stored()).toEqual(sorted(sample()));
    expect((await loadAll(db)).lastBackupOn).toBe('2026-12-28');
  });
  it('追加は端末側を残し、ファイルにだけあるものを足す', async () => {
    await savePurchase(db, purchase('p1', { name: '端末側で直した名前' }));
    await createTask(db, task('t1'), log('mine', 't1', '2026-12-11'));
    const added = await restore(db, file(sample()), 'add');
    const d = await stored();
    expect(d.purchases.map((p) => p.name)).toEqual(['端末側で直した名前', '家電p2', '家電p3']);
    // t1 の 12/11 は端末にあるので飛ばす
    expect(added.logs.map((l) => l.id)).toEqual(['l1', 'l3', 'l4', 'l5']);
    expect(d.logs.map((l) => l.id)).toEqual(['l1', 'l3', 'l4', 'l5', 'mine']);
  });
  it('同じファイルを2回追加しても増えない', async () => {
    await restore(db, file(sample()), 'add');
    const before = await stored();
    expect(additions(before, sample())).toEqual({ purchases: [], tasks: [], logs: [], photos: [] });
    await restore(db, file(sample()), 'add');
    expect(await stored()).toEqual(before);
  });
  it.each(['add', 'replace'] as const)('%s の途中で失敗したら、元のデータは変わらない', async (mode) => {
    await savePurchase(db, purchase('old'));
    await setLastBackup(db, '2026-12-01');
    const before = await loadAll(db);
    const backup = file(sample());
    // 検査をすり抜けた不正を想定し、最後の1件で書き込みを失敗させる
    backup.data.logs.push({ ...backup.data.logs[0]!, id: 'dup' });
    await expect(restore(db, backup, mode)).rejects.toThrow();
    expect(await loadAll(db)).toEqual(before);
  });
});

/** 写真2枚つきの端末を用意する */
async function withPhotos() {
  await restore(db, file(sample()), 'replace');
  await addPhoto(db, photo('ph1', 'p1'), jpeg(5000, 1));
  await addPhoto(db, photo('ph2', 'p2', { kind: 'warranty', bytes: 70000, createdAt: 2, thumb: jpeg(300, 9) }), jpeg(70000, 2));
}
const exported = async (from = db) => new Uint8Array(await (await exportFile(from)).arrayBuffer());

describe('写真', () => {
  it('種類を変える、消す', async () => {
    await withPhotos();
    await setPhotoKind(db, 'ph1', 'other');
    expect((await stored()).photos[0]).toEqual(photo('ph1', 'p1', { kind: 'other' }));
    await deletePhoto(db, 'ph1');
    expect((await stored()).photos.map((p) => p.id)).toEqual(['ph2']);
    expect(await loadImage(db, 'ph1')).toBeUndefined();
  });
  it('家電を消すと、その写真だけが本体ごと消える', async () => {
    await withPhotos();
    await deletePurchase(db, 'p1');
    expect((await stored()).photos.map((p) => p.id)).toEqual(['ph2']);
    expect(await db.getAllKeys('images')).toEqual(['ph2']);
  });
  it('消された家電には足せない', async () => {
    await expect(addPhoto(db, photo('x', 'nobody'), jpeg(10, 1))).rejects.toThrow('削除されています');
    expect(await db.count('images')).toBe(0);
  });
  it('写真込みで書き出し、別の場所に読み込むと、画像の中身まで一致する', async () => {
    await withPhotos();
    const f = await exportFile(db, new Date('2026-12-27T15:00:00Z'));
    expect(f.name).toBe('itsukaeta-2026-12-28.zip');
    const other = await openStore(`itsukaeta-other-${n}`);
    await restore(other, parseFile(new Uint8Array(await f.arrayBuffer())), 'replace');
    expect(await stored(other)).toEqual(await stored());
    expect(await loadImage(other, 'ph1')).toEqual(jpeg(5000, 1));
    expect(await loadImage(other, 'ph2')).toEqual(jpeg(70000, 2));
  });
  it('写真がなければ JSON で書き出し、同じ入口で読める', async () => {
    await restore(db, file(sample()), 'replace');
    expect((await exportFile(db)).name).toMatch(/\.json$/);
    expect(parseFile(await exported()).data).toEqual(sample());
  });
  it('追加では、端末にある写真を残して飛ばす', async () => {
    await withPhotos();
    const bytes = await exported();
    await deletePhoto(db, 'ph2');
    await setPhotoKind(db, 'ph1', 'other');
    const added = await restore(db, parseFile(bytes), 'add');
    expect(added.photos.map((p) => p.id)).toEqual(['ph2']);
    expect((await stored()).photos.map((p) => p.kind)).toEqual(['other', 'warranty']);
  });
  it.each(['add', 'replace'] as const)('%s で写真の書き込みに失敗したら、何も変わらない', async (mode) => {
    await withPhotos();
    const backup = parseFile(await exported());
    await deletePhoto(db, 'ph2');
    const before = await stored();
    backup.data.photos.push(photo('ph2', 'p1'));
    await expect(restore(db, backup, mode)).rejects.toThrow();
    expect(await stored()).toEqual(before);
    expect(await loadImage(db, 'ph1')).toEqual(jpeg(5000, 1));
  });
  it('途中で切れたZIP、画像の足りないファイルを断る', async () => {
    await withPhotos();
    const bytes = await exported();
    expect(() => parseFile(bytes.slice(0, bytes.length - 100))).toThrow('壊れています');
    const json = serialize(await loadAll(db));
    expect(() => parse(json)).toThrow('写真 1枚目の画像');
  });
});

describe('記録の削除', () => {
  it('最後の1件は消せない', async () => {
    await createTask(db, task('t'), log('a', 't', '2026-12-01'));
    await expect(deleteLog(db, 'a')).rejects.toThrow('1件だけ');
    await putLog(db, log('b', 't', '2026-12-02'));
    await deleteLog(db, 'a');
    expect((await stored()).logs.map((l) => l.id)).toEqual(['b']);
  });
});

/** 第2版までの作業の形。交換品と延期がない */
const oldTasks = () => sample().tasks.map(({ part: _a, partUrl: _b, stock: _c, postponed: _d, ...rest }) => rest);
const upgraded = (): Data => ({ ...sample(), tasks: sample().tasks.map((t) => ({ ...t, part: '', partUrl: '', stock: null, postponed: null })) });

describe('第2版からの移行', () => {
  it('第2版のデータベースを開くと、記録も写真も保ったまま、作業に項目が増える', async () => {
    const name = `itsukaeta-v2-${n}`;
    const v2 = await openDB(name, 2, {
      upgrade(d) {
        for (const s of ['purchases', 'tasks']) d.createObjectStore(s, { keyPath: 'id' });
        d.createObjectStore('logs', { keyPath: 'id' }).createIndex('taskDay', ['taskId', 'doneOn'], { unique: true });
        d.createObjectStore('meta');
        d.createObjectStore('photos', { keyPath: 'id' }).createIndex('purchaseId', 'purchaseId');
        d.createObjectStore('images');
      },
    });
    const s = sample();
    for (const x of s.purchases) await v2.put('purchases', x);
    for (const x of oldTasks()) await v2.put('tasks', x);
    for (const x of s.logs) await v2.put('logs', x);
    await v2.put('photos', photo('ph1', 'p1'));
    await v2.put('images', jpeg(5000, 1), 'ph1');
    await v2.put('meta', '2026-12-01', 'lastBackupOn');
    v2.close();
    const v3 = await openStore(name);
    expect(await stored(v3)).toEqual(sorted({ ...upgraded(), photos: [photo('ph1', 'p1')] }));
    expect(await loadImage(v3, 'ph1')).toEqual(jpeg(5000, 1));
    expect((await loadAll(v3)).lastBackupOn).toBe('2026-12-01');
    // 開き直しても変わらない
    await changeStock(v3, 't1', 1);
    const before = await stored(v3);
    v3.close();
    expect(await stored(await openStore(name))).toEqual(before);
  });
  it('第2版の書き出しファイルを読める', () => {
    const data = { ...sample(), tasks: oldTasks() };
    const b = parse(JSON.stringify({ app: 'itsukaeta', format: 2, exportedAt: '2026-12-28T00:00:00.000Z', data }));
    expect(b.format).toBe(2);
    expect(b.data).toEqual(upgraded());
  });
});

describe('第1版からの移行', () => {
  it('第1版のデータベースを開くと、内容を保ったまま写真の置き場が増える', async () => {
    const name = `itsukaeta-v1-${n}`;
    const v1 = await openDB(name, 1, {
      upgrade(d) {
        d.createObjectStore('purchases', { keyPath: 'id' });
        d.createObjectStore('tasks', { keyPath: 'id' });
        d.createObjectStore('logs', { keyPath: 'id' }).createIndex('taskDay', ['taskId', 'doneOn'], { unique: true });
        d.createObjectStore('meta');
      },
    });
    const s = sample();
    for (const x of s.purchases) await v1.put('purchases', x);
    for (const x of oldTasks()) await v1.put('tasks', x);
    for (const x of s.logs) await v1.put('logs', x);
    await v1.put('meta', '2026-12-01', 'lastBackupOn');
    v1.close();
    const v2 = await openStore(name);
    expect(await stored(v2)).toEqual(sorted(upgraded()));
    expect((await loadAll(v2)).lastBackupOn).toBe('2026-12-01');
    await addPhoto(v2, photo('ph1', 'p1'), jpeg(5000, 1));
    expect((await stored(v2)).photos).toHaveLength(1);
  });
  it('第1版の書き出しファイルを読める', () => {
    const { photos: _none, ...rest } = sample();
    const data = { ...rest, tasks: oldTasks() };
    const b = parse(JSON.stringify({ app: 'itsukaeta', format: 1, exportedAt: '2026-12-28T00:00:00.000Z', data }));
    expect(b.format).toBe(1);
    expect(b.data).toEqual(upgraded());
  });
});

describe('ファイルの検査', () => {
  const raw = () => JSON.parse(serialize(sample()));
  const bad = (edit: (r: any) => void) => {
    const r = raw();
    edit(r);
    return () => parse(JSON.stringify(r));
  };
  it('別のファイルや壊れたファイルを断る', () => {
    expect(() => parse('')).toThrow('壊れています');
    expect(() => parse('[]')).toThrow('壊れています');
    expect(() => parse('{"a":1}')).toThrow('書き出しファイルではありません');
    expect(() => parse(serialize(sample()).slice(0, -20))).toThrow('壊れています');
  });
  it('新しい版のファイルは、更新を促して断る', () => {
    expect(bad((r) => (r.format = FORMAT + 1))).toThrow('新しい版');
  });
  it.each<[string, (r: any) => void]>([
    ['実在しない日付', (r) => (r.data.purchases[0].purchasedOn = '2026-02-30')],
    ['空の名前', (r) => (r.data.tasks[0].name = ' ')],
    ['危険なURL', (r) => (r.data.purchases[0].manualUrl = 'javascript:alert(1)')],
    ['危険な購入先', (r) => (r.data.tasks[0].partUrl = 'javascript:alert(1)')],
    ['負の在庫', (r) => (r.data.tasks[0].stock = -1)],
    ['延期の日付', (r) => (r.data.tasks[2].postponed.until = '2026-13-01')],
    ['周期0', (r) => (r.data.tasks[0].cycle.n = 0)],
    ['重複した番号', (r) => r.data.purchases.push(r.data.purchases[0])],
    ['対象のない記録', (r) => (r.data.logs[0].taskId = 'nobody')],
    ['記録のない作業', (r) => r.data.logs.pop()],
    ['ひも付け先がない', (r) => (r.data.tasks[0].purchaseId = 'nobody')],
    ['一覧がない', (r) => delete r.data.logs],
  ])('%s を断る', (_name, edit) => expect(bad(edit)).toThrow('正しくありません'));
});
