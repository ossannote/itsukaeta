import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Backup } from './lib/backup';
import type { Snapshot, Store } from './lib/store';
import type { Log, Task } from './lib/model';

export interface Pending {
  fileName: string;
  backup: Backup;
}

export interface Ctx {
  data: Snapshot;
  store: Store;
  /** 作業を今日の日付で記録し、取り消しの帯を出す */
  doneToday: (task: Task) => void;
  /** 日付を選んで記録する */
  doneOn: (task: Task) => void;
  /** 記録の日付を直す、または消す */
  editLog: (task: Task, log: Log) => void;
  /** carry は、このあと画面を移るとき。移った先でも知らせを残す */
  notify: (text: string, carry?: boolean) => void;
  pending: Pending | null;
  setPending: (p: Pending | null) => void;
}

export const AppContext = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppContext);
