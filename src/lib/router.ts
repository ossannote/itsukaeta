import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

export type Tab = 'soon' | 'things' | 'settings' | 'add';

/** depth はこのアプリの中で何画面進んだか。0 なら「戻る」の行き先がない。y は次の画面へ進んだときの縦の位置 */
interface Entry {
  depth: number;
  y?: number;
}

const current = () => location.hash.replace(/^#\/?/, '');
/** 端末の戻る操作とずれないよう、履歴に持たせる */
const entry = (): Entry => ({ depth: 0, ...history.state });
const announce = () => dispatchEvent(new HashChangeEvent('hashchange'));

/** いま表示している画面と、その深さ。端末の戻る操作では、URL のほうが先に変わる */
let shown = current();
let at = entry().depth;
/** 入力の途中で、端末の戻る操作を止めて確かめる */
let guard: (() => void) | null = null;

export function go(path: string): void {
  if (current() === path) return;
  guard = null;
  const { depth } = entry();
  history.replaceState({ depth, y: scrollY }, '');
  history.pushState({ depth: depth + 1 }, '', `#/${path}`);
  announce();
}

/** 履歴を増やさずに移る（保存したあと、入力画面へ戻らないように） */
export function replace(path: string): void {
  guard = null;
  history.replaceState({ depth: entry().depth }, '', `#/${path}`);
  announce();
}

export function back(): void {
  guard = null;
  if (entry().depth > 0) history.back();
  else replace('');
}

/** active の間、端末やブラウザの「戻る」を止めて ask を呼ぶ。go、replace、back は止めない */
export function useLeaveGuard(active: boolean, ask: () => void): void {
  useLayoutEffect(() => {
    if (!active) return;
    guard = ask;
    return () => void (guard = null);
  }, [active]);
}

export function useRoute(): string[] {
  const [path, set] = useState(current);
  const first = useRef(true);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const f = () => {
      if (current() === shown) return; // 止めた「戻る」を打ち消して、元の画面に帰ってきた
      const steps = at - entry().depth;
      // 印のない履歴は、URL を直接変えて来たもの。戻る操作ではないので止めない
      if (guard && history.state && steps > 0) {
        history.go(steps);
        guard();
        return;
      }
      if (!history.state) history.replaceState({ depth: 0 }, '');
      shown = current();
      at = entry().depth;
      set(shown);
    };
    if (!history.state) history.replaceState({ depth: 0 }, '');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  // 新しい画面は先頭から、戻った画面は離れたときの位置から見せる
  useLayoutEffect(() => {
    if (first.current) first.current = false;
    else scrollTo(0, entry().y ?? 0);
  }, [path]);
  return path.split('?')[0]!.split('/');
}
