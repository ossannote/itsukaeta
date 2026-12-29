import { describe, expect, it } from 'vitest';
import { iconFor } from '../src/lib/icon';

describe('名前からアイコンを選ぶ', () => {
  it.each([
    ['フィルター掃除', 'filter'],
    ['ﾌｨﾙﾀｰ', 'filter'],
    ['歯ブラシ', 'brush'],
    ['ハブラシ', 'brush'],
    ['はぶらし', 'brush'],
    ['リモコンの電池', 'battery'],
    ['電球', 'bulb'],
    ['冷蔵庫', 'fridge'],
    ['洗濯機', 'washer'],
    ['衣類乾燥機', 'washer'],
    ['掃除機', 'vacuum'],
    ['電子レンジ', 'oven'],
    ['オーブントースター', 'oven'],
    ['テレビ', 'tv'],
    ['ノートパソコン', 'pc'],
    ['スマホ', 'phone'],
    ['スマートフォン', 'phone'],
    ['炊飯器', 'rice'],
    ['浄水カートリッジ', 'water'],
    ['水やり', 'water'],
    ['空気清浄機', 'puri'],
    ['加湿器', 'puri'],
    ['エアコン', 'puri'],
    ['ドライヤー', 'dry'],
    ['除草剤', 'weed'],
    ['植木の手入れ', 'weed'],
  ])('「%s」は %s', (name, icon) => {
    expect(iconFor(name, 'task')).toBe(icon);
    expect(iconFor(name, 'purchase')).toBe(icon);
  });
  it('いくつも合うときは、表の上のものを使う', () => {
    expect(iconFor('空気清浄機のフィルター', 'task')).toBe('filter');
    expect(iconFor('加湿器の水の交換', 'task')).toBe('water');
    expect(iconFor('掃除機のフィルター', 'task')).toBe('filter');
    expect(iconFor('テレビのリモコンの電池', 'task')).toBe('battery');
    expect(iconFor('冷蔵庫の製氷機の水', 'task')).toBe('fridge');
  });
  it('どれにも合わないときは、種類で決める', () => {
    expect(iconFor('本棚', 'purchase')).toBe('box');
    expect(iconFor('シーツの交換', 'task')).toBe('loop');
    expect(iconFor('オレンジの箱', 'purchase')).toBe('box');
  });
});
