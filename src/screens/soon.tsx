import { useApp } from '../context';
import { daysBetween, formatLong, formatShort, weekday } from '../lib/date';
import { BACKUP_NOTICE_DAYS, cycleText, remaining, soon, type Task } from '../lib/model';
import { needsHomeScreen } from '../lib/platform';
import { go } from '../lib/router';
import { today } from '../lib/date';
import type { Snapshot } from '../lib/store';
import { DueCell, Nav, Plate, Row, Section } from '../ui';

/** 最後の書き出しから30日以上（まだなら使い始めから）たっていれば、その日数 */
export function backupAge(data: Snapshot): number | null {
  const items = [...data.purchases, ...data.tasks];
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

export function SoonScreen() {
  const { data } = useApp();
  const { due, free } = soon(data, data.now);
  const age = backupAge(data);
  const thing = (id: string | null) => data.purchases.find((p) => p.id === id)?.name;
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
          </div>
        )}

        {!none && (
          <Section title="期限の近い順" count={`${due.length}件`}>
            {due.length ? (
              <ul class="rows">
                {due.map((r) =>
                  r.kind === 'warranty' ? (
                    <Row
                      key={r.key}
                      href={`purchase/${r.purchase.id}`}
                      cell={<DueCell r={remaining(r.due, data.now)} />}
                      title={`${r.purchase.name}の保証`}
                      sub={`${formatShort(r.due, data.now)}まで`}
                    />
                  ) : (
                    <Row
                      key={r.key}
                      href={`task/${r.task.id}`}
                      cell={<DueCell r={remaining(r.due, data.now)} />}
                      title={r.task.name}
                      sub={
                        <>
                          {thing(r.task.purchaseId) && <span class="line">{thing(r.task.purchaseId)}</span>}
                          <span class="line">
                            {formatShort(r.due, data.now)}・{cycleText(r.task.cycle)}
                          </span>
                        </>
                      }
                    >
                      <DoneButton task={r.task} lastOn={r.lastOn} />
                    </Row>
                  ),
                )}
              </ul>
            ) : (
              <p class="none">期限のあるものはありません。</p>
            )}
          </Section>
        )}

        {free.length > 0 && (
          <Section title="周期なし" count={`${free.length}件`}>
            <ul class="rows">
              {free.map(({ task, lastOn }) => {
                const n = daysBetween(lastOn, data.now);
                return (
                  <Row
                    key={task.id}
                    href={`task/${task.id}`}
                    cell={<DueCell r={n > 0 ? { lead: '前回から', main: `${n}日`, tail: '' } : { lead: '前回', main: '今日', tail: '' }} />}
                    title={task.name}
                    sub={
                      <>
                        {thing(task.purchaseId) && <span class="line">{thing(task.purchaseId)}</span>}
                        <span class="line">前回 {formatShort(lastOn, data.now)}</span>
                      </>
                    }
                  >
                    <DoneButton task={task} lastOn={lastOn} />
                  </Row>
                );
              })}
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
