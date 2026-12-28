import { isTouch } from './platform';

export type HandOver = 'done' | 'cancelled' | 'ask';

/**
 * ファイルを渡す。iPhone では共有画面、それ以外はダウンロード。
 * 写真が多くて準備に時間がかかると、iPhone は共有画面を開かせてくれない。
 * そのときは 'ask' を返し、もう一度ボタンを押してもらう。
 */
export async function handOver(file: File): Promise<HandOver> {
  if (isTouch() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'done';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      if (e instanceof DOMException && e.name === 'NotAllowedError') return 'ask';
      // 共有できない環境では、下のダウンロードに切り替える
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'done';
}
