import { useEffect, useRef, useState } from 'preact/hooks';
import { libraries, own } from 'virtual:licenses';
import { useApp } from '../context';
import { additions, exportFile, parseFile, restore } from '../lib/backup';
import { daysBetween, formatLong, today } from '../lib/date';
import { setLastBackup } from '../lib/db';
import { UserError } from '../lib/errors';
import { isTouch, needsHomeScreen } from '../lib/platform';
import { go, replace } from '../lib/router';
import { messageOf } from '../lib/store';
import { Dialog, KV, Nav, Plate, Section, TopBar } from '../ui';
import { backupAge, HomeScreenNote } from './soon';

const SOURCE = 'https://github.com/ossannote/itsukaeta';

type HandOver = 'done' | 'cancelled' | 'ask';

/**
 * ファイルを渡す。iPhone では共有画面、それ以外はダウンロード。
 * 写真が多くて準備に時間がかかると、iPhone は共有画面を開かせてくれない。
 * そのときは 'ask' を返し、もう一度ボタンを押してもらう。
 */
async function handOver(file: File): Promise<HandOver> {
  if (isTouch() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'done';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      if (e instanceof DOMException && e.name === 'NotAllowedError') return 'ask';
      // 共有できない環境では、下のダウンロードに切り替える
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'done';
}

function sizeText(bytes: number): string {
  if (!bytes) return '';
  return bytes < 1e6 ? `${Math.ceil(bytes / 1e3)}KB` : `${(bytes / 1e6).toFixed(1)}MB`;
}

export function SettingsScreen() {
  const { data, store, notify, setPending } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [ready, setReady] = useState<File | null>(null);
  const [working, setWorking] = useState('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => {});
  }, [data]);

  async function save(prepared?: File) {
    if (busy.current) return;
    busy.current = true;
    if (!prepared) setWorking('書き出すファイルを作っています…');
    try {
      const file = prepared ?? (await exportFile(store.db));
      const result = await handOver(file);
      setReady(result === 'ask' ? file : null);
      if (result === 'done') {
        await store.run((db) => setLastBackup(db, today()));
        notify('書き出しました。ファイルが保存されたことを確かめてください。');
      }
    } catch (e) {
      console.error(e);
      setReady(null);
      notify('書き出せませんでした。もう一度お試しください。');
    } finally {
      busy.current = false;
      setWorking('');
    }
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setWorking('ファイルを確かめています…');
    try {
      setPending({ fileName: file.name, backup: parseFile(new Uint8Array(await file.arrayBuffer())) });
      go('import');
    } catch (e) {
      notify(e instanceof UserError ? e.message : 'ファイルを読めませんでした。');
    } finally {
      setWorking('');
    }
  }

  const age = backupAge(data);
  const size = sizeText(data.photos.reduce((n, p) => n + p.bytes, 0));
  const last = data.lastBackupOn;
  const n = last ? daysBetween(last, data.now) : 0;
  return (
    <>
      <main class="page">
        <Plate title="設定" sub="データの控えとアプリの情報" />
        <Section title="バックアップ">
          <KV
            rows={[
              [
                '最終',
                <>
                  {last ? (
                    <>
                      <strong>{n > 0 ? `${n}日前` : '今日'}</strong>（{formatLong(last)}）
                    </>
                  ) : (
                    'まだ書き出していません'
                  )}
                  {age !== null && <span class="hint block">30日以上たっています。書き出しをおすすめします。</span>}
                </>,
              ],
              ['件数', `買ったもの${data.purchases.length}、くり返すこと${data.tasks.length}、記録${data.logs.length}、写真${data.photos.length}${size ? `（約${size}）` : ''}`],
            ]}
          />
          <div class="pair gap">
            <button class="btn fill" type="button" disabled={!!working} onClick={() => void save()}>
              書き出す
            </button>
            <button class="btn" type="button" disabled={!!working} onClick={() => input.current!.click()}>
              読み込む
            </button>
          </div>
          <input
            ref={input}
            type="file"
            accept=".json,.zip,application/json,application/zip"
            hidden
            aria-label="読み込むファイル"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              void choose(file).finally(() => input.current && (input.current.value = ''));
            }}
          />
          <p class="hint gap" role="status">
            {working}
          </p>
          <p class="hint">
            写真があるときは、写真も入ったZIPファイルになります。データはこの端末の中だけにあります。Safariの「履歴とWebサイトデータを消去」や端末の故障、アプリの削除で消えることがあります。書き出したファイルを別の場所に残してください。
          </p>
          {needsHomeScreen() && <HomeScreenNote />}
        </Section>
        <Section title="アプリの情報">
          <KV
            rows={[
              ['保存状態', persisted === null ? '確認できません' : persisted ? '消されにくい保存：許可済み' : '通常の保存（空き容量が少ないと消えることがあります）'],
              ['版', `${__VERSION__}${__PREVIEW__ ? '（確認用）' : ''}`],
              [
                'ソース',
                <a class="tap" href={SOURCE} target="_blank" rel="noopener noreferrer">
                  GitHubで見る
                </a>,
              ],
              [
                'ライセンス',
                <a class="tap" href="#/licenses" onClick={(e) => (e.preventDefault(), go('licenses'))}>
                  MIT・使用ライブラリ
                </a>,
              ],
            ]}
          />
        </Section>
      </main>
      <Nav current="settings" />
      {ready && (
        <Dialog title="書き出す準備ができました" ok="保存先を選ぶ" onOk={() => void save(ready)} onCancel={() => setReady(null)}>
          <p>
            {ready.name}（約{sizeText(ready.size)}）
          </p>
        </Dialog>
      )}
    </>
  );
}

export function ImportScreen() {
  const { data, store, notify, pending, setPending } = useApp();
  const [mode, setMode] = useState<'add' | 'replace'>('add');
  const [ask, setAsk] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    if (!pending) replace('settings');
  }, []);
  if (!pending) return null;
  const { backup, fileName } = pending;
  const add = additions(data, backup.data);
  const skipped = {
    purchases: backup.data.purchases.length - add.purchases.length,
    tasks: backup.data.tasks.length - add.tasks.length,
    logs: backup.data.logs.length - add.logs.length,
    photos: backup.data.photos.length - add.photos.length,
  };
  const count = [
    ['買ったもの', 'purchases'],
    ['くり返すこと', 'tasks'],
    ['記録', 'logs'],
    ['写真', 'photos'],
  ] as const;

  async function run() {
    if (busy.current) return;
    busy.current = true;
    try {
      const done = await store.run((db) => restore(db, backup, mode));
      const text = count.map(([label, key]) => `${label}${done[key].length}件`).join('、');
      notify(mode === 'add' ? `${text}を追加しました。` : `${text}に置き換えました。`);
      setPending(null);
      replace('');
    } catch (e) {
      console.error(e);
      notify(`${messageOf(e)}いまのデータは変わっていません。`);
    } finally {
      busy.current = false;
    }
  }
  return (
    <>
      <main class="page">
        <TopBar title="読み込みの確認" />
        <KV
          rows={[
            ['ファイル', <span class="memo">{fileName}</span>],
            ['書き出し日', formatLong(today(new Date(backup.exportedAt)))],
            ['形式', `第${backup.format}版`],
          ]}
        />
        <Section title="件数">
          <table>
            <thead>
              <tr>
                <th scope="col">種類</th>
                <th scope="col">いま</th>
                <th scope="col">ファイル</th>
                <th scope="col">読み込み後</th>
              </tr>
            </thead>
            <tbody>
              {count.map(([label, key]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{data[key].length}件</td>
                  <td>{backup.data[key].length}件</td>
                  <td>{mode === 'add' ? data[key].length + add[key].length : backup.data[key].length}件</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
        <fieldset class="choices">
          <legend>読み込み方</legend>
          <label>
            <input type="radio" name="mode" checked={mode === 'add'} onChange={() => setMode('add')} />
            <span>
              <strong>追加</strong>
              <small>
                いまのデータを残し、ファイルにだけあるものを足します。
                {skipped.purchases + skipped.tasks + skipped.logs + skipped.photos > 0 &&
                  `すでにあるもの（買ったもの${skipped.purchases}件、くり返すこと${skipped.tasks}件、記録${skipped.logs}件、写真${skipped.photos}件）は飛ばします。`}
              </small>
            </span>
          </label>
          <label>
            <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
            <span>
              <strong>置き換え</strong>
              <small>いまのデータをすべて消し、ファイルの内容にします。</small>
            </span>
          </label>
        </fieldset>
        <p class="hint">途中で失敗した場合、いまのデータは変わりません。</p>
      </main>
      <div class="bottom pair">
        <button class="btn" type="button" onClick={() => (setPending(null), replace('settings'))}>
          やめる
        </button>
        <button class="btn fill" type="button" onClick={() => (mode === 'replace' && data.purchases.length + data.tasks.length > 0 ? setAsk(true) : void run())}>
          {mode === 'add' ? '追加する' : '置き換える'}
        </button>
      </div>
      {ask && (
        <Dialog title="置き換えますか？" ok="置き換える" danger onOk={() => (setAsk(false), void run())} onCancel={() => setAsk(false)}>
          <p>
            いまの買ったもの{data.purchases.length}件、くり返すこと{data.tasks.length}件、写真{data.photos.length}件を消して、ファイルの内容にします。
            {data.photos.length > 0 && !backup.data.photos.length && 'このファイルには写真が入っていません。'}
            元に戻せません。
          </p>
        </Dialog>
      )}
    </>
  );
}

export function LicensesScreen() {
  return (
    <main class="page">
      <TopBar title="ライセンス" />
      <Section title="いつかえた">
        <pre>{own}</pre>
      </Section>
      <Section title="使用ライブラリ" count={`${libraries.length}件`}>
        {libraries.map((l) => (
          <details key={l.name}>
            <summary>
              {l.name} {l.version}（{l.license}）
            </summary>
            <pre>{l.text}</pre>
          </details>
        ))}
      </Section>
    </main>
  );
}
