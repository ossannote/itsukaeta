import { useApp } from '../context';
import { daysBetween, formatLong, formatShort, weekday, type Day } from '../lib/date';
import { Icon, type IconName } from '../icons';
import { iconFor } from '../lib/icon';
import { BACKUP_NOTICE_DAYS, byDistance, dueRatio, logsOf, NEAR_DAYS, remaining, remainingText, soon, taskDue, type DueRow, type Task } from '../lib/model';
import { needsHomeScreen } from '../lib/platform';
import { go } from '../lib/router';
import { addSample, drawReceipt, hasSample, isSample, SAMPLE_PREFIX, sampleData } from '../lib/sample';
import { shrink } from '../lib/image';
import { messageOf } from '../lib/store';
import { today } from '../lib/date';
import type { Snapshot } from '../lib/store';
import { useRef, useState } from 'preact/hooks';
import { Head, ItemIcon, Left, Nav, Row, Section } from '../ui';

/** 最後の書き出しから30日以上（まだなら使い始めから）たっていれば、その日数 */
export function backupAge(data: Snapshot): number | null {
  const items = [...data.purchases, ...data.tasks].filter((x) => !isSample(x));
  if (!items.length) return null;
  const from = data.lastBackupOn ?? today(new Date(items.reduce((t, x) => Math.min(t, x.createdAt), Infinity)));
  const n = daysBetween(from, data.now);
  return n >= BACKUP_NOTICE_DAYS ? n : null;
}

export function DoneButton({ task, lastOn, due }: { task: Task; lastOn: string; due: boolean }) {
  const { data, doneToday } = useApp();
  const done = lastOn === data.now;
  return (
    <button
      class={`check ${due ? 'fill' : ''}`}
      type="button"
      disabled={done}
      aria-label={done ? `${task.name}は今日記録済み` : `${task.name}を今日やった`}
      onClick={() => doneToday(task)}
    >
      <Icon name="check" size={24} />
    </button>
  );
}

/** くり返すことの1行。sub は、延期と在庫の前に添える */
export function TaskRow({ task, sub }: { task: Task; sub?: string }) {
  const { data } = useApp();
  const last = logsOf(data.logs, task.id)[0];
  const lastOn = last?.doneOn ?? data.now;
  const next = taskDue(task, last);
  const r = next && remaining(next.due, data.now);
  const n = daysBetween(lastOn, data.now);
  const due = !!r && r.state !== 'ahead';
  return (
    <Row
      href={`task/${task.id}`}
      icon={<ItemIcon name={task.name} kind="task" />}
      title={task.name}
      left={r ? <Left r={r} /> : n > 0 ? `前回から${n}日` : '前回 今日'}
      tone={due ? 'alert' : undefined}
      sub={<TaskNotes task={task} first={sub} />}
      action={<DoneButton task={task} lastOn={lastOn} due={due} />}
    />
  );
}

/** 名前の下に添える、延期と在庫 */
export function TaskNotes({ task, first }: { task: Task; first?: string }) {
  const { data } = useApp();
  const next = taskDue(task, logsOf(data.logs, task.id)[0]);
  return (
    <>
      {first && <span class="line">{first}</span>}
      {next?.postponed && <span class="line">{formatShort(next.due, data.now)}に延期</span>}
      {task.stock !== null && <span class={`line ${task.stock ? '' : 'alert'}`}>{task.stock ? `在庫${task.stock}個` : '在庫なし'}</span>}
    </>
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
            icon={<ItemIcon name={r.purchase.name} kind="purchase" />}
            title={`${r.purchase.name}の保証`}
            left={<Left r={remaining(r.due, data.now)} />}
            tone={r.due === data.now ? 'alert' : undefined}
            action={null}
          />
        ) : (
          <TaskRow key={r.key} task={r.task} />
        ),
      )}
    </ul>
  );
}

/** 1年以内なら、年をまたいでも月日だけにする */
const nextDay = (due: Day, now: Day) => formatShort(due, daysBetween(now, due) < 365 ? due : now);
const nameOf = (r: DueRow) => (r.kind === 'task' ? r.task.name : r.purchase.name);

/** 棒グラフに出す件数 */
const BARS = 5;
const BAR_HEIGHT = 78;

/** 期限がきている件数と、期限の近いものの残り具合 */
function DueHero({ due, count }: { due: DueRow[]; count: number }) {
  const { data } = useApp();
  const next = due.find((r) => r.due > data.now);
  const bars = due.slice(0, BARS).map((r) => ({ r, ratio: dueRatio(r, data.now) }));
  // 一番長い棒を高さいっぱいにする。残りがどれも少ないときに多く見えないよう、半分を下限にする
  const full = Math.max(0.5, ...bars.map((b) => b.ratio));
  const text = bars.map(({ r }) => `${nameOf(r)}${r.kind === 'warranty' ? 'の保証' : ''} ${remainingText(remaining(r.due, data.now))}`).join('、');
  return (
    <section class="hero due-hero" aria-label="期限">
      <div class="due-count">
        <p>期限がきています</p>
        <p class="big">
          <strong>{count}</strong>件
        </p>
        <p>{next ? `次は${nextDay(next.due, data.now)}の${nameOf(next)}` : !due.length && '期限のあるものはありません。'}</p>
      </div>
      {bars.length > 0 && (
        <div class="bars" role="img" aria-label={`残り具合：${text}`}>
          <p>残り具合</p>
          <div>
            {bars.map(({ r, ratio }) => (
              <span key={r.key}>
                <i class={ratio ? '' : 'zero'} style={{ height: `${(ratio / full) * BAR_HEIGHT}px` }} />
                <Icon name={iconFor(nameOf(r), r.kind === 'task' ? 'task' : 'purchase')} size={18} />
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

type Filter = 'all' | 'task' | 'warranty' | 'free';
const FILTERS: [Filter, string, IconName][] = [
  ['all', 'すべて', 'all'],
  ['task', '交換・掃除', 'loop'],
  ['warranty', '保証', 'shield'],
  ['free', '周期なし', 'weed'],
];

/** 詳細から戻ったときに同じ絞り込みで見せるため、画面の外に持つ */
let lastFilter: Filter = 'all';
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
  const count = due.filter((r) => r.due <= data.now).length;

  const [picked, setPicked] = useState(lastFilter);
  const sizes: Record<Filter, number> = {
    all: due.length + free.length,
    task: due.filter((r) => r.kind === 'task').length,
    warranty: due.filter((r) => r.kind === 'warranty').length,
    free: free.length,
  };
  // 選んでいた種類がなくなったら、すべてに戻す
  const filter = sizes[picked] ? picked : 'all';
  const { over, near, far } = byDistance(
    due.filter((r) => filter === 'all' || r.kind === filter),
    data.now,
  );
  const showFree = free.length > 0 && (filter === 'all' || filter === 'free');
  const [farOpen, setFarOpen] = useState(lastFarOpen);
  // 近いものがなければ、画面が空に見えないよう初めから開いておく
  const open = farOpen ?? !(over.length + near.length);
  const age = backupAge(data);
  const none = !data.purchases.length && !data.tasks.length;

  return (
    <>
      <main class="page">
        <Head
          title={none ? 'いつかえた' : count ? `今日は${count}件あります` : '今日はありません'}
          sub={`${formatLong(data.now).slice(5)}(${weekday(data.now)})`}
        />

        {none && (
          <>
            <div class="hero welcome">
              <div class="welcome-icons">
                {(['filter', 'brush', 'rice', 'water', 'puri'] as const).map((name) => (
                  <Icon key={name} name={name} size={30} />
                ))}
              </div>
              <p class="lead">
                家電の保証と交換日を、
                <br />
                まとめて覚えておけます
              </p>
              <button class="btn white wide" type="button" onClick={() => go('add')}>
                <Icon name="plus" />
                登録する
              </button>
            </div>
            <div class="card stack">
              <p>まだ登録がありません。家電の保証期限や、歯ブラシ・電池などの交換日を登録すると、期限の近い順に並びます。</p>
              <button class="btn wide" type="button" onClick={() => void trySample()}>
                サンプルで試す
              </button>
            </div>
            {needsHomeScreen() && <HomeScreenNote />}
          </>
        )}

        {!none && <DueHero due={due} count={count} />}

        {sizes.all > 0 && (
          <div class="filters" role="group" aria-label="絞り込み">
            {FILTERS.filter(([key]) => sizes[key]).map(([key, text, icon]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setPicked((lastFilter = key))}>
                <span>
                  <Icon name={icon} size={24} />
                </span>
                {text}
              </button>
            ))}
          </div>
        )}

        {sizes.all > 0 && (
          <div class="card list">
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
                <button class="btn wide fold" type="button" aria-expanded={open} onClick={() => setFarOpen((lastFarOpen = !open))}>
                  {open ? 'それ以降をたたむ' : `それ以降の${far.length}件を表示`}
                </button>
              </Section>
            )}
            {showFree && (
              <Section title="周期なし" count={`${free.length}件`}>
                <ul class="rows">
                  {free.map(({ task }) => (
                    <TaskRow key={task.id} task={task} />
                  ))}
                </ul>
              </Section>
            )}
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
    <div class="card home-note">
      <Icon name="down" />
      <p>
        <strong>先にホーム画面へ追加してください。</strong>
        <br />
        Safariで開いた画面と、ホーム画面に追加したアプリでは、記録が別々に保存されます。共有ボタンから「ホーム画面に追加」を選び、追加したアイコンから使い始めてください。
      </p>
    </div>
  );
}
