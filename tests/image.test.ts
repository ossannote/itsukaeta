import { expect, it } from 'vitest';
import { fit } from '../src/lib/image';

it.each([
  ['iPhone の縦写真', 3024, 4032, 1800, 2400],
  ['iPhone の横写真', 4032, 3024, 2400, 1800],
  ['小さい画像は拡大しない', 800, 600, 800, 600],
  ['縦に長いレシートは幅1200を保つ', 1500, 7500, 1200, 6000],
])('%s', (_n, w, h, ew, eh) => expect(fit(w, h)).toEqual({ width: ew, height: eh }));

it('極端に長い画像や4800万画素でも、iPhone で扱える大きさに収まる', () => {
  for (const [w, h] of [[2000, 40000], [6048, 8064], [12000, 9000]] as const) {
    const s = fit(w, h);
    expect(s.width * s.height).toBeLessThanOrEqual(12_100_000);
    expect(Math.max(s.width, s.height)).toBeLessThanOrEqual(8000);
  }
});
