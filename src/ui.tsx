import type { ComponentChildren, InputHTMLAttributes } from 'preact';
import { useEffect, useId, useRef } from 'preact/hooks';
import type { Remaining } from './lib/model';
import { back, go, type Tab } from './lib/router';

export function Plate(p: { title: string; sub: string; children?: ComponentChildren }) {
  return (
    <header class="plate">
      <div>
        <h1>{p.title}</h1>
        <p>{p.sub}</p>
      </div>
      {p.children && <div class="plate-side">{p.children}</div>}
    </header>
  );
}

export function TopBar(p: { title: string; onBack?: () => void; children?: ComponentChildren }) {
  return (
    <header class="topbar">
      <button class="btn" type="button" onClick={p.onBack ?? back}>
        戻る
      </button>
      <h1>{p.title}</h1>
      <div class="topbar-end">{p.children}</div>
    </header>
  );
}

export function Section(p: { title: string; count?: string; children: ComponentChildren }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div class="section-head">
        <h2 id={id}>{p.title}</h2>
        {p.count && <span>{p.count}</span>}
      </div>
      {p.children}
    </section>
  );
}

export function DueCell({ r }: { r: Pick<Remaining, 'lead' | 'main' | 'tail'> & { state?: Remaining['state'] } }) {
  return (
    <span class={`due ${r.state ?? ''}`}>
      {r.lead && <small>{r.lead}</small>}
      <strong class={r.main.length > 4 ? 'long' : ''}>{r.main}</strong>
      {r.tail && <small>{r.tail}</small>}
    </span>
  );
}

/** 点検票の1行。左と中央を押すと詳細へ、右は操作 */
export function Row(p: { href: string; cell: ComponentChildren; title: string; sub: ComponentChildren; children?: ComponentChildren }) {
  return (
    <li class="row">
      <a
        class="row-link"
        href={`#/${p.href}`}
        onClick={(e) => {
          e.preventDefault();
          go(p.href);
        }}
      >
        {p.cell}
        <span class="row-text">
          <span class="row-title">{p.title}</span>
          <span class="row-sub">{p.sub}</span>
        </span>
        {!p.children && (
          <span class="chevron" aria-hidden="true">
            ›
          </span>
        )}
      </a>
      {p.children && <div class="row-act">{p.children}</div>}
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

interface InputProps {
  type?: 'text' | 'date' | 'url' | 'search';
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

const tabs: [Tab, string, string, string][] = [
  ['soon', '', 'そろそろ', 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5'],
  ['things', 'things', '買ったもの', 'M4 7h16v13H4zM4 7l3-4h10l3 4M9 11h6'],
  ['add', 'add', '登録', 'M12 4v16M4 12h16'],
  ['settings', 'settings', '設定', 'M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6h4V4zM7 14v6h4v-6z'],
];

export function Nav({ current }: { current: Tab }) {
  return (
    <nav class="nav" aria-label="画面の切り替え">
      {tabs.map(([tab, path, text, icon]) => (
        <a
          key={tab}
          href={`#/${path}`}
          aria-current={tab === current ? 'page' : undefined}
          onClick={(e) => {
            e.preventDefault();
            go(path);
          }}
        >
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d={icon} />
          </svg>
          {text}
        </a>
      ))}
    </nav>
  );
}
