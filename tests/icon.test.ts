import { describe, expect, it } from 'vitest';
import { iconFor } from '../src/lib/icon';

describe('名前からアイコンを選ぶ', () => {
  it.each([
    ['フィルター掃除', 'filter'],
    ['ﾌｨﾙﾀｰ', 'filter'],
    ['歯ブラシ', 'brush'],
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
  });
  it('どれにも合わないときは、種類で決める', () => {
    expect(iconFor('冷蔵庫', 'purchase')).toBe('box');
    expect(iconFor('電池', 'task')).toBe('loop');
  });
});
