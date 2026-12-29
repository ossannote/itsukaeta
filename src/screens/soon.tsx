import { useApp } from '../context';
import { daysBetween, formatLong, formatShort, weekday } from '../lib/date';
import { BACKUP_NOTICE_DAYS, byDistance, cycleText, logsOf, NEAR_DAYS, remaining, soon, taskDue, type DueRow, type Task } from '../lib/model';
import { needsHomeScreen } from '../lib/platform';
import { go } from '../lib/router';
import { addSample, drawReceipt, hasSample, isSample, SAMPLE_PREFIX, sampleData } from '../lib/sample';
import { shrink } from '../lib/image';
import { messageOf } from '../lib/store';
import { today } from '../lib/date';
import type { ComponentChildren } from 'preact';
import type { Snapshot } from '../lib/store';
import { useRef, useState } from 'preact/hooks';
import { DueCell, Nav, Plate, Row, Section } from '../ui';

/** 最後の書き出しから30日以上（まだなら使い始めから）たっていれば、その日数 */
export function backupAge(data: Snapshot): number | null {
  const items = [...data.purchases, ...data.tasks].filter((x) => !isSample(x));
  if (!items.length) return null;
  const from = data.lastBackupOn ?? today(new Date(items.reduce((t, x) => Math.min(t, x.createdAt), Infinity)));
  const n = daysBetween(from, data.now);
  return n >= BACKUP_NOTICE_DAYS ? n : null;
}

export function DoneButton({ task, lastOn }: { task: Task; lastOn: string }) {
  const { data, doneToday } = useApp();
  const done = lastOn === data.now;
  return (
    <button
      class="btn done"
      type="button"
      disabled={done}
      aria-label={done ? `${task.name}は今日記録済み` : `${task.name}を今日やった`}
      onClick={() => doneToday(task)}
    >
      今日
      <br />
      {done ? '記録済' : 'やった'}
    </button>
  );
}

/** くり返すことの1行。sub を渡さなければ、ひも付けた家電と予定を添える */
export function TaskRow({ task, sub }: { task: Task; sub?: ComponentChildren }) {
  const { data } = useApp();
  const last = logsOf(data.logs, task.id)[0];
  const lastOn = last?.doneOn ?? data.now;
  const next = taskDue(task, last);
  const n = daysBetween(lastOn, data.now);
  const thing = data.purchases.find((p) => p.id === task.purchaseId)?.name;
  return (
    <Row
      href={`task/${task.id}`}
      cell={<DueCell r={next ? remaining(next.due, data.now) : n > 0 ? { lead: '前回から', main: `${n}日`, tail: '' } : { lead: '前回', main: '今日', tail: '' }} />}
      title={task.name}
      sub={
        <>
          {sub ?? (
            <>
              {thing && <span class="line">{thing}</span>}
              <span class="line">
                {next ? `${formatShort(next.due, data.now)}${next.postponed ? 'に延期' : ''}・${cycleText(task.cycle)}` : `前回 ${formatShort(lastOn, data.now)}`}
              </span>
            </>
          )}
          {task.stock !== null && <span class={`line ${task.stock ? '' : 'alert'}`}>{task.stock ? `在庫${task.stock}個` : '在庫なし'}</span>}
        </>
      }
    >
      <DoneButton task={task} lastOn={lastOn} />
    </Row>
  );
}

function DueRows({ rows }: { rows: DueRow[] }) {
  const { data } = useApp();
  return (
    <ul class="rows">
      {rows.map((r) =>
        r.kind === 'warranty' ? (
          <Row
            key={r.key}
            href={`purchase/${r.purchase.id}`}
            cell={<DueCell r={remaining(r.due, data.now)} />}
            title={`${r.purchase.name}の保証`}
            sub={`${formatShort(r.due, data.now)}まで`}
          />
        ) : (
          <TaskRow key={r.key} task={r.task} />
        ),
      )}
    </ul>
  );
}

/** 詳細から戻ったときに同じ開き方で見せるため、画面の外に持つ。null はまだ押していない */
let lastFarOpen: boolean | null = null;

export function SoonScreen() {
  const { data, store, notify } = useApp();
  const busy = useRef(false);

  async function trySample() {
    if (busy.current) return;
    busy.current = true;
    try {
      const createdAt = Date.now();
      const sample = sampleData(data.now, createdAt);
      const first = sample.purchases[0]!;
      const { image, ...size } = await shrink(await drawReceipt(first.purchasedOn));
      const record = { id: `${SAMPLE_PREFIX}photo`, purchaseId: first.id, kind: 'receipt' as const, bytes: image.byteLength, createdAt, ...size };
      await store.run((db) => addSample(db, sample, { record, image }));
    } catch (e) {
      notify(messageOf(e));
    } finally {
      busy.current = false;
    }
  }
  const { due, free } = soon(data, data.now);
  const { over, near, far } = byDistance(due, data.now);
  const [farOpen, setFarOpen] = useState(lastFarOpen);
  // 近いものがなければ、画面が空に見えないよう初めから開いておく
  const open = farOpen ?? !(over.length + near.length);
  const age = backupAge(data);
  const none = !data.purchases.length && !data.tasks.length;

  return (
    <>
      <main class="page">
        <Plate title="いつかえた" sub="家電の保証と交換日の記録">
          <small>{data.now.slice(0, 4)}年</small>
          <strong>
            {formatLong(data.now).slice(5)}({weekday(data.now)})
          </strong>
        </Plate>

        {none && (
          <div class="empty">
            <p>まだ登録がありません。家電の保証期限や、歯ブラシ・電池などの交換日を登録すると、期限の近い順に並びます。</p>
            {needsHomeScreen() && <HomeScreenNote />}
            <button class="btn fill wide" type="button" onClick={() => go('add')}>
              登録する
            </button>
            <button class="btn wide" type="button" onClick={() => void trySample()}>
              サンプルで試す
            </button>
          </div>
        )}

        {hasSample(data) && (
          <p class="note">
            サンプル（架空のデータ）が入っています。
            <a href="#/settings" onClick={(e) => (e.preventDefault(), go('settings'))}>
              設定で消す
            </a>
          </p>
        )}

        {!none && !due.length && (
          <Section title="期限の近い順" count="0件">
            <p class="none">期限のあるものはありません。</p>
          </Section>
        )}
        {over.length > 0 && (
          <Section title="過ぎているもの" count={`${over.length}件`}>
            <DueRows rows={over} />
          </Section>
        )}
        {(near.length > 0 || (far.length > 0 && !over.length)) && (
          <Section title={`${NEAR_DAYS}日以内`} count={`${near.length}件`}>
            {near.length ? <DueRows rows={near} /> : <p class="none">{NEAR_DAYS}日以内に期限が来るものはありません。</p>}
          </Section>
        )}
        {far.length > 0 && (
          <Section title="それ以降" count={`${far.length}件`}>
            {open && <DueRows rows={far} />}
            <button class={`btn wide ${open ? 'gap' : ''}`} type="button" aria-expanded={open} onClick={() => setFarOpen((lastFarOpen = !open))}>
              {open ? 'それ以降をたたむ' : `それ以降の${far.length}件を表示`}
            </button>
          </Section>
        )}

        {free.length > 0 && (
          <Section title="周期なし" count={`${free.length}件`}>
            <ul class="rows">
              {free.map(({ task }) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </ul>
          </Section>
        )}

        {age !== null && (
          <p class="note">
            {data.lastBackupOn ? `最後の書き出しから${age}日たっています。` : `まだ書き出していません（使い始めて${age}日）。`}
            <a href="#/settings" onClick={(e) => (e.preventDefault(), go('settings'))}>
              設定で書き出す
            </a>
          </p>
        )}
      </main>
      <Nav current="soon" />
    </>
  );
}

export function HomeScreenNote() {
  return (
    <p class="boxed">
      <strong>先にホーム画面へ追加してください。</strong>
      <br />
      Safariで開いた画面と、ホーム画面に追加したアプリでは、記録が別々に保存されます。共有ボタンから「ホーム画面に追加」を選び、追加したアイコンから使い始めてください。
    </p>
  );
}
