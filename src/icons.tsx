/** 線だけのアイコン。色は文字の色に従う */
const SHAPES = {
  /** フィルター */
  filter: () => (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2.5" />
      <path d="M8.5 6.5v11M12 6.5v11M15.5 6.5v11" />
    </>
  ),
  /** 歯ブラシ */
  brush: () => (
    <>
      <g transform="rotate(-38 12 12)"><rect x="0.5" y="13" width="23" height="3.6" rx="1.8" /><path d="M14 13V7.5h7.5V13M16.5 7.5V13M19 7.5V13" /></g>
    </>
  ),
  /** 炊飯器 */
  rice: () => (
    <>
      <path d="M4 11h16v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" />
      <path d="M5 11a7 5.5 0 0 1 14 0M10 3.5h4M10 15.5h4" />
    </>
  ),
  /** 浄水 */
  water: () => (
    <>
      <path d="M12 3s6.5 7 6.5 11.5a6.5 6.5 0 0 1-13 0C5.5 10 12 3 12 3z" />
      <path d="M9 15a3 3 0 0 0 3 3" />
    </>
  ),
  /** 空気清浄機 */
  puri: () => (
    <>
      <rect x="5" y="2.5" width="14" height="19" rx="3" />
      <circle cx="12" cy="13.5" r="4" />
      <path d="M9 6.2h6" />
    </>
  ),
  /** ドライヤー */
  dry: () => (
    <>
      <path d="M4 9a5 5 0 0 1 5-5h9v10H9a5 5 0 0 1-5-5zM18 6.5l3-1.5v8l-3-1.5M9 14l1.5 7h3.5l-1-7" />
      <circle cx="9" cy="9" r="1.5" />
    </>
  ),
  /** 庭 */
  weed: () => (
    <>
      <path d="M12 21v-9M12 14c-5 0-7-2.5-7-7 5 0 7 2.5 7 7zM12 11.5c0-4 2-6.5 7-6.5 0 4.5-2.5 6.5-7 6.5z" />
    </>
  ),
  /** 買ったもの */
  box: () => (
    <>
      <path d="M3.5 8L12 3.5 20.5 8v8.5L12 21l-8.5-4.5zM3.5 8L12 12.5 20.5 8M12 12.5V21" />
    </>
  ),
  /** くり返すこと、交換・掃除 */
  loop: () => (
    <>
      <path d="M4.5 11a7.5 7.5 0 0 1 13-4l2 2M19.5 13a7.5 7.5 0 0 1-13 4l-2-2M19.5 4.5V9H15M4.5 19.5V15H9" />
    </>
  ),
  /** そろそろ */
  clock: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.5l3.5 2" />
    </>
  ),
  /** 登録、追加 */
  plus: () => (
    <>
      <path d="M12 5v14M5 12h14" />
    </>
  ),
  /** 設定 */
  gear: () => (
    <>
      <path d="M10.4 5.2L10.6 2.6L13.4 2.6L13.6 5.2L15.7 6.1L17.7 4.4L19.6 6.3L17.9 8.3L18.8 10.4L21.4 10.6L21.4 13.4L18.8 13.6L17.9 15.7L19.6 17.7L17.7 19.6L15.7 17.9L13.6 18.8L13.4 21.4L10.6 21.4L10.4 18.8L8.3 17.9L6.3 19.6L4.4 17.7L6.1 15.7L5.2 13.6L2.6 13.4L2.6 10.6L5.2 10.4L6.1 8.3L4.4 6.3L6.3 4.4L8.3 6.1z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  /** 戻る */
  back: () => (
    <>
      <path d="M15 5l-7 7 7 7" />
    </>
  ),
  /** 行の右の矢印 */
  next: () => (
    <>
      <path d="M9.5 6l6 6-6 6" />
    </>
  ),
  /** 編集 */
  edit: () => (
    <>
      <path d="M4 20l1-4L16 5l3 3L8 19zM13.5 7.5l3 3" />
    </>
  ),
  /** 今日やった、保存 */
  check: () => (
    <>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </>
  ),
  /** すべて */
  all: () => (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </>
  ),
  /** 保証 */
  shield: () => (
    <>
      <path d="M12 3l7.5 3v5.5c0 4.5-3 7.5-7.5 9.5-4.5-2-7.5-5-7.5-9.5V6zM8.5 12l2.5 2.5 4.5-5" />
    </>
  ),
  /** 検索 */
  search: () => (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  /** 写真 */
  cam: () => (
    <>
      <path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </>
  ),
  /** カレンダー */
  cal: () => (
    <>
      <rect x="4" y="5.5" width="16" height="15" rx="2.5" />
      <path d="M4 10h16M8.5 3v4M15.5 3v4" />
    </>
  ),
  /** 説明書 */
  book: () => (
    <>
      <path d="M4 5c3-1.5 6-1 8 1 2-2 5-2.5 8-1v14c-3-1.5-6-1-8 1-2-2-5-2.5-8-1zM12 6v14" />
    </>
  ),
  /** 書き出す */
  up: () => (
    <>
      <path d="M12 15V4M8 8l4-4 4 4M5 14v6h14v-6" />
    </>
  ),
  /** 読み込む */
  down: () => (
    <>
      <path d="M12 4v11M8 11l4 4 4-4M5 14v6h14v-6" />
    </>
  ),
  /** 削除 */
  trash: () => (
    <>
      <path d="M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13" />
    </>
  ),
};

export type IconName = keyof typeof SHAPES;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {SHAPES[name]()}
    </svg>
  );
}
