import { useState } from 'preact/hooks';
import { useApp } from '../context';
import { Icon } from '../icons';
import { formatShort } from '../lib/date';
import { leftRatio, remaining, search, searchTasks, warrantyUntil, type Purchase } from '../lib/model';
import { go } from '../lib/router';
import { TaskRow } from './soon';
import { Head, ItemIcon, Left, Nav, Row, SearchField, Section } from '../ui';

/** 詳細から戻ったときに同じ検索結果を見せるため、画面の外に持つ */
let lastQuery = '';

export function ThingsScreen() {
  const { data } = useApp();
  const [query, setQuery] = useState(lastQuery);
  const items = search(data.purchases, query).map((p) => ({ p, until: warrantyUntil(p) }));
  const searching = !!query.trim();
  // ふだんは「そろそろ」に出ているので、探しているときだけ見せる
  const tasks = searching
    ? searchTasks(data.tasks, data.purchases, query).sort((a, b) => a.name.localeCompare(b.name, 'ja'))
    : [];
  const found = items.length + tasks.length;
  const byDue = (a: { until: string | null }, b: { until: string | null }) => (a.until! < b.until! ? -1 : 1);
  const active = items.filter((x) => x.until && x.until >= data.now).sort(byDue);
  const expired = items.filter((x) => x.until && x.until < data.now).sort((a, b) => -byDue(a, b));
  const unknown = items.filter((x) => !x.until).sort((a, b) => (a.p.purchasedOn < b.p.purchasedOn ? 1 : -1));
  const maker = (p: Purchase) => [p.maker, p.model].filter(Boolean).join(' ');

  const group = (title: string, list: typeof items, look: (x: (typeof items)[0]) => Pick<Parameters<typeof Row>[0], 'left' | 'tone' | 'sub' | 'gauge'>, gray = false) =>
    list.length > 0 && (
      <Section title={title} count={`${list.length}件`}>
        <ul class="card rows">
          {list.map((x) => (
            <Row key={x.p.id} href={`purchase/${x.p.id}`} icon={<ItemIcon name={x.p.name} kind="purchase" big gray={gray} />} title={x.p.name} {...look(x)} />
          ))}
        </ul>
      </Section>
    );

  return (
    <>
      <main class="page">
        <Head title="買ったもの" sub={`${data.purchases.length}件`} />
        {data.purchases.length + data.tasks.length > 0 && (
          <SearchField
            label="さがす（買ったもの・くり返すこと）"
            placeholder="名前・メーカー・型番・メモ"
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
          <div class="card stack">
            <p>買ったものを登録すると、保証の期限や型番をここで確かめられます。</p>
            <button class="btn fill wide" type="button" onClick={() => go('add')}>
              <Icon name="plus" />
              登録する
            </button>
          </div>
        )}
        {group('保証期間中', active, ({ p, until }) => ({
          left: <Left r={remaining(until!, data.now)} />,
          tone: 'act',
          sub: maker(p) || `${formatShort(until!, data.now)}まで`,
          gauge: leftRatio(p.purchasedOn, until!, data.now),
        }))}
        {group(
          '保証が切れたもの',
          expired,
          ({ p, until }) => ({ left: '終了', sub: [maker(p), `${formatShort(until!, data.now)}まで`].filter(Boolean).join('、') }),
          true,
        )}
        {group('保証の記録なし', unknown, ({ p }) => ({ sub: [maker(p), `${formatShort(p.purchasedOn, data.now)}に購入`].filter(Boolean).join('、') }))}
        {tasks.length > 0 && (
          <Section title="くり返すこと" count={`${tasks.length}件`}>
            <ul class="card rows">
              {tasks.map((t) => (
                <TaskRow key={t.id} task={t} sub={data.purchases.find((p) => p.id === t.purchaseId)?.name} />
              ))}
            </ul>
          </Section>
        )}
      </main>
      <Nav current="things" />
    </>
  );
}
