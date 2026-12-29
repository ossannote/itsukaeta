import { useState } from 'preact/hooks';
import { useApp } from '../context';
import { Icon } from '../icons';
import { calendarRows, toIcs, type Alarm } from '../lib/ics';
import { handOver } from '../lib/share';
import { Dialog, Segments } from '../ui';

/** カレンダー用ファイルの書き出し。rowKey があればその1件、なければ全部 */
export function CalendarButton({ rowKey, text, label, look = '' }: { rowKey?: string; text: string; /** text だけでは足りないときの、読み上げる名前 */ label?: string; look?: string }) {
  const { data, notify } = useApp();
  const [open, setOpen] = useState(false);
  const [alarm, setAlarm] = useState<Alarm>('none');
  const rows = calendarRows(data, data.now, rowKey);

  async function save() {
    setOpen(false);
    try {
      const name = `itsukaeta-calendar-${data.now}.ics`;
      const file = new File([toIcs(data, rows, data.now, alarm)], name, { type: 'text/calendar' });
      const result = await handOver(file);
      if (result === 'done') notify(`予定${rows.length}件のファイルを書き出しました。`);
      if (result === 'ask') notify('共有画面を開けませんでした。もう一度お試しください。');
    } catch (e) {
      console.error(e);
      notify('書き出せませんでした。もう一度お試しください。');
    }
  }
  return (
    <>
      <button class={`btn wide ${look}`} type="button" aria-label={label} disabled={!rows.length} onClick={() => setOpen(true)}>
        <Icon name="cal" />
        {text}
      </button>
      {open && (
        <Dialog title={rowKey ? 'カレンダー用に書き出す' : `予定${rows.length}件を書き出す`} ok="書き出す" onOk={() => void save()} onCancel={() => setOpen(false)}>
          <Segments
            label="カレンダーからの通知（朝9時）"
            value={alarm}
            options={[
              ['none', 'なし'],
              ['day', '当日'],
              ['before', '前日'],
              ['week', '1週前'],
            ]}
            onValue={setAlarm}
          />
          <p class="hint">
            次の1回だけを終日の予定にします。過ぎている作業は今日の予定になります。あとで記録を変えても、カレンダーの予定は自動では変わりません。
          </p>
          <p class="hint">
            iPhoneでは「ファイル」に保存して開きます。カレンダーに入れられないときは、共有画面から「メール」で自分あてに送り、届いたメールの添付を開いてください。{!rowKey && 'まとめて入れられないときは、各項目の詳細から1件ずつ書き出せます。'}
          </p>
        </Dialog>
      )}
    </>
  );
}
