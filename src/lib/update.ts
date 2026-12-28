/** Service Worker を登録し、新しい版が準備できたら知らせる */
export function watchUpdate(onReady: (apply: () => void) => void): void {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const scope = import.meta.env.BASE_URL;
  let asked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => asked && location.reload());

  navigator.serviceWorker
    .register(`${scope}sw.js`, { scope, updateViaCache: 'none' })
    .then((reg) => {
      const ready = (worker: ServiceWorker | null) => {
        // 初めての登録（この範囲でまだ何も動いていない）では知らせない。
        // 確認用ページは本番の Service Worker にも覆われるので、controller では判断できない
        if (!worker || !reg.active) return;
        onReady(() => {
          asked = true;
          worker.postMessage('SKIP_WAITING');
        });
      };
      ready(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        worker?.addEventListener('statechange', () => worker.state === 'installed' && ready(worker));
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    })
    .catch((e) => console.error('オフライン用の準備に失敗しました', e));
}
