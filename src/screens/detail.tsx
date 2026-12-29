import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { useApp } from '../context';
import { Icon } from '../icons';
import { addDays, addMonths, daysBetween, formatLong, formatShort, isDay, type Day } from '../lib/date';
import { changeStock, postpone, type DB } from '../lib/db';
import { iconFor } from '../lib/icon';
import { averageInterval, cycleText, leftRatio, LIMITS, logsOf, recentIntervals, remaining, remainingText, taskDue, warrantyUntil, type Log, type Task } from '../lib/model';
import { go, replace } from '../lib/router';
import { messageOf } from '../lib/store';
import { Dialog, EditButton, Field, Gauge, ItemIcon, KV, Left, Row, Section, Stats, TopBar } from '../ui';
import { CalendarButton } from './calendar';
import { PhotoSection } from './photos';
import { DoneButton, TaskNotes } from './soon';

export function Missing() {
  return (
    <main class="page">
      <TopBar title="見つかりません" />
      <p>この項目は削除されています。</p>
      <button class="btn wide" type="button" onClick={() => replace('')}>
        一覧へ
      </button>
    </main>
  );
}

export function PurchaseDetail({ id }: { id: string }) {
  const { data } = useApp();
  const p = data.purchases.find((x) => x.id === id);
  if (!p) return <Missing />;
  const until = warrantyUntil(p);
  const r = until && remaining(until, data.now);
  const tasks = data.tasks.filter((t) => t.purchaseId === id);
  const rows: [string, ComponentChildren][] = [['購入日', formatLong(p.purchasedOn)]];
  if (p.maker) rows.push(['メーカー', p.maker]);
  if (p.model) rows.push(['型番', <span class="selectable">{p.model}</span>]);
  if (p.shop) rows.push(['購入店', p.shop]);
  if (p.memo) rows.push(['メモ', <span class="memo">{p.memo}</span>]);
  const live = !!r && r.state !== 'over';

  return (
    <main class="page">
      <TopBar title={p.name}>
        <EditButton href={`purchase/${id}/edit`} />
      </TopBar>
      <section class="hero" aria-label="保証">
        <p>{live ? '保証の残り' : '保証'}</p>
        <p class="big">
          {!r ? (
            '記録なし'
          ) : r.state === 'over' ? (
            '終了しています'
          ) : r.state === 'today' ? (
            '今日まで'
          ) : (
            <>
              <span class="sr">{r.lead}</span>
              {r.main}
            </>
          )}
        </p>
        {until && (
          <>
            <Gauge ratio={leftRatio(p.purchasedOn, until, data.now)} />
            <p>{formatLong(until)}まで</p>
          </>
        )}
      </section>
      <Section card title="この家電の作業" hideTitle>
        {tasks.length > 0 && (
          <ul class="rows">
            {tasks.map((t) => (
              <LinkedTaskRow key={t.id} task={t} />
            ))}
          </ul>
        )}
        <button class="btn wide" type="button" onClick={() => go(`add/task/${id}`)}>
          <Icon name="plus" />
          この家電の作業を追加
        </button>
      </Section>
      <div class="card">
        <KV rows={rows} />
      </div>
      <PhotoSection purchaseId={id} />
      {(p.manualUrl || live) && (
        <div class="tiles">
          {p.manualUrl && (
            <a class="btn tile" href={p.manualUrl} target="_blank" rel="noopener noreferrer" aria-label="説明書を開く">
              <Icon name="book" />
              説明書
            </a>
          )}
          {live && <CalendarButton rowKey={`w-${id}`} text="カレンダー" label="保証の最終日をカレンダー用に書き出す" look="tile" />}
        </div>
      )}
    </main>
  );
}

/** 家電の詳細に出す作業の1行。周期と、実際の平均間隔を添える */
function LinkedTaskRow({ task }: { task: Task }) {
  const { data } = useApp();
  const logs = logsOf(data.logs, task.id);
  const average = averageInterval(logs);
  const lastOn = logs[0]?.doneOn ?? data.now;
  const next = taskDue(task, logs[0]);
  const r = next && remaining(next.due, data.now);
  const due = !!r && r.state !== 'ahead';
  const n = daysBetween(lastOn, data.now);
  return (
    <Row
      href={`task/${task.id}`}
      icon={<ItemIcon name={task.name} kind="task" big />}
      title={task.name}
      sub={
        <>
          <strong class={`line ${due ? 'alert' : ''}`}>{r ? remainingText(r) : n ? `前回から${n}日` : '前回 今日'}</strong>
          <TaskNotes task={task} first={`${cycleText(task.cycle)}${average === null ? '' : `、実際は平均${average}日`}`} />
        </>
      }
      action={<DoneButton task={task} lastOn={lastOn} due={due} />}
    />
  );
}

/** 棒グラフに出す、これまでの間隔の数 */
const INTERVALS = 3;

/** 直近の間隔と、前回から今日までの日数。値も文字で出すので、棒は読み上げない */
function IntervalChart({ logs }: { logs: Log[] }) {
  const { data } = useApp();
  const past = recentIntervals(logs, INTERVALS);
  if (!past.length) return null;
  const bars = [
    ...past.map((x) => ({ days: x.days, label: formatShort(x.day, data.now), now: false })),
    { days: daysBetween(logs[0]!.doneOn, data.now), label: '今日', now: true },
  ];
  const max = Math.max(...bars.map((b) => b.days));
  return (
    <Section card title="やった間隔">
      <ul class="intervals">
        {bars.map((b, i) => (
          <li key={i} class={b.now ? 'now' : ''}>
            <span class="label">{b.label}</span>
            {b.now && <span class="sr">、前回から</span>}
            <i style={{ height: `${(b.days / max) * 72}px` }} />
            <strong>{b.days}日</strong>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const HISTORY_SHOWN = 20;

/** 次の予定だけを後ろへずらす。もう過ぎていれば今日から、まだなら今の予定から数える */
function PostponeDialog(p: { due: Day; original: Day; onOk: (day: Day) => void; onCancel: () => void }) {
  const { data } = useApp();
  const base = p.due > data.now ? p.due : data.now;
  const after = p.original > data.now ? p.original : data.now;
  const presets: [string, Day][] = [
    ['1週間のばす', addDays(base, 7)],
    ['1か月のばす', addMonths(base, 1)],
  ];
  const [day, setDay] = useState(presets[0]![1]);
  const [error, setError] = useState<string>();
  function ok() {
    if (!isDay(day)) return setError('日付を入れてください。');
    if (day <= after) return setError(`${after === data.now ? '今日' : `もとの予定（${formatLong(after)}）`}より後の日付にしてください。`);
    p.onOk(day);
  }
  return (
    <Dialog title="今回は延期" ok="延期する" onOk={ok} onCancel={p.onCancel}>
      <div class="pair">
        {presets.map(([text, d]) => (
          <button key={text} class="btn" type="button" aria-pressed={day === d} onClick={() => (setDay(d), setError(undefined))}>
            {text}
          </button>
        ))}
      </div>
      <Field label="次の予定日" type="date" value={day} onValue={setDay} error={error} />
      <p class="hint">
        {base === data.now ? '今日' : `いまの予定（${formatShort(base, data.now)}）`}から数えます。今回だけの変更で、周期、履歴、平均間隔は変わりません。
      </p>
    </Dialog>
  );
}

export function TaskDetail({ id }: { id: string }) {
  const { data, store, notify, doneToday, doneOn, editLog } = useApp();
  const [postponing, setPostponing] = useState(false);
  const [all, setAll] = useState(false);
  const t = data.tasks.find((x) => x.id === id);
  if (!t) return <Missing />;
  const logs = logsOf(data.logs, id);
  const average = averageInterval(logs);
  const shown = all ? logs : logs.slice(0, HISTORY_SHOWN);
  const lastOn = logs[0]?.doneOn ?? data.now;
  const next = taskDue(t, logs[0]);
  const r = next && remaining(next.due, data.now);
  const thing = data.purchases.find((p) => p.id === t.purchaseId);
  const n = daysBetween(lastOn, data.now);
  const rows: [string, ComponentChildren][] = [];
  if (thing) {
    rows.push([
      '対象',
      <a class="tap" href={`#/purchase/${thing.id}`} onClick={(e) => (e.preventDefault(), go(`purchase/${thing.id}`))}>
        {thing.name}
      </a>,
    ]);
  }
  if (t.part || t.partUrl) {
    rows.push([
      '交換品',
      <>
        {t.part && <span class="selectable">{t.part}</span>}
        {t.partUrl && (
          <a class="link" href={t.partUrl} target="_blank" rel="noopener noreferrer">
            購入先を開く
          </a>
        )}
      </>,
    ]);
  }
  if (t.stock !== null) {
    rows.push([
      '在庫',
      <span class="stepper">
        <strong class={t.stock ? '' : 'alert'}>{t.stock ? `残り${t.stock}個` : 'なし'}</strong>
        <button class="btn" type="button" aria-label="在庫を1つ減らす" disabled={!t.stock} onClick={() => run((db) => changeStock(db, id, -1))}>
          −
        </button>
        <button class="btn" type="button" aria-label="在庫を1つ増やす" disabled={t.stock >= LIMITS.stock} onClick={() => run((db) => changeStock(db, id, 1))}>
          ＋
        </button>
      </span>,
    ]);
  }
  if (t.memo) rows.push(['メモ', <span class="memo">{t.memo}</span>]);

  function run(f: (db: DB) => Promise<void>, text?: string) {
    store.run(f).then(
      () => text && notify(text),
      (e) => notify(messageOf(e)),
    );
  }

  const done = lastOn === data.now;
  return (
    <>
      <main class="page">
        <TopBar title={t.name}>
          <EditButton href={`task/${id}/edit`} />
        </TopBar>
        <section class="hero task-hero" aria-label="予定">
          <div>
            <p>{r ? '次の予定' : n ? '周期なし' : '前回'}</p>
            <p class={`big ${r && r.state !== 'ahead' ? 'late' : ''}`}>{r ? <Left r={r} /> : n ? `前回から${n}日` : '今日'}</p>
            <p>{next ? `${formatLong(next.due)}の予定` : formatLong(lastOn)}</p>
            {next?.postponed && <p>延期中（もとの予定は{formatShort(next.original, data.now)}）</p>}
          </div>
          <Icon name={iconFor(t.name, 'task')} size={56} />
        </section>
        <Stats
          rows={[
            { label: '前回', value: n ? `${n}日前` : '今日' },
            { label: '周期', value: t.cycle ? cycleText(t.cycle) : 'なし' },
            {
              label: '平均間隔',
              value:
                average === null ? (
                  <small>記録が2件になると出ます</small>
                ) : (
                  <>
                    {average}日<span class="sr">（記録{logs.length}件から）</span>
                  </>
                ),
            },
          ]}
        />
        {next && (
          <div class={next.postponed ? 'pair' : ''}>
            <button class="btn white wide" type="button" onClick={() => setPostponing(true)}>
              {next.postponed ? '延期の日付を変える' : '今回は延期する'}
            </button>
            {next.postponed && (
              <button class="btn white wide" type="button" onClick={() => run((db) => postpone(db, id, null), '延期をやめました。')}>
                延期をやめる
              </button>
            )}
          </div>
        )}
        <IntervalChart logs={logs} />
        <Section card title="履歴" count={`${logs.length}件`}>
          <ul class="rows history">
            {shown.map((l, i) => {
              const before = logs[i + 1];
              return (
                <li key={l.id}>
                  <span class="when">
                    {l.doneOn.replaceAll('-', '/')}
                    <small>{before ? `${daysBetween(before.doneOn, l.doneOn)}日ぶり` : '最初の記録'}</small>
                  </span>
                  <button type="button" aria-label={`${formatLong(l.doneOn)}の記録を直す`} onClick={() => editLog(t, l)}>
                    直す
                  </button>
                </li>
              );
            })}
          </ul>
          {logs.length > shown.length && (
            <button class="btn wide gap" type="button" onClick={() => setAll(true)}>
              残り{logs.length - shown.length}件も表示
            </button>
          )}
        </Section>
        {rows.length > 0 && (
          <div class="card">
            <KV rows={rows} />
          </div>
        )}
        {next && <CalendarButton rowKey={`t-${id}`} text="次の予定をカレンダー用に書き出す" look="white" />}
      </main>
      <div class="bottom pair">
        <button class="btn" type="button" onClick={() => doneOn(t)}>
          <Icon name="cal" size={20} />
          別の日付で記録
        </button>
        <button class="btn fill" type="button" disabled={done} onClick={() => doneToday(t)}>
          <Icon name="check" size={20} />
          {done ? '今日は記録済み' : '今日やった'}
        </button>
      </div>
      {postponing && next && (
        <PostponeDialog
          due={next.due}
          original={next.original}
          onCancel={() => setPostponing(false)}
          onOk={(until) => {
            setPostponing(false);
            run((db) => postpone(db, id, { logId: logs[0]!.id, until }), `次の予定を${formatShort(until, data.now)}に延期しました。`);
          }}
        />
      )}
    </>
  );
}
