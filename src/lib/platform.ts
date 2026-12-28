/** iPhone・iPad の Safari で開いていて、ホーム画面のアプリではないとき true */
export function needsHomeScreen(): boolean {
  return 'standalone' in navigator && navigator.standalone === false && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}

/** 指で使う端末か。共有画面でファイルを保存するかどうかの判断に使う */
export const isTouch = () => matchMedia('(pointer: coarse)').matches;
