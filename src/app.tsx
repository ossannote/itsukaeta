import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { AppContext, type Pending } from './context';
import { formatLong, formatShort, isDay, today, type Day } from './lib/date';
import { deleteLog, putLog } from './lib/db';
import { logsOf, taskDue, type Log, type Task } from './lib/model';
import { useRoute } from './lib/router';
import { messageOf, requestPersistence, type Store } from './lib/store';
import { watchUpdate } from './lib/update';
import { AddScreen, PurchaseEdit, TaskEdit } from './screens/forms';
import { ImportScreen, LicensesScreen, SettingsScreen } from './screens/settings';
import { PurchaseDetail, TaskDetail } from './screens/detail';
import { PhotoScreen } from './screens/photos';
import { SoonScreen } from './screens/soon';
import { ThingsScreen } from './screens/things';
import { Dialog, Field } from './ui';

type Toast = { text: string; carry?: boolean; log?: Log; task?: Task; /** この記録で在庫を減らした */ used?: boolean };

export function App({ store }: { store: Store }) {
  const [data, setData] = useState(store.snapshot);
  const [toast, setToast] = useState<Toast | null>(null);
  const [asking, setAsking] = useState<{ task: Task; log?: Log; used?: boolean; history?: boolean } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [update, setUpdate] = useState<(() => void) | null>(null);
  const busy = useRef(false);
  const route = useRoute();
  const path = route.join('/');

  useEffect(() => store.subscribe(() => setData(store.snapshot)), [store]);
  useEffect(() => watchUpdate((apply) => setUpdate(() => apply)), []);

  // 画面を移ったら帯を片づける。移る操作の結果を伝える知らせ（carry）だけは、移った先で見せる
  useEffect(() => setToast((t) => (t?.carry ? { ...t, carry: false } : null)), [path]);
  const notify = useCallback((text: string, carry = false) => setToast({ text, carry }), []);
  // 取り消しのない知らせは、しばらくしたら自分で消える
  useEffect(() => {
    if (!toast || toast.log) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  async function record(task: Task, log: Log, fix = false, usedBefore = false) {
    if (busy.current) return;
    busy.current = true;
    try {
      const used = (await store.run((db) => putLog(db, log))) || usedBefore;
      const current = store.snapshot.tasks.find((t) => t.id === task.id) ?? task;
      const next = taskDue(current, logsOf(store.snapshot.logs, task.id)[0])?.due;
      const stock = !used ? '' : current.stock ? `在庫は残り${current.stock}個です。` : '在庫がなくなりました。';
      const when = log.doneOn === today() ? '今日の日付' : formatShort(log.doneOn, today());
      if (fix) return setToast({ text: '記録を直しました。' });
      setToast({
        text: `「${task.name}」を${when}で記録しました。${next ? `次は${formatShort(next, today())}。` : ''}${stock}`,
        log,
        used,
        task,
      });
      void requestPersistence();
    } catch (e) {
      setToast({ text: messageOf(e) });
    } finally {
      busy.current = false;
    }
  }

  const doneToday = (task: Task) =>
    void record(task, { id: crypto.randomUUID(), taskId: task.id, doneOn: today(), createdAt: Date.now() });

  async function undo(log: Log, restock = false, text = '記録を取り消しました。') {
    try {
      await store.run((db) => deleteLog(db, log.id, restock));
      setToast({ text });
    } catch (e) {
      setToast({ text: messageOf(e) });
    }
  }

  const [page, a, b] = route;
  let screen;
  if (page === 'things') screen = <ThingsScreen />;
  else if (page === 'add') screen = <AddScreen key={path} kind={a === 'task' ? 'task' : 'purchase'} purchaseId={b} />;
  else if (page === 'purchase' && a) {
    screen = b === 'edit' ? <PurchaseEdit key={path} id={a} /> : <PurchaseDetail id={a} />;
  } else if (page === 'task' && a) screen = b === 'edit' ? <TaskEdit key={path} id={a} /> : <TaskDetail id={a} />;
  else if (page === 'photo' && a) screen = <PhotoScreen key={a} id={a} />;
  else if (page === 'settings') screen = <SettingsScreen />;
  else if (page === 'import') screen = <ImportScreen />;
  else if (page === 'licenses') screen = <LicensesScreen />;
  else screen = <SoonScreen />;

  return (
    <AppContext.Provider
      value={{
        data,
        store,
        doneToday,
        doneOn: (task) => setAsking({ task }),
        editLog: (task, log) => setAsking({ task, log, history: true }),
        notify,
        pending,
        setPending,
      }}
    >
      {__PREVIEW__ && <p class="preview-mark">確認用。データは本番と別です</p>}
      {update && (
        <div class="update" role="status">
          <span>新しい版があります</span>
          <button class="btn" type="button" onClick={update}>
            更新する
          </button>
        </div>
      )}
      {screen}
      <div class="toast-area" role="status">
        {toast && (
          <div class="toast">
            <div class="toast-text">
              <span>{toast.text}</span>
              <button type="button" class="close" aria-label="閉じる" onClick={() => setToast(null)}>
                ×
              </button>
            </div>
            {toast.log && toast.task && (
              <div class="pair">
                <button class="btn clear" type="button" onClick={() => setAsking({ task: toast.task!, log: toast.log!, used: toast.used })}>
                  別の日付にする
                </button>
                <button class="btn white" type="button" onClick={() => void undo(toast.log!, toast.used)}>
                  取り消す
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {asking && (
        <DayDialog
          name={asking.task.name}
          initial={asking.log?.doneOn ?? data.now}
          taken={data.logs.filter((l) => l.taskId === asking.task.id && l.id !== asking.log?.id).map((l) => l.doneOn)}
          fix={asking.history}
          onDelete={
            asking.history && data.logs.filter((l) => l.taskId === asking.task.id).length > 1
              ? () => (setAsking(null), void undo(asking.log!, false, '記録を消しました。'))
              : undefined
          }
          onCancel={() => setAsking(null)}
          onOk={(doneOn) => {
            const { task, log, used, history } = asking;
            setAsking(null);
            void record(task, { ...(log ?? { id: crypto.randomUUID(), taskId: task.id, createdAt: Date.now() }), doneOn }, history, used);
          }}
        />
      )}
    </AppContext.Provider>
  );
}

function DayDialog(p: { name: string; initial: Day; taken: Day[]; fix?: boolean; onDelete?: () => void; onOk: (d: Day) => void; onCancel: () => void }) {
  const [day, setDay] = useState(p.initial);
  const [error, setError] = useState<string>();
  function ok() {
    if (!isDay(day)) return setError('日付を入れてください。');
    if (day > today()) return setError('未来の日付は記録できません。');
    if (p.taken.includes(day)) return setError(`${formatLong(day)}はすでに記録があります。`);
    p.onOk(day);
  }
  return (
    <Dialog title={p.fix ? '記録を直す' : `「${p.name}」をやった日`} ok={p.fix ? '直す' : '記録する'} onOk={ok} onCancel={p.onCancel}>
      <Field label="日付" type="date" max={today()} value={day} onValue={setDay} error={error} />
      {p.onDelete && (
        <button class="btn danger wide" type="button" onClick={p.onDelete}>
          この記録を消す
        </button>
      )}
    </Dialog>
  );
}
