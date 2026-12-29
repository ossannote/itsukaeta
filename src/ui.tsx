import type { ComponentChildren, InputHTMLAttributes } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import { Icon, type IconName } from './icons';
import { iconFor } from './lib/icon';
import { remainingText, type Remaining } from './lib/model';
import { back, go, type Tab } from './lib/router';

/** 「そろそろ」と「買ったもの」の見出し。右上から設定へ */
export function Head(p: { title: string; sub: string }) {
  return (
    <header class="head">
      <div>
        <p>{p.sub}</p>
        <h1>{p.title}</h1>
      </div>
      <a class="round" href="#/settings" aria-label="設定" onClick={(e) => (e.preventDefault(), go('settings'))}>
        <Icon name="gear" />
      </a>
    </header>
  );
}

export function TopBar(p: { title: string; onBack?: () => void; children?: ComponentChildren }) {
  return (
    <header class="topbar">
      <button class="round" type="button" aria-label="戻る" onClick={p.onBack ?? back}>
        <Icon name="back" />
      </button>
      <h1>{p.title}</h1>
      <div class="topbar-end">{p.children}</div>
    </header>
  );
}

export function EditButton({ href }: { href: string }) {
  return (
    <button class="round" type="button" aria-label="編集" onClick={() => go(href)}>
      <Icon name="edit" size={20} />
    </button>
  );
}

/** 見出しつきのまとまり。card なら見出しごと白いカードに入れる */
export function Section(p: { title: string; count?: string; card?: boolean; hideTitle?: boolean; children: ComponentChildren }) {
  const id = useId();
  return (
    <section class={p.card ? 'card' : ''} aria-labelledby={id}>
      <div class={p.hideTitle ? 'sr' : 'section-head'}>
        <h2 id={id}>{p.title}</h2>
        {p.count && <span>{p.count}</span>}
      </div>
      {p.children}
    </section>
  );
}

/** 期限までの残り。over は見た目だけ「〇日過ぎ」に縮め、読み上げは「〇日過ぎています」のままにする */
export function Left({ r }: { r: Remaining }) {
  if (r.state !== 'over') return <>{remainingText(r)}</>;
  return (
    <>
      {r.main}過ぎ<span class="sr">ています</span>
    </>
  );
}

/** 残りの割合の横棒。残りは文字でも出すので、読み上げない */
export function Gauge({ ratio }: { ratio: number }) {
  return (
    <span class="gauge" aria-hidden="true">
      <span style={{ width: `${ratio * 100}%` }} />
    </span>
  );
}

export function ItemIcon(p: { name: string; kind: 'purchase' | 'task'; big?: boolean; gray?: boolean }) {
  return (
    <span class={`item-icon ${p.big ? 'big' : ''} ${p.gray ? 'gray' : ''}`}>
      <Icon name={iconFor(p.name, p.kind)} size={p.big ? 24 : 20} />
    </span>
  );
}

/** 一覧の1行。アイコンと名前を押すと詳細へ、右は操作。action が null なら、ほかの行と右端をそろえて空ける */
export function Row(p: {
  href: string;
  icon: ComponentChildren;
  title: string;
  left?: ComponentChildren;
  tone?: 'alert' | 'act';
  sub?: ComponentChildren;
  gauge?: number;
  action?: ComponentChildren;
}) {
  return (
    <li class="row">
      <a class="row-link" href={`#/${p.href}`} onClick={(e) => (e.preventDefault(), go(p.href))}>
        {p.icon}
        <span class="row-text">
          <span class="row-main">
            <span class="row-title">{p.title}</span>
            {p.left && <span class={`row-left ${p.tone ?? ''}`}>{p.left}</span>}
          </span>
          {p.sub && <span class="row-sub">{p.sub}</span>}
          {p.gauge !== undefined && <Gauge ratio={p.gauge} />}
        </span>
        {p.action === undefined && <Icon name="next" size={18} />}
      </a>
      {p.action !== undefined && <div class="row-act">{p.action}</div>}
    </li>
  );
}

export function KV({ rows }: { rows: [string, ComponentChildren][] }) {
  return (
    <dl class="kv">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 小さなカードを横に並べ、数字を見せる */
export function Stats({ rows }: { rows: { label: string; value: ComponentChildren; icon?: IconName }[] }) {
  return (
    <dl class={`stats n${rows.length}`}>
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>
            {r.icon && <Icon name={r.icon} />}
            {r.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** 計算した日付を伝える薄い青の帯 */
export function Band({ icon, children }: { icon: IconName; children: ComponentChildren }) {
  return (
    <div class="band">
      <Icon name={icon} size={20} />
      <p aria-live="polite">{children}</p>
    </div>
  );
}

interface InputProps {
  type?: 'text' | 'date' | 'url';
  inputMode?: 'numeric' | 'url';
  max?: string;
  maxLength?: number;
  placeholder?: string;
  autocomplete?: 'off';
  autocapitalize?: 'none' | 'characters';
  spellcheck?: boolean;
}

export function Field(p: { label: string; value: string; onValue: (v: string) => void; required?: boolean; error?: string; hint?: string } & InputProps) {
  const id = useId();
  const { label, value, onValue, required, error, hint, ...rest } = p;
  return (
    <div class="field">
      <label for={id}>
        {label}
        {required && <span class="must">必須</span>}
      </label>
      <input
        {...(rest as InputHTMLAttributes<HTMLInputElement>)}
        id={id}
        value={value}
        aria-required={required}
        aria-invalid={!!error}
        aria-describedby={error || hint ? `${id}-note` : undefined}
        onInput={(e) => onValue(e.currentTarget.value)}
      />
      {(error || hint) && (
        <p id={`${id}-note`} class={error ? 'error' : 'hint'}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function SearchField(p: { label: string; placeholder: string; value: string; onValue: (v: string) => void }) {
  return (
    <div class="search">
      <Icon name="search" />
      <input
        type="search"
        aria-label={p.label}
        placeholder={p.placeholder}
        autocomplete="off"
        autocapitalize="none"
        value={p.value}
        onInput={(e) => p.onValue(e.currentTarget.value)}
      />
    </div>
  );
}

export function TextArea(p: { label: string; value: string; onValue: (v: string) => void; maxLength: number }) {
  const id = useId();
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      <textarea id={id} rows={3} maxLength={p.maxLength} value={p.value} onInput={(e) => p.onValue(e.currentTarget.value)} />
    </div>
  );
}

export function Segments<T extends string>(p: { label: string; hideLabel?: boolean; value: T; options: [T, string][]; onValue: (v: T) => void }) {
  const name = useId();
  return (
    <fieldset class="segments">
      <legend class={p.hideLabel ? 'sr' : ''}>{p.label}</legend>
      <div>
        {p.options.map(([value, text]) => (
          <label key={value}>
            <input type="radio" name={name} checked={p.value === value} onChange={() => p.onValue(value)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** 画面の下から出る確認。Esc や「やめる」で閉じる */
export function Dialog(p: { title: string; children?: ComponentChildren; ok: string; danger?: boolean; cancel?: string; onOk: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        p.onCancel();
      }}
    >
      <h2 id={id}>{p.title}</h2>
      {p.children}
      <div class="pair">
        <button class="btn" type="button" onClick={p.onCancel}>
          {p.cancel ?? 'やめる'}
        </button>
        <button class={`btn ${p.danger ? 'danger' : 'fill'}`} type="button" onClick={p.onOk}>
          {p.ok}
        </button>
      </div>
    </dialog>
  );
}

const tabs: { tab: Tab; path: string; text: string; icon: IconName }[] = [
  { tab: 'soon', path: '', text: 'そろそろ', icon: 'clock' },
  { tab: 'add', path: 'add', text: '登録', icon: 'plus' },
  { tab: 'things', path: 'things', text: '買ったもの', icon: 'box' },
];

export function Nav({ current }: { current: Tab }) {
  return (
    <nav class="nav" aria-label="画面の切り替え">
      {tabs.map(({ tab, path, text, icon }) => (
        <a
          key={tab}
          class={tab === 'add' ? 'plus' : ''}
          href={`#/${path}`}
          aria-label={tab === 'add' ? text : undefined}
          aria-current={tab === current ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            go(path);
          }}
        >
          <Icon name={icon} size={24} />
          {tab !== 'add' && text}
        </a>
      ))}
    </nav>
  );
}
