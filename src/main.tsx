import { render } from 'preact';
import { App } from './app';
import { Store } from './lib/store';
import './style.css';

const root = document.getElementById('app')!;

function fail(text: string) {
  render(
    <main class="page">
      <h1 class="solo">いつかえた</h1>
      <p>{text}</p>
      <button class="btn fill" type="button" onClick={() => location.reload()}>
        開き直す
      </button>
    </main>,
    root,
  );
}

Store.open(() => location.reload()).then(
  (store) => {
    render(<App store={store} />, root);
    const tick = () => document.visibilityState === 'visible' && void store.refresh();
    document.addEventListener('visibilitychange', tick);
    setInterval(() => store.tick(), 30_000);
  },
  (e) => {
    console.error(e);
    fail('データの保存場所を開けませんでした。プライベートブラウズを使っている場合は、通常の画面で開いてください。');
  },
);
