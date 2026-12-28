import { UserError } from './errors';

/** 長辺の目安。レシートの小さな文字が読める大きさ */
const LONG = 2400;
/** 縦に長いレシートで横幅が細くなりすぎないよう、短辺はこれを下回らせない */
const SHORT = 1200;
/** iPhone の canvas が扱える面積（約1677万画素）に余裕を持たせる */
const MAX_PIXELS = 12_000_000;
const THUMB = 320;

export function fit(width: number, height: number): { width: number; height: number } {
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  const scale = Math.min(1, Math.max(LONG / long, SHORT / short), Math.sqrt(MAX_PIXELS / (width * height)), 8000 / long);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function decode(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  return new Promise<HTMLImageElement>((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new UserError('この画像は読み込めませんでした。写真（JPEG、PNGなど）を選んでください。'));
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

async function draw(source: CanvasImageSource, width: number, height: number, quality: number, crop?: [number, number, number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new UserError('画像を縮小できませんでした。アプリを開き直してください。');
  g.fillStyle = '#fff'; // 透明な PNG は白地にする
  g.fillRect(0, 0, width, height);
  g.imageSmoothingQuality = 'high';
  if (crop) g.drawImage(source, ...crop, 0, 0, width, height);
  else g.drawImage(source, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  canvas.width = canvas.height = 0; // iPhone で画像用のメモリを早く手放す
  if (!blob) throw new UserError('画像を縮小できませんでした。写真を減らして、もう一度お試しください。');
  return blob.arrayBuffer();
}

/** 保存用に縮小し、JPEG に描き直す。描き直すので、撮影場所などの付加情報は残らない */
export async function shrink(file: Blob) {
  const img = await decode(file);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (!w || !h) throw new UserError('この画像は読み込めませんでした。');
  const size = fit(w, h);
  const image = await draw(img, size.width, size.height, 0.82);
  const side = Math.min(w, h);
  const thumb = await draw(img, THUMB, THUMB, 0.75, [(w - side) / 2, (h - side) / 2, side, side]);
  return { ...size, image, thumb };
}
