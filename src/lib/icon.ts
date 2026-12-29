/** 名前に含まれる言葉と、アイコン。上から順に調べ、最初に合ったものを使う */
const WORDS = [
  ['filter', ['フィルター']],
  ['brush', ['歯ブラシ', 'ハブラシ', 'はぶらし']],
  // 電池と電球は、家電の名前と一緒に書かれることが多いので、家電より先に調べる
  ['battery', ['電池', 'バッテリー']],
  ['bulb', ['電球', '照明', '蛍光灯']],
  ['fridge', ['冷蔵庫', '冷凍庫']],
  ['washer', ['洗濯', '乾燥機']],
  ['vacuum', ['掃除機']],
  // 「レンジ」だけだと「オレンジ」や「レンジフード」にも合ってしまう
  ['oven', ['電子レンジ', 'オーブン']],
  ['tv', ['テレビ']],
  ['pc', ['パソコン']],
  ['phone', ['スマホ', 'スマートフォン']],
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
