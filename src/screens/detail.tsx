import type { ComponentChildren } from 'preact';
import { useApp } from '../context';
import { daysBetween, formatLong } from '../lib/date';
import { cycleText, logsOf, nextDue, remaining, remainingText, warrantyUntil } from '../lib/model';
import { go, replace } from '../lib/router';
import { DueCell, KV, Row, Section, TopBar } from '../ui';
import { DoneButton } from './soon';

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
      <Section title="この家電の作業" count={`${tasks.length}件`}>
        {tasks.length > 0 && (
          <ul class="rows">
            {tasks.map((t) => {
              const lastOn = logsOf(data.logs, t.id)[0]?.doneOn ?? data.now;
              const due = nextDue(lastOn, t.cycle);
              const n = daysBetween(lastOn, data.now);
              return (
                <Row
                  key={t.id}
                  href={`task/${t.id}`}
                  cell={<DueCell r={due ? remaining(due, data.now) : n > 0 ? { lead: '前回から', main: `${n}日`, tail: '' } : { lead: '前回', main: '今日', tail: '' }} />}
                  title={t.name}
                  sub={cycleText(t.cycle)}
                >
                  <DoneButton task={t} lastOn={lastOn} />
                </Row>
              );
            })}
          </ul>
        )}
        <button class="btn wide gap" type="button" onClick={() => go(`add/task/${id}`)}>
          この家電の作業を追加
        </button>
      </Section>
    </main>
  );
}

export function TaskDetail({ id }: { id: string }) {
  const { data, doneToday, doneOn } = useApp();
  const t = data.tasks.find((x) => x.id === id);
  if (!t) return <Missing />;
  const lastOn = logsOf(data.logs, id)[0]?.doneOn ?? data.now;
  const due = nextDue(lastOn, t.cycle);
  const r = due && remaining(due, data.now);
  const thing = data.purchases.find((p) => p.id === t.purchaseId);
  const n = daysBetween(lastOn, data.now);
  const rows: [string, ComponentChildren][] = [];
  if (r) {
    rows.push([
      '次の予定',
      <>
        <strong class={r.state === 'ahead' ? '' : 'alert'}>{remainingText(r)}</strong>
        <br />
        {formatLong(due)}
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
  if (thing) {
    rows.push([
      '対象',
      <a class="tap" href={`#/purchase/${thing.id}`} onClick={(e) => (e.preventDefault(), go(`purchase/${thing.id}`))}>
        {thing.name}
      </a>,
    ]);
  }
  if (t.memo) rows.push(['メモ', <span class="memo">{t.memo}</span>]);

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
      </main>
      <div class="bottom pair">
        <button class="btn" type="button" onClick={() => doneOn(t)}>
          別の日付で記録
        </button>
        <button class="btn fill" type="button" disabled={done} onClick={() => doneToday(t)}>
          {done ? '今日は記録済み' : '今日やった'}
        </button>
      </div>
    </>
  );
}
