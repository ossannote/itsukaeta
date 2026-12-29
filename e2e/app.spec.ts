import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { serialize } from '../src/lib/backup';
import { sample } from '../tests/fixtures';

// 日本時間では 12/28 の朝、ロサンゼルスでは 12/27 の夕方
const NOW = new Date('2026-12-28T00:30:00Z');

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  (page as any).errors = errors;
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
});
test.afterEach(({ page }) => expect((page as any).errors).toEqual([]));

const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click();
const row = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

async function addTask(page: Page, name: string, lastOn: string, unit: string, n?: string) {
  await nav(page, '登録');
  await page.getByRole('radio', { name: 'くり返すこと', exact: true }).check();
  await page.getByLabel('名前').fill(name);
  await page.getByLabel('前回の日付').fill(lastOn);
  await page.getByRole('radio', { name: unit, exact: true }).check();
  if (n) await page.getByLabel(/^何/).fill(n);
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
}
async function load(page: Page, text: string) {
  if (!page.url().endsWith('#/settings')) await nav(page, '設定');
  await page.getByLabel('読み込むファイル').setInputFiles({ name: 'itsukaeta-2026-12-28.json', mimeType: 'application/json', buffer: Buffer.from(text) });
}

test('買ったものを登録、編集、削除する', async ({ page }) => {
  await nav(page, '登録');
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('名前を入れてください。')).toBeVisible();
  await page.getByLabel('名前').fill('炊飯器');
  await page.getByLabel('購入日').fill('2026-01-20');
  await page.getByLabel('年', { exact: true }).fill('１');
  await expect(page.getByText('保証は 2027年1月19日 まで')).toBeVisible();
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('あと22日')).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await nav(page, 'そろそろ');
  await expect(row(page, '炊飯器の保証')).toContainText('あと22日');

  await row(page, '炊飯器の保証').getByRole('link').click();
  await page.getByRole('button', { name: '編集' }).click();
  await page.getByLabel('型番').fill('RC-100X');
  await page.getByRole('radio', { name: '期限日', exact: true }).check();
  await page.getByLabel('保証の最終日').fill('2026-12-27');
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('終了しています')).toBeVisible();
  await expect(page.getByText('RC-100X')).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await nav(page, 'そろそろ');
  await expect(page.getByText('期限のあるものはありません。')).toBeVisible();
  await nav(page, '買ったもの');
  await expect(page.getByRole('heading', { name: '保証が切れたもの' })).toBeVisible();

  await row(page, '炊飯器').getByRole('link').click();
  await page.getByRole('button', { name: '編集' }).click();
  await page.getByRole('button', { name: '削除する' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除する' }).click();
  await expect(page.getByText('0件')).toBeVisible();
});

test('「今日やった」を1タップで記録し、取り消せる', async ({ page }) => {
  await addTask(page, 'フィルター掃除', '2026-12-11', '週', '2');
  await nav(page, 'そろそろ');
  await expect(row(page, 'フィルター掃除')).toContainText('3日過ぎています');
  await page.getByRole('button', { name: 'フィルター掃除を今日やった' }).click();
  await expect(row(page, 'フィルター掃除')).toContainText('あと14日');
  await page.getByRole('button', { name: '取り消す' }).click();
  await expect(row(page, 'フィルター掃除')).toContainText('3日過ぎています');

  await page.getByRole('button', { name: 'フィルター掃除を今日やった' }).click();
  await page.getByRole('button', { name: '別の日付にする' }).click();
  await page.getByRole('dialog').getByLabel('日付').fill('2026-12-29');
  await page.getByRole('button', { name: '記録する' }).click();
  await expect(page.getByText('未来の日付は記録できません。')).toBeVisible();
  await page.getByRole('dialog').getByLabel('日付').fill('2026-12-26');
  await page.getByRole('button', { name: '記録する' }).click();
  await expect(row(page, 'フィルター掃除')).toContainText('あと12日');
});

test('周期なしは別枠に出る', async ({ page }) => {
  await addTask(page, '除草剤', '2026-09-24', 'なし');
  await nav(page, 'そろそろ');
  await expect(page.getByRole('heading', { name: '周期なし' })).toBeVisible();
  await expect(row(page, '除草剤')).toContainText('前回から95日');
});

test('入力の途中で戻るときは確かめる', async ({ page }) => {
  await nav(page, '登録');
  await page.getByLabel('名前').fill('途中');
  await page.getByRole('button', { name: '戻る' }).click();
  await page.getByRole('button', { name: '入力を続ける' }).click();
  await expect(page.getByLabel('名前')).toHaveValue('途中');
  await page.getByRole('button', { name: '戻る' }).click();
  await page.getByRole('button', { name: '保存せず戻る' }).click();
  await expect(page.getByRole('heading', { name: 'いつかえた' })).toBeVisible();
});

test('入力の途中では、ブラウザの「戻る」でも確かめる', async ({ page }) => {
  await nav(page, '買ったもの');
  await nav(page, '登録');
  await page.getByLabel('名前').fill('途中');
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => history.back());
    await page.getByRole('button', { name: '入力を続ける' }).click();
    await expect(page).toHaveURL(/#\/add$/);
    await expect(page.getByLabel('名前')).toHaveValue('途中');
  }
  await page.evaluate(() => history.back());
  await page.getByRole('button', { name: '保存せず戻る' }).click();
  await expect(page.getByRole('heading', { name: '買ったもの' })).toBeVisible();
  // 何も入力していなければ、そのまま戻る
  await nav(page, '登録');
  await page.evaluate(() => history.back());
  await expect(page.getByRole('heading', { name: '買ったもの' })).toBeVisible();
  // 保存では止まらない
  await nav(page, '登録');
  await page.getByLabel('名前').fill('ポット');
  await page.getByRole('button', { name: '保存する' }).click();
  await page.getByRole('button', { name: '編集' }).click();
  await page.getByLabel('名前').fill('電気ポット');
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByRole('heading', { name: '電気ポット' })).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByRole('heading', { name: '買ったもの' })).toBeVisible();
});

test('登録の種類を切り替えても入力が残る', async ({ page }) => {
  const kind = (name: string) => page.getByRole('radio', { name, exact: true }).check();
  await nav(page, '登録');
  await page.getByLabel('名前').fill('冷蔵庫');
  await page.getByLabel('年', { exact: true }).fill('5');
  await kind('くり返すこと');
  await expect(page.getByLabel('名前')).toHaveValue('冷蔵庫');
  await page.getByLabel('名前').fill('製氷機の掃除');
  await page.getByLabel('何か月ごと').fill('3');
  await kind('買ったもの');
  await expect(page.getByLabel('名前')).toHaveValue('製氷機の掃除');
  await expect(page.getByLabel('年', { exact: true })).toHaveValue('5');
  await kind('くり返すこと');
  await expect(page.getByLabel('何か月ごと')).toHaveValue('3');
  // 見えていないほうにだけ入力が残っていても、戻るときに確かめる
  await page.getByLabel('何か月ごと').fill('1');
  await page.getByLabel('名前').fill('');
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '入力を続ける' }).click();
  await page.getByLabel('名前').fill('製氷機の掃除');
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('1か月ごと')).toBeVisible();
});

test('詳細から戻ると、一覧の元の位置に戻る', async ({ page }) => {
  const data = sample();
  const base = data.purchases[0]!;
  data.purchases.push(...Array.from({ length: 30 }, (_, i) => ({ ...base, id: `many${i}`, name: `家電${i}` })));
  await load(page, serialize(data));
  await page.getByRole('button', { name: '追加する' }).click();
  await nav(page, '買ったもの');
  const y = () => page.evaluate(() => Math.round(scrollY));
  await expect(row(page, '家電29')).toBeAttached();
  await page.evaluate(() => scrollTo(0, 1200));
  // 押す操作で画面が動かないよう、いま見えている行を押す
  await page.evaluate(() => (document.elementFromPoint(150, 300)!.closest('a') as HTMLElement).click());
  await expect(page.getByRole('button', { name: '編集' })).toBeVisible();
  expect(await y()).toBe(0);
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(row(page, '家電29')).toBeAttached();
  await expect.poll(y).toBe(1200);
  // タブで移ったときは先頭から
  await nav(page, 'そろそろ');
  await expect.poll(y).toBe(0);
});

test('遠い期限は畳み、開いたまま詳細から戻れる', async ({ page }) => {
  await addTask(page, '浄水カートリッジ', '2026-11-07', '日', '90');
  await nav(page, 'そろそろ');
  // 近いものがなければ、初めから開いている
  await expect(page.getByText('30日以内に期限が来るものはありません。')).toBeVisible();
  await expect(row(page, '浄水カートリッジ')).toContainText('あと39日');
  await addTask(page, '歯ブラシ', '2026-11-28', '日', '30');
  await addTask(page, '電池', '2026-12-01', '日', '10');
  await nav(page, 'そろそろ');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['過ぎているもの', '30日以内', 'それ以降']);
  await expect(row(page, '浄水カートリッジ')).toHaveCount(0);
  await page.getByRole('button', { name: 'それ以降の1件を表示' }).click();
  await row(page, '浄水カートリッジ').getByRole('link').click();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(row(page, '浄水カートリッジ')).toBeVisible();
  await page.getByRole('button', { name: 'それ以降をたたむ' }).click();
  await expect(row(page, '浄水カートリッジ')).toHaveCount(0);
});

test('くり返すことも検索し、その場で記録できる', async ({ page }) => {
  await addTask(page, '歯ブラシ', '2026-11-28', '日', '30');
  await nav(page, '買ったもの');
  await expect(row(page, '歯ブラシ')).toHaveCount(0);
  await page.getByLabel(/さがす/).fill('はぶらし');
  await expect(page.getByText('見つかりませんでした。')).toBeVisible();
  await page.getByLabel(/さがす/).fill('ぶらし');
  await expect(page.getByText('1件見つかりました。')).toBeVisible();
  await page.getByRole('button', { name: '歯ブラシを今日やった' }).click();
  await expect(row(page, '歯ブラシ')).toContainText('あと30日');
});

test('交換品と在庫を記録し、「今日やった」で1つ減り、取り消すと戻る', async ({ page }) => {
  await addTask(page, '浄水カートリッジ', '2026-09-20', '日', '90');
  await nav(page, 'そろそろ');
  await row(page, '浄水カートリッジ').getByRole('link').click();
  await page.getByRole('button', { name: '編集' }).click();
  await page.getByText('交換品（なくても可）').click();
  await page.getByLabel('品番・商品名').fill('SW-3');
  await page.getByLabel('購入先のURL').fill('javascript:alert(1)');
  await page.getByLabel('在庫の数').fill('x');
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('http または https で始まるURLを入れてください。')).toBeVisible();
  await expect(page.getByText('0〜9999の数字を入れてください。')).toBeVisible();
  await page.getByLabel('購入先のURL').fill('example.com/sw3');
  await page.getByLabel('在庫の数').fill('１');
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByRole('link', { name: '購入先を開く' })).toHaveAttribute('href', 'https://example.com/sw3');
  await expect(page.getByText('残り1個')).toBeVisible();
  await page.getByRole('button', { name: '在庫を1つ増やす' }).click();
  await expect(page.getByText('残り2個')).toBeVisible();
  await page.getByRole('button', { name: '在庫を1つ減らす' }).click();
  await expect(page.getByText('残り1個')).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();

  await expect(row(page, '浄水カートリッジ')).toContainText('在庫1個');
  await page.getByRole('button', { name: '浄水カートリッジを今日やった' }).click();
  await expect(page.getByText('在庫がなくなりました。')).toBeVisible();
  await expect(row(page, '浄水カートリッジ')).toContainText('在庫なし');
  // 日付を直してから取り消しても、在庫は1つだけ戻る
  await page.getByRole('button', { name: '別の日付にする' }).click();
  await page.getByRole('dialog').getByLabel('日付').fill('2026-12-27');
  await page.getByRole('button', { name: '記録する' }).click();
  await expect(page.getByText('12/27で記録しました。')).toBeVisible();
  await expect(row(page, '浄水カートリッジ')).toContainText('在庫なし');
  await page.getByRole('button', { name: '取り消す' }).click();
  await expect(row(page, '浄水カートリッジ')).toContainText('在庫1個');
  await nav(page, '買ったもの');
  await page.getByLabel(/さがす/).fill('sw3');
  await expect(row(page, '浄水カートリッジ')).toBeVisible();
});

test('次の予定だけを延期し、記録すると元の周期に戻る', async ({ page }) => {
  await addTask(page, '歯ブラシ', '2026-11-25', '日', '30');
  await nav(page, 'そろそろ');
  await expect(row(page, '歯ブラシ')).toContainText('3日過ぎています');
  await row(page, '歯ブラシ').getByRole('link').click();
  await page.getByRole('button', { name: '今回は延期する' }).click();
  const day = page.getByRole('dialog').getByLabel('次の予定日');
  await expect(day).toHaveValue('2027-01-04');
  await day.fill('2026-12-28');
  await page.getByRole('button', { name: '延期する', exact: true }).click();
  await expect(page.getByText('今日より後の日付にしてください。')).toBeVisible();
  await page.getByRole('button', { name: '1週間のばす' }).click();
  await page.getByRole('button', { name: '延期する', exact: true }).click();
  await expect(page.getByText('次の予定を2027/1/4に延期しました。')).toBeVisible();
  await expect(page.getByText('延期中（もとの予定は12/25）')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.getByText('次は 2027年1月4日')).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  // もう一度のばすと、いまの予定から数える
  await page.getByRole('button', { name: '延期の日付を変える' }).click();
  await expect(day).toHaveValue('2027-01-11');
  await page.getByRole('button', { name: 'やめる', exact: true }).click();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(row(page, '歯ブラシ')).toContainText('2027/1/4に延期');
  await page.getByRole('button', { name: '歯ブラシを今日やった' }).click();
  await expect(row(page, '歯ブラシ')).toContainText('あと30日');
  await page.getByRole('button', { name: '取り消す' }).click();
  await expect(row(page, '歯ブラシ')).toContainText('あと7日');
  await row(page, '歯ブラシ').getByRole('link').click();
  await page.getByRole('button', { name: '延期をやめる' }).click();
  await expect(page.getByText('3日過ぎています')).toBeVisible();
});

test('作業を編集しても、履歴は変わらない', async ({ page }) => {
  await addTask(page, '浄水カートリッジ', '2026-11-07', '日', '90');
  await nav(page, 'そろそろ');
  await row(page, '浄水カートリッジ').getByRole('link').click();
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.getByLabel('前回の日付')).toHaveCount(0);
  await page.getByLabel('何日ごと').fill('60');
  await expect(page.getByText('次は 2027年1月6日')).toBeVisible();
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByText('60日ごと')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveText(/2026\/11\/07最初の記録/);
});

test('読み込み、書き出し、置き換えで内容が一致する', async ({ page }) => {
  await load(page, '{"app":"itsukaeta","format":99}');
  await expect(page.getByText('新しい版のアプリで書き出されたファイルです')).toBeVisible();

  await load(page, serialize(sample()));
  await expect(page.getByRole('row', { name: /記録/ })).toContainText('5件');
  await page.getByRole('button', { name: '追加する' }).click();
  await expect(page.getByText('買ったもの3件、くり返すこと4件、記録5件、写真0件を追加しました。')).toBeVisible();

  await nav(page, '設定');
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '書き出す', exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('itsukaeta-2026-12-28.json');
  const text = readFileSync(await saved.path(), 'utf8');
  expect(JSON.parse(text).data).toEqual(sample());
  await expect(page.getByText('（2026年12月28日）')).toBeVisible();

  await load(page, text);
  await page.getByRole('radio', { name: /^置き換え/ }).check();
  await page.getByRole('button', { name: '置き換える' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '置き換える' }).click();
  await expect(page.getByText('に置き換えました。')).toBeVisible();
});

test('描画が遅い端末でも、保存の知らせが移った先に出る', async ({ page }) => {
  await nav(page, '登録');
  await page.getByLabel('名前').fill('ポット');
  // 描画後の処理だけを遅らせ、ほかのタイマーより後になるようにする
  await page.evaluate(() => {
    const later = window.setTimeout.bind(window);
    window.requestAnimationFrame = (f) => later(() => f(performance.now()), 500);
    window.cancelAnimationFrame = (n) => clearTimeout(n);
    window.setTimeout = ((f: () => void, ms = 0) => later(f, ms <= 100 ? 500 : ms)) as typeof window.setTimeout;
  });
  await page.getByRole('button', { name: '保存する' }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByText('保存しました。')).toBeVisible();
  // 次に移ったら片づく
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.getByText('保存しました。')).toBeHidden();
});

/** 架空のレシートを、iPhone の写真と同じ大きさで作る */
async function receipt(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 3024;
    c.height = 4032;
    const g = c.getContext('2d')!;
    g.fillStyle = '#8a8f8c';
    g.fillRect(0, 0, 3024, 4032);
    g.fillStyle = '#f7f7f4';
    g.fillRect(500, 200, 2000, 3600);
    g.fillStyle = '#333';
    g.font = '52px sans-serif';
    for (let i = 0; i < 40; i++) g.fillText(`見本電機 AP-20X 数量${i} ¥${12000 + i}（税込）保証1年`, 620, 330 + i * 86);
    return c.toDataURL('image/jpeg', 0.92);
  });
  return Buffer.from(url.split(',')[1]!, 'base64');
}

test('写真を追加し、写真込みで書き出して読み込む', async ({ page }) => {
  await load(page, serialize(sample()));
  await page.getByRole('button', { name: '追加する' }).click();
  await nav(page, '買ったもの');
  await page.getByLabel(/さがす/).fill('ap20');
  await expect(page.getByText('1件見つかりました。')).toBeVisible();
  await row(page, '空気清浄機').getByRole('link').click();
  await page.getByRole('button', { name: '写真を追加' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('radio', { name: '保証書' }).check();
  await page.getByRole('button', { name: '写真を選ぶ' }).click();
  const buffer = await receipt(page);
  await (await chooser).setFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer },
  ]);
  await expect(page.getByText('写真を2枚保存しました。')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('link', { name: '保証書' }).first().click();
  const img = page.getByRole('img', { name: '保証書の写真' });
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => [e.naturalWidth, e.naturalHeight])).toEqual([1800, 2400]);
  await page.getByRole('radio', { name: 'レシート' }).check();
  await expect(page.getByRole('heading', { name: 'レシート' })).toBeVisible();
  await page.getByRole('button', { name: '拡大' }).click();
  await expect(page.getByRole('button', { name: '全体を表示' })).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await page.getByRole('link', { name: '保証書' }).click();
  await page.getByRole('button', { name: '削除' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '削除する' }).click();
  await expect(page.getByText('1枚', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByLabel(/さがす/)).toHaveValue('ap20');

  await nav(page, '設定');
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '書き出す', exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('itsukaeta-2026-12-28.zip');
  await page.getByLabel('読み込むファイル').setInputFiles(await saved.path());
  await expect(page.getByRole('row', { name: /写真/ })).toContainText('1件');
  await page.getByRole('radio', { name: /^置き換え/ }).check();
  await page.getByRole('button', { name: '置き換える' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '置き換える' }).click();
  await expect(page.getByText('写真1件に置き換えました。')).toBeVisible();
});

test('登録と一緒に写真を付け、保証期間をボタンで選ぶ', async ({ page }) => {
  const pick = async (kind: string, files: { name: string; mimeType: string; buffer: Buffer }[]) => {
    await page.getByRole('button', { name: '写真を追加' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('dialog').getByRole('radio', { name: kind }).check();
    await page.getByRole('button', { name: '写真を選ぶ' }).click();
    await (await chooser).setFiles(files);
  };
  await nav(page, '登録');
  const buffer = await receipt(page);
  const jpg = { name: 'a.jpg', mimeType: 'image/jpeg', buffer };
  await pick('レシート', [jpg, { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('壊れた画像') }]);
  await expect(page.getByText('1枚は追加しました。この画像は読み込めませんでした。')).toBeVisible({ timeout: 15_000 });
  await pick('保証書', [jpg, jpg]);
  await expect(page.getByText('3枚', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: '保証書を外す' }).first().click();
  await page.getByRole('button', { name: '外す', exact: true }).click();
  await expect(page.getByText('2枚', { exact: true })).toBeVisible();

  // 写真だけでも、戻るときに確かめ、種類を切り替えても残る
  await page.getByRole('button', { name: '戻る' }).click();
  await page.getByRole('button', { name: '入力を続ける' }).click();
  await page.getByRole('radio', { name: 'くり返すこと', exact: true }).check();
  await expect(page.getByRole('button', { name: '写真を追加' })).toHaveCount(0);
  await page.getByRole('radio', { name: '買ったもの', exact: true }).check();
  await expect(page.getByText('2枚', { exact: true })).toBeVisible();

  await page.getByLabel('名前').fill('冷蔵庫');
  await page.getByLabel('か月', { exact: true }).fill('6');
  await page.getByRole('button', { name: '5年', exact: true }).click();
  await expect(page.getByLabel('年', { exact: true })).toHaveValue('5');
  await expect(page.getByLabel('か月', { exact: true })).toHaveValue('');
  await expect(page.getByRole('button', { name: '5年', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('保証は 2031年12月27日 まで')).toBeVisible();
  await page.getByRole('button', { name: '保存する' }).click();
  await expect(page.getByRole('heading', { name: '冷蔵庫' })).toBeVisible();
  await expect(page.getByText('2枚', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: '保証書' }).click();
  const img = page.getByRole('img', { name: '保証書の写真' });
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBe(1800);
  // 編集画面には写真の欄を出さない（詳細で足せる）
  await page.getByRole('button', { name: '戻る' }).click();
  await page.getByRole('button', { name: '編集' }).click();
  await expect(page.getByRole('button', { name: '写真を追加' })).toHaveCount(0);
});

test('共有画面を開けなかったら、もう一度押してもらう', async ({ page }) => {
  await load(page, serialize(sample()));
  await page.getByRole('button', { name: '追加する' }).click();
  await nav(page, '設定');
  await page.evaluate(() => {
    let n = 0;
    const share = async () => {
      if (!n++) throw new DOMException('', 'NotAllowedError');
    };
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', { value: share });
  });
  await page.getByRole('button', { name: '書き出す', exact: true }).click();
  await expect(page.getByText('まだ書き出していません')).toBeVisible();
  await page.getByRole('button', { name: '保存先を選ぶ' }).click();
  await expect(page.getByText('（2026年12月28日）')).toBeVisible();
});

test('履歴の日付を直し、消す', async ({ page }) => {
  await load(page, serialize(sample()));
  await page.getByRole('button', { name: '追加する' }).click();
  await row(page, '作業t1').getByRole('link').click();
  await expect(page.getByText('17日（記録2件から）')).toBeVisible();
  await page.getByRole('button', { name: '2026年11月24日の記録を直す' }).click();
  await page.getByRole('dialog').getByLabel('日付').fill('2026-12-01');
  await page.getByRole('button', { name: '直す', exact: true }).click();
  await expect(page.getByText('10日（記録2件から）')).toBeVisible();
  await page.getByRole('button', { name: '2026年12月1日の記録を直す' }).click();
  await page.getByRole('button', { name: 'この記録を消す' }).click();
  await expect(page.getByText('記録が2件になると出ます')).toBeVisible();
});

test('サンプルを入れて試し、まとめて消す', async ({ page }) => {
  await page.getByRole('button', { name: 'サンプルで試す' }).click();
  await expect(row(page, 'フィルター掃除')).toContainText('3日過ぎています');
  await expect(row(page, '歯ブラシ')).toContainText('今日');
  await page.getByRole('link', { name: '設定で消す' }).click();
  await page.getByRole('button', { name: 'サンプルを消す' }).click();
  await expect(page.getByRole('navigation').getByRole('link', { name: '設定' })).toHaveAttribute('aria-current', 'page');
  await nav(page, 'そろそろ');
  await expect(page.getByText('まだ登録がありません。')).toBeVisible();
});

test('カレンダー用のファイルを、1件とまとめての両方で書き出す', async ({ page }) => {
  await page.getByRole('button', { name: 'サンプルで試す' }).click();
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  const save = async (button: string) => {
    await page.getByRole('button', { name: button }).click();
    await page.getByRole('radio', { name: '前日' }).check();
    const download = page.waitForEvent('download');
    await page.getByRole('dialog').getByRole('button', { name: '書き出す' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('itsukaeta-calendar-2026-12-28.ics');
    return readFileSync(await file.path(), 'utf8');
  };
  await row(page, 'フィルター掃除').getByRole('link').click();
  const one = await save('次の予定をカレンダー用に書き出す');
  expect(one.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  expect(one).toContain('DTSTART;VALUE=DATE:20261228');
  await page.getByRole('button', { name: '戻る' }).click();
  await nav(page, '設定');
  const all = await save('カレンダー用に書き出す');
  expect(all.match(/BEGIN:VEVENT/g)).toHaveLength(5);
  expect(all.match(/TRIGGER:-PT15H/g)).toHaveLength(5);
});

test('オフラインで開け、他アプリのキャッシュを消さない', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright の WebKit はオフラインの再読み込みを再現できない');
  await page.evaluate(async () => {
    await caches.open('workbox-precache-v2-http://localhost:4173/mf-csv-viewer/');
    await caches.open('itsukaeta-preview-old');
    await navigator.serviceWorker.ready;
  });
  const reg = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(new URL(reg).pathname).toBe('/itsukaeta/');
  await addTask(page, '歯ブラシ', '2026-11-28', '月', '1');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto('./');
  await expect(row(page, '歯ブラシ')).toContainText('今日');
  const names = await page.evaluate(() => caches.keys());
  expect(names).toContain('workbox-precache-v2-http://localhost:4173/mf-csv-viewer/');
  expect(names).toContain('itsukaeta-preview-old');
  expect(names.filter((n) => n.startsWith('itsukaeta-app-'))).toHaveLength(1);
});

test('外部に通信せず、押す部分と文字の大きさを守る', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && !u.pathname.startsWith('/itsukaeta/')) outside.push(r.url());
  });
  await load(page, serialize(sample()));
  await page.getByRole('button', { name: '追加する' }).click();
  for (const path of ['', 'things', 'add', 'add/task', 'settings', 'purchase/p1', 'purchase/p1/edit', 'task/t1', 'licenses']) {
    await page.goto(`./#/${path}`);
    await page.waitForTimeout(100);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push('横にはみ出しています');
      for (const el of document.querySelectorAll<HTMLElement>('button, a, summary, select, .segments label, .choices label')) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.height < 44 || r.width < 44)) out.push(`小さい ${el.textContent} ${r.width}x${r.height}`);
      }
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
        if (own && parseFloat(getComputedStyle(el).fontSize) < 13) out.push(`文字が小さい ${el.textContent}`);
      }
      return out;
    });
    expect(bad, path).toEqual([]);
  }
  expect(outside).toEqual([]);
});

test('今日の件数と残り具合を出し、種類で絞り込む', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'いつかえた' })).toBeVisible();
  await page.getByRole('button', { name: 'サンプルで試す' }).click();
  await expect(page.getByRole('heading', { name: '今日は2件あります' })).toBeVisible();
  await expect(page.getByText('次は1/19の炊飯器')).toBeVisible();
  await expect(page.getByRole('img', { name: /残り具合：フィルター掃除 3日過ぎています、歯ブラシ 今日、炊飯器の保証 あと22日/ })).toBeVisible();

  const pick = (name: string) => page.getByRole('group', { name: '絞り込み' }).getByRole('button', { name });
  await expect(pick('すべて')).toHaveAttribute('aria-pressed', 'true');
  await pick('保証').click();
  await expect(page.getByRole('listitem')).toHaveText([/^炊飯器の保証/]);
  await pick('周期なし').click();
  await expect(page.getByRole('listitem')).toHaveText([/^除草剤/]);
  // 詳細から戻っても、同じ絞り込みのまま
  await row(page, '除草剤').getByRole('link').click();
  await expect(page.getByRole('heading', { name: 'やった間隔' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: '今日、前回から95日' })).toBeVisible();
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page.getByRole('listitem')).toHaveText([/^除草剤/]);
  await pick('交換・掃除').click();
  await expect(page.getByRole('listitem')).toHaveText([/^フィルター掃除/, /^歯ブラシ/]);
  await page.getByRole('button', { name: 'フィルター掃除を今日やった' }).click();
  await expect(page.getByRole('button', { name: 'フィルター掃除は今日記録済み' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: '今日は1件あります' })).toBeVisible();
});

test('該当のない種類は、絞り込みに出さない', async ({ page }) => {
  await addTask(page, '歯ブラシ', '2026-12-28', '日', '30');
  await expect(page.getByRole('heading', { name: '今日はありません' })).toBeVisible();
  await expect(page.getByRole('group', { name: '絞り込み' }).getByRole('button')).toHaveText(['すべて', '交換・掃除']);
});

test('幅320pxで文字を大きくしても、横にはみ出さない', async ({ page }) => {
  const data = sample();
  data.purchases[0]!.name = '寝室の空気清浄機（加湿つき）'.repeat(3);
  data.tasks[0]!.name = 'フィルターの掃除とプレフィルターの水洗い'.repeat(3);
  await load(page, serialize(data));
  await page.getByRole('button', { name: '追加する' }).click();
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['', 'things', 'add', 'add/task', 'settings', 'purchase/p1', 'purchase/p1/edit', 'task/t1', 'task/t3', 'task/t1/edit', 'licenses']) {
    await page.goto(`./#/${path}`);
    await page.waitForTimeout(50);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      const check = (when: string) => {
        if (document.documentElement.scrollWidth > innerWidth) out.push(`${when}：横にはみ出しています`);
        for (const el of document.querySelectorAll<HTMLElement>('button, .btn, .card, .hero, .stats > div, .row-text, .segments span')) {
          if (el.scrollWidth > el.clientWidth + 1 && !el.closest('.sr')) out.push(`${when}：切れています ${el.className} ${el.textContent!.slice(0, 20)}`);
        }
      };
      check('ふつう');
      const sizes = [...document.querySelectorAll<HTMLElement>('body *')].map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const);
      for (const [el, size] of sizes) el.style.fontSize = `${size * 1.3}px`;
      check('1.3倍');
      return out;
    });
    expect(bad, path).toEqual([]);
  }
});
