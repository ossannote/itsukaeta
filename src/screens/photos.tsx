import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useApp } from '../context';
import { formatLong, today } from '../lib/date';
import { addPhoto, deletePhoto, loadImage, setPhotoKind } from '../lib/db';
import { shrink } from '../lib/image';
import { PHOTO_KINDS, photoKindText, type PhotoKind } from '../lib/model';
import { back, go } from '../lib/router';
import { messageOf, requestPersistence } from '../lib/store';
import { Dialog, Section, Segments, TopBar } from '../ui';
import { Missing } from './detail';

/** 画像を表示用のURLにする。写真の中身は変わらないので、id が同じ間は作り直さない */
function useImageUrl(id: string, data: ArrayBuffer | null | undefined): string | undefined {
  const url = useMemo(() => (data ? URL.createObjectURL(new Blob([data], { type: 'image/jpeg' })) : undefined), [id, !!data]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return url;
}

function Thumb({ id, thumb, text }: { id: string; thumb: ArrayBuffer; text: string }) {
  const url = useImageUrl(id, thumb);
  return (
    <a class="thumb" href={`#/photo/${id}`} onClick={(e) => (e.preventDefault(), go(`photo/${id}`))}>
      <img src={url} alt="" width={320} height={320} />
      <span>{text}</span>
    </a>
  );
}

export function PhotoSection({ purchaseId }: { purchaseId: string }) {
  const { data, store, notify } = useApp();
  const [asking, setAsking] = useState(false);
  const [kind, setKind] = useState<PhotoKind>('receipt');
  const [progress, setProgress] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const photos = data.photos.filter((p) => p.purchaseId === purchaseId);

  async function add(files: File[]) {
    if (!files.length) return;
    let done = 0;
    try {
      for (const file of files) {
        setProgress(`写真を保存しています（${done + 1}/${files.length}）…`);
        const { image, thumb, width, height } = await shrink(file);
        const photo = { id: crypto.randomUUID(), purchaseId, kind, width, height, bytes: image.byteLength, thumb, createdAt: Date.now() };
        await store.run((db) => addPhoto(db, photo, image));
        done++;
      }
      notify(`写真を${done}枚保存しました。`);
      void requestPersistence();
    } catch (e) {
      notify(`${done ? `${done}枚は保存しました。` : ''}${messageOf(e)}`);
    } finally {
      setProgress('');
    }
  }

  return (
    <Section title="写真" count={`${photos.length}枚`}>
      <div class="thumbs">
        {photos.map((p) => (
          <Thumb key={p.id} id={p.id} thumb={p.thumb} text={photoKindText(p.kind)} />
        ))}
        <button class="thumb add" type="button" disabled={!!progress} onClick={() => setAsking(true)}>
          <svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 4v24M4 16h24" />
          </svg>
          <span>写真を追加</span>
        </button>
      </div>
      <p class="hint" role="status">
        {progress}
      </p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="写真のファイル"
        onChange={(e) => {
          const files = [...(e.currentTarget.files ?? [])];
          e.currentTarget.value = '';
          void add(files);
        }}
      />
      {asking && (
        <Dialog
          title="写真を追加"
          ok="写真を選ぶ"
          onOk={() => {
            input.current!.click();
            setAsking(false);
          }}
          onCancel={() => setAsking(false)}
        >
          <Segments label="種類" value={kind} options={PHOTO_KINDS} onValue={setKind} />
          <p class="hint">まとめて何枚でも選べます。文字が読める大きさに縮めて、この端末の中に保存します。撮影場所の情報は残しません。</p>
        </Dialog>
      )}
    </Section>
  );
}

export function PhotoScreen({ id }: { id: string }) {
  const { data, store, notify } = useApp();
  const photo = data.photos.find((p) => p.id === id);
  const [image, setImage] = useState<ArrayBuffer | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [ask, setAsk] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const url = useImageUrl(id, image);

  useEffect(() => {
    let live = true;
    loadImage(store.db, id).then(
      (x) => live && (x ? setImage(x) : setFailed(true)),
      () => live && setFailed(true),
    );
    return () => void (live = false);
  }, [id]);

  if (!photo) return <Missing />;
  const text = photoKindText(photo.kind);

  /** 押した場所が画面の中央に来るように拡大する */
  function toggle(e: MouseEvent) {
    const box = frame.current!;
    const img = box.querySelector('img')!.getBoundingClientRect();
    // キーボードで押したときは位置がないので、中央を拡大する
    const x = e.detail ? (e.clientX - img.left) / img.width : 0.5;
    const y = e.detail ? (e.clientY - img.top) / img.height : 0.5;
    setZoom(!zoom);
    if (!zoom) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          box.scrollLeft = x * box.scrollWidth - box.clientWidth / 2;
          box.scrollTop = y * box.scrollHeight - box.clientHeight / 2;
        }),
      );
    }
  }
  return (
    <>
      <main class="page">
        <TopBar title={text}>
          <button class="btn danger" type="button" onClick={() => setAsk(true)}>
            削除
          </button>
        </TopBar>
        {failed && <p>写真を読み込めませんでした。</p>}
        <div class={`viewer ${zoom ? 'zoom' : ''}`} ref={frame}>
          {url && (
            <button type="button" aria-label={zoom ? '全体を表示' : '拡大'} onClick={toggle}>
              <img src={url} alt={`${text}の写真`} width={photo.width} height={photo.height} />
            </button>
          )}
        </div>
        <p class="hint">押すと拡大します。{formatLong(today(new Date(photo.createdAt)))}に保存</p>
      </main>
      <div class="bottom">
        <Segments
          label="写真の種類"
          hideLabel
          value={photo.kind}
          options={PHOTO_KINDS}
          onValue={(kind) => void store.run((db) => setPhotoKind(db, id, kind)).catch((e) => notify(messageOf(e)))}
        />
      </div>
      {ask && (
        <Dialog
          title="写真を削除しますか？"
          ok="削除する"
          danger
          onCancel={() => setAsk(false)}
          onOk={() => {
            setAsk(false);
            back();
            store.run((db) => deletePhoto(db, id)).then(
              () => notify('写真を削除しました。', true),
              (e) => notify(messageOf(e)),
            );
          }}
        >
          <p>元に戻せません。</p>
        </Dialog>
      )}
    </>
  );
}
