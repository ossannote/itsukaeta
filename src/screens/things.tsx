import { useState } from 'preact/hooks';
import { useApp } from '../context';
import { formatShort } from '../lib/date';
import { logsOf, remaining, search, searchTasks, warrantyUntil, type Purchase } from '../lib/model';
import { go } from '../lib/router';
import { TaskRow } from './soon';
import { DueCell, Field, Nav, Plate, Row, Section } from '../ui';

/** 詳細から戻ったときに同じ検索結果を見せるため、画面の外に持つ */
let lastQuery = '';

export function ThingsScreen() {
  const { data } = useApp();
  const [query, setQuery] = useState(lastQuery);
  const items = search(data.purchases, query).map((p) => ({ p, until: warrantyUntil(p) }));
  const searching = !!query.trim();
  // ふだんは「そろそろ」に出ているので、探しているときだけ見せる
  const tasks = searching
    ? searchTasks(data.tasks, data.purchases, query)
        .map((task) => ({ task, lastOn: logsOf(data.logs, task.id)[0]?.doneOn ?? data.now }))
        .sort((a, b) => a.task.name.localeCompare(b.task.name, 'ja'))
    : [];
  const found = items.length + tasks.length;
  const byDue = (a: { until: string | null }, b: { until: string | null }) => (a.until! < b.until! ? -1 : 1);
  const active = items.filter((x) => x.until && x.until >= data.now).sort(byDue);
  const expired = items.filter((x) => x.until && x.until < data.now).sort((a, b) => -byDue(a, b));
  const unknown = items.filter((x) => !x.until).sort((a, b) => (a.p.purchasedOn < b.p.purchasedOn ? 1 : -1));
  const maker = (p: Purchase) => [p.maker, p.model].filter(Boolean).join('・');

  const group = (title: string, list: typeof items, cell: (until: string | null) => preact.ComponentChild, sub: (x: (typeof items)[0]) => string) =>
    list.length > 0 && (
      <Section title={title} count={`${list.length}件`}>
        <ul class="rows">
          {list.map((x) => (
            <Row key={x.p.id} href={`purchase/${x.p.id}`} cell={cell(x.until)} title={x.p.name} sub={sub(x)} />
          ))}
        </ul>
      </Section>
    );

  return (
    <>
      <main class="page">
        <Plate title="買ったもの" sub="家電などの保証と控え">
          <strong>{data.purchases.length}件</strong>
        </Plate>
        {data.purchases.length + data.tasks.length > 0 && (
          <Field
            label="さがす（買ったもの・くり返すこと）"
            type="search"
            autocomplete="off"
            autocapitalize="none"
            value={query}
            onValue={(v) => setQuery((lastQuery = v))}
          />
        )}
        {data.purchases.length + data.tasks.length > 0 && searching && (
          <p class="hint" role="status">
            {found ? `${found}件見つかりました。` : '見つかりませんでした。言葉を短くするか、変えてみてください。'}
          </p>
        )}
        {!data.purchases.length && !searching && (
          <div class="empty">
            <p>買ったものを登録すると、保証の期限や型番をここで確かめられます。</p>
            <button class="btn fill wide" type="button" onClick={() => go('add')}>
              登録する
            </button>
          </div>
        )}
        {group('保証期間中', active, (u) => <DueCell r={remaining(u!, data.now)} />, (x) => maker(x.p) || `${formatShort(x.until!, data.now)}まで`)}
        {group(
          '保証が切れたもの',
          expired,
          () => <DueCell r={{ lead: '保証', main: '終了', tail: '' }} />,
          (x) => [maker(x.p), `${formatShort(x.until!, data.now)}まで`].filter(Boolean).join('・'),
        )}
        {group('保証の記録なし', unknown, () => <DueCell r={{ lead: '保証', main: '―', tail: '' }} />, (x) =>
          [maker(x.p), `${formatShort(x.p.purchasedOn, data.now)}に購入`].filter(Boolean).join('・'),
        )}
        {tasks.length > 0 && (
          <Section title="くり返すこと" count={`${tasks.length}件`}>
            <ul class="rows">
              {tasks.map((x) => (
                <TaskRow key={x.task.id} {...x} />
              ))}
            </ul>
          </Section>
        )}
      </main>
      <Nav current="things" />
    </>
  );
}
