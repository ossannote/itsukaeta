import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { additions, FORMAT, parse, restore, serialize } from '../src/lib/backup';
import { createTask, deleteLog, deletePurchase, deleteTask, loadAll, openStore, putLog, savePurchase, setLastBackup, updateTask, type DB } from '../src/lib/db';
import type { Data } from '../src/lib/model';
import { log, purchase, sample, task } from './fixtures';

let db: DB;
let n = 0;
beforeEach(async () => {
  db = await openStore(`itsukaeta-test-${n++}`);
});

const sorted = (d: Data) => ({
  purchases: [...d.purchases].sort((a, b) => a.id.localeCompare(b.id)),
  tasks: [...d.tasks].sort((a, b) => a.id.localeCompare(b.id)),
  logs: [...d.logs].sort((a, b) => a.id.localeCompare(b.id)),
});
const stored = async (target = db) => sorted(await loadAll(target));
const file = (data: Data) => parse(serialize(data, new Date('2026-12-28T00:00:00Z')));

describe('記録と取り消し', () => {
  it('取り消すと、記録する前とまったく同じに戻る', async () => {
    await restore(db, file(sample()), 'replace');
    const before = await stored();
    await putLog(db, log('new', 't1', '2026-12-28'));
    expect(await stored()).not.toEqual(before);
    await deleteLog(db, 'new');
    expect(await stored()).toEqual(before);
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
  it('編集で前回の日付を、ひとつ前の記録より前にはできない', async () => {
    await createTask(db, task('t'), log('a', 't', '2026-12-01'));
    await putLog(db, log('b', 't', '2026-12-20'));
    await expect(updateTask(db, task('t', { name: '変更' }), '2026-12-01')).rejects.toThrow('ひとつ前の記録');
    expect((await stored()).tasks[0]!.name).toBe('作業t');
    await updateTask(db, task('t', { name: '変更' }), '2026-12-10');
    expect((await stored()).logs.map((l) => l.doneOn)).toEqual(['2026-12-01', '2026-12-10']);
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
    const empty = { purchases: [], tasks: [], logs: [] };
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
    expect(additions(before, sample())).toEqual({ purchases: [], tasks: [], logs: [] });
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
    ['周期0', (r) => (r.data.tasks[0].cycle.n = 0)],
    ['重複した番号', (r) => r.data.purchases.push(r.data.purchases[0])],
    ['対象のない記録', (r) => (r.data.logs[0].taskId = 'nobody')],
    ['記録のない作業', (r) => r.data.logs.pop()],
    ['ひも付け先がない', (r) => (r.data.tasks[0].purchaseId = 'nobody')],
    ['一覧がない', (r) => delete r.data.logs],
  ])('%s を断る', (_name, edit) => expect(bad(edit)).toThrow('正しくありません'));
});
