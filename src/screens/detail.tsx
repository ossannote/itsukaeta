import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { useApp } from '../context';
import { addDays, addMonths, daysBetween, formatLong, formatShort, isDay, type Day } from '../lib/date';
import { changeStock, postpone, type DB } from '../lib/db';
import { averageInterval, cycleText, LIMITS, logsOf, remaining, remainingText, taskDue, warrantyUntil } from '../lib/model';
import { go, replace } from '../lib/router';
import { messageOf } from '../lib/store';
import { Dialog, Field, KV, Section, TopBar } from '../ui';
import { CalendarButton } from './calendar';
import { PhotoSection } from './photos';
import { TaskRow } from './soon';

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
  const rows: [string, ComponentChildren][] = [
    [
      '保証',
      r ? (
        <>
          <strong>{r.state === 'over' ? '終了しています' : r.state === 'today' ? '今日まで' : remainingText(r)}</strong>
          <br />
          {formatLong(until)}まで
        </>
      ) : (
        '記録なし'
      ),
    ],
    ['購入日', formatLong(p.purchasedOn)],
  ];
  if (p.maker) rows.push(['メーカー', p.maker]);
  if (p.model) rows.push(['型番', <span class="selectable">{p.model}</span>]);
  if (p.shop) rows.push(['購入店', p.shop]);
  if (p.manualUrl) {
    rows.push([
      '説明書',
      <a class="tap" href={p.manualUrl} target="_blank" rel="noopener noreferrer">
        説明書を開く
      </a>,
    ]);
  }
  if (p.memo) rows.push(['メモ', <span class="memo">{p.memo}</span>]);

  return (
    <main class="page">
      <TopBar title={p.name}>
        <button class="btn" type="button" onClick={() => go(`purchase/${id}/edit`)}>
          編集
        </button>
      </TopBar>
      <KV rows={rows} />
      <PhotoSection purchaseId={id} />
      <Section title="この家電の作業" count={`${tasks.length}件`}>
        {tasks.length > 0 && (
          <ul class="rows">
            {tasks.map((t) => {
              const logs = logsOf(data.logs, t.id);
              const average = averageInterval(logs);
              return (
                <TaskRow
                  key={t.id}
                  task={t}
                  sub={
                    <>
                      <span class="line">{cycleText(t.cycle)}</span>
                      {average !== null && <span class="line">実際は平均{average}日</span>}
                    </>
                  }
                />
              );
            })}
          </ul>
        )}
        <button class="btn wide gap" type="button" onClick={() => go(`add/task/${id}`)}>
          この家電の作業を追加
        </button>
      </Section>
      {until && until >= data.now && <CalendarButton rowKey={`w-${id}`} text="保証の最終日をカレンダー用に書き出す" />}
    </main>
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
  if (r) {
    rows.push([
      '次の予定',
      <>
        <strong class={r.state === 'ahead' ? '' : 'alert'}>{remainingText(r)}</strong>
        <br />
        {formatLong(next.due)}
        {next.postponed && <span class="hint block">延期中（もとの予定は{formatShort(next.original, data.now)}）</span>}
      </>,
    ]);
  }
  rows.push([
    '前回',
    <>
      {formatLong(lastOn)}
      <br />
      {n ? `前回から${n}日` : '今日'}
    </>,
  ]);
  rows.push(['周期', cycleText(t.cycle)]);
  rows.push([
    '平均間隔',
    average === null ? (
      '記録が2件になると出ます'
    ) : (
      <>
        <strong>{average}日</strong>（記録{logs.length}件から）
      </>
    ),
  ]);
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
          <button class="btn" type="button" onClick={() => go(`task/${id}/edit`)}>
            編集
          </button>
        </TopBar>
        <KV rows={rows} />
        {next && (
          <div class={next.postponed ? 'pair' : ''}>
            <button class="btn wide" type="button" onClick={() => setPostponing(true)}>
              {next.postponed ? '延期の日付を変える' : '今回は延期する'}
            </button>
            {next.postponed && (
              <button class="btn wide" type="button" onClick={() => run((db) => postpone(db, id, null), '延期をやめました。')}>
                延期をやめる
              </button>
            )}
          </div>
        )}
        <Section title="履歴" count={`${logs.length}件`}>
          <ul class="rows history">
            {shown.map((l, i) => {
              const before = logs[i + 1];
              return (
                <li key={l.id}>
                  <span>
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
        {next && <CalendarButton rowKey={`t-${id}`} text="次の予定をカレンダー用に書き出す" />}
      </main>
      <div class="bottom pair">
        <button class="btn" type="button" onClick={() => doneOn(t)}>
          別の日付で記録
        </button>
        <button class="btn fill" type="button" disabled={done} onClick={() => doneToday(t)}>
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
