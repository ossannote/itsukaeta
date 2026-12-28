import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse, serialize } from '../src/lib/backup';
import { addDays, isDay } from '../src/lib/date';
import { createTask, loadAll, openStore, savePurchase } from '../src/lib/db';
import { remainingText, remaining, soon } from '../src/lib/model';
import { addSample, isSample, removeSample, sampleData } from '../src/lib/sample';
import { jpeg, log, photo, purchase, task } from './fixtures';

describe('サンプル', () => {
  it('2年間のどの日に入れても、過ぎた作業・今日・先の期限・周期なしがそろい、形式も正しい', () => {
    for (let day = '2027-01-01'; day < '2029-01-01'; day = addDays(day, 1)) {
      const data = sampleData(day, 1);
      const { due, free } = soon(data, day);
      expect(due.slice(0, 2).map((r) => remainingText(remaining(r.due, day))), day).toEqual(['3日過ぎています', '今日']);
      expect(due).toHaveLength(5);
      expect(free).toHaveLength(1);
      expect(data.logs.every((l) => isDay(l.doneOn) && l.doneOn <= day)).toBe(true);
      expect(parse(serialize(data)).data).toEqual(data);
    }
  });
  it('消しても、自分の記録は残る', async () => {
    const db = await openStore('itsukaeta-sample');
    await savePurchase(db, purchase('mine'));
    const record = photo('sample-photo', 'sample-purifier');
    const add = () => addSample(db, sampleData('2026-12-28', 1), { record, image: jpeg(5000, 1) });
    await add();
    await add();
    await createTask(db, task('my', { purchaseId: 'sample-purifier' }), log('l', 'my', '2026-12-01'));
    expect((await loadAll(db)).purchases.filter(isSample)).toHaveLength(3);
    await removeSample(db);
    const { lastBackupOn: _none, ...rest } = await loadAll(db);
    expect(rest).toEqual({ purchases: [purchase('mine')], tasks: [task('my')], logs: [log('l', 'my', '2026-12-01')], photos: [] });
    expect(await db.count('images')).toBe(0);
  });
});

it('README のライブラリ一覧が package.json と一致する', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const readme = readFileSync('README.md', 'utf8');
  for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    const { license } = JSON.parse(readFileSync(`node_modules/${name}/package.json`, 'utf8'));
    expect(readme).toContain(`| ${name} | ${version} | ${license} |`);
  }
});
