import { create } from 'zustand';
import {
  advance, cancelOrder, emptyAccount, placeOrder, PRINCIPAL, yuan, type Account, type Order, type OrderRequest,
} from '../engine/account';
import { allQuotes, type Quote } from '../engine/market';
import { sampleAccount } from '../engine/seed';
import { mustStock, stockOf } from '../engine/stocks';

const KEY = 'shapan.v1';
const DEFAULT_WATCH = ['600519', '300750', '600036', '002594', '300308', '601899', '002230', '600900'];

interface Saved {
  account: Account;
  watch: string[];
  t1: boolean;
}

export interface Toast {
  id: number;
  tone: 'buy' | 'sell' | 'info' | 'error';
  title: string;
  detail?: string;
}

interface AppState extends Saved {
  /** 全站共用的行情时刻，所有界面都取这一秒的数据 */
  sec: number;
  quotes: Map<string, Quote>;
  toasts: Toast[];
  storageOk: boolean;
  tick(): void;
  syncFromStorage(): void;
  place(req: OrderRequest): boolean;
  cancel(id: number): void;
  cancelAll(): void;
  toggleWatch(code: string): void;
  setT1(on: boolean): void;
  reset(kind: 'sample' | 'cash'): void;
  toast(t: Omit<Toast, 'id'>): void;
  dismiss(id: number): void;
}

const nowSec = () => Math.floor(Date.now() / 1000);

function read(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Saved;
    const a = v.account;
    const valid =
      a?.principal === PRINCIPAL &&
      Number.isInteger(a.cash) &&
      Array.isArray(a.orders) &&
      Array.isArray(a.trades) &&
      typeof a.positions === 'object' &&
      [...a.orders, ...a.trades, ...Object.values(a.positions)].every((x) => stockOf(x.code));
    if (!valid) return null;
    return { account: a, watch: (v.watch ?? DEFAULT_WATCH).filter((c) => stockOf(c)), t1: v.t1 !== false };
  } catch {
    return null;
  }
}

function write(s: Saved): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ account: s.account, watch: s.watch, t1: s.t1 }));
    return true;
  } catch {
    return false;
  }
}

const describe = (o: Order) =>
  `${o.side === 'buy' ? '买入' : '卖出'} ${mustStock(o.code).name} ${o.qty.toLocaleString()} 股`;
const avgPrice = (o: Order) => (o.amount / o.filled / 100).toFixed(o.amount % o.filled ? 3 : 2);

let toastId = 0;

export const useApp = create<AppState>()((set, get) => {
  const sec = nowSec();
  const saved = read();
  const initial: Saved = saved ?? { account: sampleAccount(sec), watch: DEFAULT_WATCH, t1: true };
  const storageOk = write(initial);

  /** 先取存储里的最新数据再修改，避免多个标签页互相覆盖 */
  const mutate = (fn: (s: Saved) => Partial<Saved>) => {
    const { account, watch, t1 } = get();
    const cur = read() ?? { account, watch, t1 };
    const next = { ...cur, ...fn(cur) };
    set({ ...next, storageOk: write(next) });
  };

  const notifyFills = (before: Account, after: Account) => {
    const ids = new Set(after.trades.slice(before.trades.length).map((t) => t.orderId));
    for (const o of after.orders)
      if (ids.has(o.id))
        get().toast({
          tone: o.side,
          title: o.status === 'filled' ? '挂单已全部成交' : '挂单部分成交',
          detail: `${describe(o)}，已成 ${o.filled.toLocaleString()} 股，均价 ${avgPrice(o)}`,
        });
  };

  return {
    ...initial,
    sec,
    quotes: allQuotes(sec),
    toasts: [],
    storageOk,

    tick() {
      const t = nowSec();
      if (t === get().sec) return;
      set({ sec: t, quotes: allQuotes(t) });
      const before = get().account;
      if (advance(before, t) === before) return;
      mutate((s) => {
        const after = advance(s.account, t);
        notifyFills(s.account, after);
        return { account: after };
      });
    },

    syncFromStorage() {
      const s = read();
      if (s) set(s);
    },

    place(req) {
      let ok = false;
      const t = get().sec;
      mutate((s) => {
        const r = placeOrder(advance(s.account, t), req, { sec: t, t1: s.t1 });
        if (!r.ok) {
          get().toast({ tone: 'error', title: '委托未提交', detail: r.error });
          return {};
        }
        ok = true;
        const o = r.order;
        const head = describe(o);
        if (o.filled === 0)
          get().toast({ tone: 'info', title: '委托已挂单', detail: `${head}，限价 ${yuan(o.price)}，等待成交` });
        else
          get().toast({
            tone: o.side,
            title: o.status === 'filled' ? '委托已成交' : o.status === 'open' ? '部分成交，剩余挂单' : '部分成交，剩余撤销',
            detail: `${head}，已成 ${o.filled.toLocaleString()} 股，均价 ${avgPrice(o)}`,
          });
        return { account: r.account };
      });
      return ok;
    },

    cancel(id) {
      const t = get().sec;
      mutate((s) => {
        const a = advance(s.account, t);
        const o = a.orders.find((x) => x.id === id);
        if (o?.status === 'open') get().toast({ tone: 'info', title: '已撤单', detail: describe(o) });
        else get().toast({ tone: 'error', title: '无法撤单', detail: '该委托已经成交或撤销' });
        return { account: cancelOrder(a, id, t) };
      });
    },

    cancelAll() {
      const t = get().sec;
      mutate((s) => {
        let a = advance(s.account, t);
        const open = a.orders.filter((o) => o.status === 'open');
        for (const o of open) a = cancelOrder(a, o.id, t);
        get().toast({ tone: 'info', title: `已撤销 ${open.length} 笔委托` });
        return { account: a };
      });
    },

    toggleWatch(code) {
      mutate((s) => ({
        watch: s.watch.includes(code) ? s.watch.filter((c) => c !== code) : [...s.watch, code],
      }));
    },

    setT1(on) {
      mutate(() => ({ t1: on }));
    },

    reset(kind) {
      const t = get().sec;
      mutate(() => ({ account: kind === 'sample' ? sampleAccount(t) : emptyAccount(t) }));
      get().toast({
        tone: 'info',
        title: '账户已重置',
        detail: kind === 'sample' ? '初始资金 100 万，已恢复示例持仓' : '初始资金 100 万，空仓',
      });
    },

    toast(t) {
      const id = ++toastId;
      set((s) => ({ toasts: [...s.toasts, { ...t, id }].slice(-4) }));
      setTimeout(() => get().dismiss(id), t.tone === 'error' ? 6000 : 4000);
    },

    dismiss(id) {
      set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
    },
  };
});

/** 在每个整秒边界推进行情；切回前台时立即追上。 */
export function startClock(): () => void {
  let timer = 0;
  const loop = () => {
    useApp.getState().tick();
    timer = window.setTimeout(loop, 1000 - (Date.now() % 1000) + 5);
  };
  const onVisible = () => {
    if (!document.hidden) useApp.getState().tick();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) useApp.getState().syncFromStorage();
  };
  loop();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('storage', onStorage);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('storage', onStorage);
  };
}
