import { useEffect, useState } from 'preact/hooks';

export type Tab = 'soon' | 'things' | 'add' | 'settings';

const current = () => location.hash.replace(/^#\/?/, '');
/** このアプリの中で何画面進んだか。0 なら「戻る」の行き先がない。端末の戻る操作とずれないよう履歴に持たせる */
const depth = (): number => history.state?.depth ?? 0;
const announce = () => dispatchEvent(new HashChangeEvent('hashchange'));

export function go(path: string): void {
  if (current() === path) return;
  history.pushState({ depth: depth() + 1 }, '', `#/${path}`);
  announce();
}

/** 履歴を増やさずに移る（保存したあと、入力画面へ戻らないように） */
export function replace(path: string): void {
  history.replaceState({ depth: depth() }, '', `#/${path}`);
  announce();
}

export function back(): void {
  if (depth() > 0) history.back();
  else replace('');
}

export function useRoute(): string[] {
  const [path, set] = useState(current);
  useEffect(() => {
    const f = () => {
      set(current());
      scrollTo(0, 0);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return path.split('?')[0]!.split('/');
}
