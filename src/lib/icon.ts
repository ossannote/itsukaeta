/** 名前に含まれる言葉と、アイコン。上から順に調べ、最初に合ったものを使う */
const WORDS = [
  ['filter', ['フィルター']],
  ['brush', ['歯ブラシ']],
  ['rice', ['炊飯']],
  ['water', ['浄水', 'カートリッジ', '水']],
  ['puri', ['空気清浄', '加湿', '除湿', 'エアコン']],
  ['dry', ['ドライヤー']],
  ['weed', ['除草', '肥料', '庭', '植木']],
] as const;

export type ItemIcon = (typeof WORDS)[number][0] | 'box' | 'loop';

/** 品物の名前からアイコンを決める。半角のカタカナも同じ言葉として扱う */
export function iconFor(name: string, kind: 'purchase' | 'task'): ItemIcon {
  const text = name.normalize('NFKC');
  const hit = WORDS.find(([, words]) => words.some((w) => text.includes(w)));
  return hit?.[0] ?? (kind === 'purchase' ? 'box' : 'loop');
}
