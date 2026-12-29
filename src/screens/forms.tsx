import type { ComponentChildren } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useApp } from '../context';
import { formatLong, isDay, today, type Day } from '../lib/date';
import { Icon } from '../icons';
import { createTask, deletePurchase, deleteTask, savePurchase, updateTask } from '../lib/db';
import { LIMITS, logsOf, nextDue, normalizeUrl, taskDue, warrantyUntil, type Cycle, type Purchase, type Task, type Unit, type Warranty } from '../lib/model';
import { back, replace, useLeaveGuard } from '../lib/router';
import { messageOf, requestPersistence } from '../lib/store';
import { Band, Dialog, Field, Segments, TextArea, TopBar } from '../ui';
import { Missing } from './detail';
import { PhotoDraftSection, usePhotoDraft, type PhotoDraft } from './photos';

type Errors = Record<string, string | undefined>;

/** 全角数字も受け付ける。整数でなければ null */
function toInt(text: string): number | null {
  const t = text.normalize('NFKC').trim();
  return /^\d{1,5}$/.test(t) ? Number(t) : null;
}

type Inputs = Record<string, string>;
/** 登録の種類を切り替えても入力が残るよう、フォームの外で預かる */
interface Draft {
  values: Inputs;
  /** 写真か、もう一方の種類にだけある項目が入力されている */
  otherDirty: boolean;
  keep: (values: Inputs, first: Inputs) => void;
}
/** どちらの種類にもある項目。切り替えたときに引き継ぐ */
const SHARED = ['name', 'memo'];

/** フォームの入力。登録画面では、切り替える前の入力から始める */
function useInputs<T extends Inputs>(initial: T, draft?: Draft) {
  const [first] = useState(initial);
  const [f, setF] = useState<T>({ ...initial, ...draft?.values });
  useLayoutEffect(() => draft?.keep(f, first), [f]);
  const set = (key: keyof T) => (v: string) => setF((o) => ({ ...o, [key]: v }));
  const dirty = !!draft?.otherDirty || Object.keys(first).some((k) => f[k] !== first[k]);
  return { f, set, dirty };
}

export function AddScreen({ kind, purchaseId }: { kind: 'purchase' | 'task'; purchaseId?: string }) {
  const [tab, setTab] = useState(kind);
  const kept = useRef<Partial<Record<typeof kind, { values: Inputs; dirty: boolean }>>>({});
  const photos = usePhotoDraft();
  const other = kept.current[tab === 'purchase' ? 'task' : 'purchase'];
  const draft: Draft = {
    values: { ...kept.current[tab]?.values, ...(other && Object.fromEntries(SHARED.map((k) => [k, other.values[k]!]))) },
    otherDirty: !!other?.dirty || photos.items.length > 0 || !!photos.progress,
    keep: (values, first) => {
      kept.current[tab] = { values, dirty: Object.keys(first).some((k) => !SHARED.includes(k) && values[k] !== first[k]) };
    },
  };
  const pick = (
    <Segments
      label="登録するもの"
      hideLabel
      value={tab}
      options={[
        ['purchase', '買ったもの'],
        ['task', 'くり返すこと'],
      ]}
      onValue={setTab}
    />
  );
  return tab === 'purchase' ? <PurchaseForm top={pick} draft={draft} photoDraft={photos} /> : <TaskForm top={pick} draft={draft} purchaseId={purchaseId} />;
}

export function PurchaseEdit({ id }: { id: string }) {
  const { data } = useApp();
  const purchase = data.purchases.find((p) => p.id === id);
  return purchase ? <PurchaseForm purchase={purchase} /> : <Missing />;
}

export function TaskEdit({ id }: { id: string }) {
  const { data } = useApp();
  const task = data.tasks.find((t) => t.id === id);
  return task ? <TaskForm task={task} /> : <Missing />;
}

/** 入力画面の枠。保存、入力の破棄の確認、削除の確認を受け持つ */
function FormFrame(p: {
  title: string;
  top?: ComponentChildren;
  dirty: boolean;
  submit: () => Promise<void>;
  remove?: { text: string; run: () => Promise<void> };
  /** 入力欄の下に置くもの。中の操作で保存が走らないよう、form の外に出す */
  after?: ComponentChildren;
  children: ComponentChildren;
}) {
  const { notify } = useApp();
  const [ask, setAsk] = useState<'leave' | 'delete' | null>(null);
  const busy = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  useLeaveGuard(p.dirty, () => setAsk('leave'));

  async function guard(f: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    try {
      await f();
    } catch (e) {
      notify(messageOf(e));
    } finally {
      busy.current = false;
    }
  }
  return (
    <>
      <main class="page">
        <TopBar title={p.title} onBack={() => (p.dirty ? setAsk('leave') : back())} />
        {p.top}
        <form
          id="entry"
          ref={form}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void guard(p.submit).then(() =>
              requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()),
            );
          }}
        >
          {p.children}
        </form>
        {p.after}
        {p.remove && (
          <button class="btn danger wide" type="button" onClick={() => setAsk('delete')}>
            <Icon name="trash" />
            削除する
          </button>
        )}
      </main>
      <div class="bottom">
        <button class="btn fill wide" type="submit" form="entry">
          <Icon name="check" />
          保存する
        </button>
      </div>
      {ask === 'leave' && (
        <Dialog title="入力をやめますか？" ok="保存せず戻る" danger cancel="入力を続ける" onOk={() => (setAsk(null), back())} onCancel={() => setAsk(null)}>
          <p>入力した内容は保存されません。</p>
        </Dialog>
      )}
      {ask === 'delete' && (
        <Dialog title="削除しますか？" ok="削除する" danger onOk={() => (setAsk(null), void guard(p.remove!.run))} onCancel={() => setAsk(null)}>
          <p>{p.remove!.text}</p>
        </Dialog>
      )}
    </>
  );
}

/** 1回押すだけで入れられる保証の年数 */
const PRESET_YEARS = [1, 3, 5, 10];

function PurchaseForm({ purchase, top, draft, photoDraft }: { purchase?: Purchase; top?: ComponentChildren; draft?: Draft; photoDraft?: PhotoDraft }) {
  const { data, store, notify } = useApp();
  const w = purchase?.warranty;
  const initial = {
    name: purchase?.name ?? '',
    purchasedOn: purchase?.purchasedOn ?? data.now,
    kind: (w?.kind ?? 'period') as Warranty['kind'],
    years: w?.kind === 'period' && w.years ? String(w.years) : '',
    months: w?.kind === 'period' && w.months ? String(w.months) : '',
    until: w?.kind === 'until' ? w.until : '',
    maker: purchase?.maker ?? '',
    model: purchase?.model ?? '',
    shop: purchase?.shop ?? '',
    manualUrl: purchase?.manualUrl ?? '',
    memo: purchase?.memo ?? '',
  };
  const { f, set, dirty } = useInputs(initial, draft);
  const [errors, setErrors] = useState<Errors>({});

  /** 入力から保証を組み立てる。直すところがあれば string を返す */
  function readWarranty(): Warranty | string {
    if (f.kind === 'until') {
      if (!f.until) return { kind: 'none' };
      return isDay(f.until) ? { kind: 'until', until: f.until } : '日付を確かめてください。';
    }
    if (f.kind === 'period') {
      const years = f.years.trim() ? toInt(f.years) : 0;
      const months = f.months.trim() ? toInt(f.months) : 0;
      if (years === null || months === null || years > LIMITS.years || months > LIMITS.months) {
        return `年は0〜${LIMITS.years}、か月は0〜${LIMITS.months}の数字で入れてください。`;
      }
      return years + months ? { kind: 'period', years, months } : { kind: 'none' };
    }
    return { kind: 'none' };
  }
  const warranty = readWarranty();
  const until = typeof warranty !== 'string' && isDay(f.purchasedOn) ? warrantyUntil({ purchasedOn: f.purchasedOn, warranty }) : null;

  async function submit() {
    const url = normalizeUrl(f.manualUrl);
    const found: Errors = {
      name: f.name.trim() ? undefined : '名前を入れてください。',
      purchasedOn: isDay(f.purchasedOn) ? undefined : '購入日を入れてください。',
      warranty: typeof warranty === 'string' ? warranty : until && !isDay(until) ? '期限が先すぎます。' : undefined,
      manualUrl: url === null ? 'http または https で始まるURLを入れてください。' : undefined,
    };
    setErrors(found);
    if (Object.values(found).some(Boolean) || typeof warranty === 'string' || url === null) return;
    if (photoDraft?.progress) return notify('写真を準備しています。終わってから、もう一度保存してください。');
    const now = Date.now();
    const item: Purchase = {
      id: purchase?.id ?? crypto.randomUUID(),
      name: f.name.trim(),
      purchasedOn: f.purchasedOn,
      warranty,
      maker: f.maker.trim(),
      model: f.model.trim(),
      shop: f.shop.trim(),
      manualUrl: url,
      memo: f.memo.trim(),
      createdAt: purchase?.createdAt ?? now,
      updatedAt: now,
    };
    await store.run((db) => savePurchase(db, item, photoDraft?.items.map(({ photo, image }) => ({ photo: { ...photo, purchaseId: item.id }, image }))));
    void requestPersistence();
    notify('保存しました。', true);
    purchase ? back() : replace(`purchase/${item.id}`);
  }

  const photos = purchase ? data.photos.filter((p) => p.purchaseId === purchase.id).length : 0;
  const linked = purchase ? data.tasks.filter((t) => t.purchaseId === purchase.id).length : 0;
  return (
    <FormFrame
      title={purchase ? '編集' : '登録'}
      top={top}
      dirty={dirty}
      submit={submit}
      remove={
        purchase && {
          text: `「${purchase.name}」を削除します。${photos ? `写真${photos}枚も消えます。` : ''}${linked ? `ひも付いた作業${linked}件は残ります。` : ''}元に戻せません。`,
          run: async () => {
            await store.run((db) => deletePurchase(db, purchase.id));
            notify('削除しました。', true);
            replace('things');
          },
        }
      }
      after={photoDraft && <PhotoDraftSection draft={photoDraft} />}
    >
      <div class="card stack">
        <Field label="名前" required maxLength={LIMITS.name} value={f.name} onValue={set('name')} error={errors.name} autocomplete="off" />
        <Field label="購入日" required type="date" value={f.purchasedOn} onValue={set('purchasedOn')} error={errors.purchasedOn} />
      </div>
      <div class="card stack">
        <Segments
          label="保証"
          value={f.kind}
          options={[
            ['period', '期間'],
            ['until', '期限日'],
            ['none', 'なし'],
          ]}
          onValue={set('kind')}
        />
        {f.kind === 'period' && (
          <>
            <div class="presets" role="group" aria-label="よくある保証期間">
              {PRESET_YEARS.map((n) => (
                <button
                  key={n}
                  class="btn"
                  type="button"
                  aria-pressed={typeof warranty !== 'string' && warranty.kind === 'period' && warranty.years === n && !warranty.months}
                  onClick={() => (set('years')(String(n)), set('months')(''))}
                >
                  {n}年
                </button>
              ))}
            </div>
            <div class="pair">
              <Field label="年" inputMode="numeric" maxLength={3} value={f.years} onValue={set('years')} placeholder="0" />
              <Field label="か月" inputMode="numeric" maxLength={4} value={f.months} onValue={set('months')} placeholder="0" />
            </div>
          </>
        )}
        {f.kind === 'until' && <Field label="保証の最終日" type="date" value={f.until} onValue={set('until')} />}
        {errors.warranty && (
          <p class="error" role="alert">
            {errors.warranty}
          </p>
        )}
        {until && isDay(until) && (
          <Band icon="shield">保証は {formatLong(until)} まで</Band>
        )}
      </div>
      <details class="card" open={!!purchase || !!errors.manualUrl || undefined}>
        <summary>
          <strong>くわしく入力（あとからでも可）</strong>
          <Icon name="next" size={20} />
          <span class="hint">メーカー、型番、購入店、説明書のURL、メモ</span>
        </summary>
        <div class="stack">
          <Field label="メーカー" maxLength={LIMITS.text} value={f.maker} onValue={set('maker')} autocomplete="off" />
          <Field label="型番" maxLength={LIMITS.text} value={f.model} onValue={set('model')} autocomplete="off" autocapitalize="characters" spellcheck={false} />
          <Field label="購入店" maxLength={LIMITS.text} value={f.shop} onValue={set('shop')} autocomplete="off" />
          <Field label="説明書のURL" type="url" inputMode="url" maxLength={LIMITS.url} value={f.manualUrl} onValue={set('manualUrl')} error={errors.manualUrl} autocomplete="off" autocapitalize="none" placeholder="https://" />
          <TextArea label="メモ" maxLength={LIMITS.memo} value={f.memo} onValue={set('memo')} />
        </div>
      </details>
    </FormFrame>
  );
}

function TaskForm({ task, top, draft, purchaseId }: { task?: Task; top?: ComponentChildren; draft?: Draft; purchaseId?: string }) {
  const { data, store, notify } = useApp();
  const linkId = useId();
  const last = task && logsOf(data.logs, task.id)[0];
  const latest: Day | undefined = last?.doneOn;
  const linked = task ? task.purchaseId : purchaseId;
  const initial = {
    name: task?.name ?? '',
    lastOn: latest ?? data.now,
    unit: (task ? (task.cycle?.unit ?? 'none') : 'month') as Unit | 'none',
    n: task?.cycle ? String(task.cycle.n) : task ? '' : '1',
    purchaseId: data.purchases.some((p) => p.id === linked) ? linked! : '',
    memo: task?.memo ?? '',
    part: task?.part ?? '',
    partUrl: task?.partUrl ?? '',
    stock: task?.stock != null ? String(task.stock) : '',
  };
  const { f, set, dirty } = useInputs(initial, draft);
  const [errors, setErrors] = useState<Errors>({});

  const n = toInt(f.n);
  const okN = n !== null && n >= 1 && n <= LIMITS.cycle;
  const cycle: Cycle = f.unit !== 'none' && okN ? { n, unit: f.unit } : null;
  // 入力の途中で空にしても閉じないよう、開いたときの内容で決める
  const [partOpen] = useState(!!(f.part || f.partUrl || f.stock));
  const stock = f.stock.trim() ? toInt(f.stock) : null;
  const badStock = !!f.stock.trim() && (stock === null || stock > LIMITS.stock);
  // 編集では、延期も含めた次の予定を見せる
  const next = task ? (taskDue({ ...task, cycle }, last)?.due ?? null) : isDay(f.lastOn) ? nextDue(f.lastOn, cycle) : null;

  async function submit() {
    const partUrl = normalizeUrl(f.partUrl);
    const found: Errors = {
      partUrl: partUrl === null ? 'http または https で始まるURLを入れてください。' : undefined,
      stock: badStock ? `0〜${LIMITS.stock}の数字を入れてください。` : undefined,
      name: f.name.trim() ? undefined : '名前を入れてください。',
      lastOn: !isDay(f.lastOn) ? '前回の日付を入れてください。' : f.lastOn > today() ? '未来の日付は記録できません。' : undefined,
      n:
        f.unit === 'none'
          ? undefined
          : !okN
            ? `1〜${LIMITS.cycle}の数字を入れてください。`
            : next && !isDay(next)
              ? '次の予定が先すぎます。'
              : undefined,
    };
    setErrors(found);
    if (Object.values(found).some(Boolean) || partUrl === null) return;
    const now = Date.now();
    const item: Task = {
      id: task?.id ?? crypto.randomUUID(),
      name: f.name.trim(),
      cycle,
      memo: f.memo.trim(),
      purchaseId: f.purchaseId || null,
      part: f.part.trim(),
      partUrl,
      stock,
      postponed: task?.postponed ?? null,
      createdAt: task?.createdAt ?? now,
      updatedAt: now,
    };
    await store.run((db) =>
      task
        ? updateTask(db, item)
        : createTask(db, item, { id: crypto.randomUUID(), taskId: item.id, doneOn: f.lastOn, createdAt: now }),
    );
    void requestPersistence();
    notify('保存しました。', true);
    task ? back() : replace(`task/${item.id}`);
  }

  return (
    <FormFrame
      title={task ? '編集' : '登録'}
      top={top}
      dirty={dirty}
      submit={submit}
      remove={
        task && {
          text: `「${task.name}」とその記録をすべて削除します。元に戻せません。`,
          run: async () => {
            await store.run((db) => deleteTask(db, task.id));
            notify('削除しました。', true);
            replace('');
          },
        }
      }
    >
      <div class="card stack">
        <Field label="名前" required maxLength={LIMITS.name} value={f.name} onValue={set('name')} error={errors.name} autocomplete="off" />
        {!task && <Field label="前回の日付" required type="date" max={today()} value={f.lastOn} onValue={set('lastOn')} error={errors.lastOn} />}
      </div>
      <div class="card stack">
        <Segments
          label="周期"
          value={f.unit}
          options={[
            ['day', '日'],
            ['week', '週'],
            ['month', '月'],
            ['none', 'なし'],
          ]}
          onValue={set('unit')}
        />
        {f.unit !== 'none' && (
          <Field label={{ day: '何日ごと', week: '何週ごと', month: '何か月ごと' }[f.unit]} inputMode="numeric" maxLength={4} value={f.n} onValue={set('n')} error={errors.n} />
        )}
        {next && isDay(next) && (
          <Band icon="loop">次は {formatLong(next)}</Band>
        )}
      </div>
      <div class="card stack">
        <div class="field">
          <label for={linkId}>どの家電の作業か（なくても可）</label>
          <select id={linkId} value={f.purchaseId} onChange={(e) => set('purchaseId')(e.currentTarget.value)}>
            <option value="">なし</option>
            {data.purchases.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <TextArea label="メモ" maxLength={LIMITS.memo} value={f.memo} onValue={set('memo')} />
      </div>
      <details class="card" open={partOpen || !!errors.partUrl || !!errors.stock || undefined}>
        <summary>
          <strong>交換品（なくても可）</strong>
          <Icon name="next" size={20} />
          <span class="hint">品番、購入先のURL、在庫の数</span>
        </summary>
        <div class="stack">
          <Field label="品番・商品名" maxLength={LIMITS.text} value={f.part} onValue={set('part')} autocomplete="off" spellcheck={false} />
          <Field label="購入先のURL" type="url" inputMode="url" maxLength={LIMITS.url} value={f.partUrl} onValue={set('partUrl')} error={errors.partUrl} autocomplete="off" autocapitalize="none" placeholder="https://" />
          <Field
            label="在庫の数"
            inputMode="numeric"
            maxLength={4}
            value={f.stock}
            onValue={set('stock')}
            error={errors.stock}
            hint="入れておくと、「今日やった」で1つ減ります。空欄なら数えません。"
          />
        </div>
      </details>
      {task && <p class="hint">やった日付は、前の画面の「履歴」の「直す」で変えられます。</p>}
    </FormFrame>
  );
}
