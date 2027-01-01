import { useSyncExternalStore } from 'react';
import { stockOf } from '../engine/stocks';

export type Route =
  | { page: 'market' }
  | { page: 'stock'; code: string; side?: 'buy' | 'sell' }
  | { page: 'portfolio' };

const LAST = 'shapan.lastStock';

export function parse(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page, code] = path.split('/');
  if (page === 'portfolio') return { page };
  if (page === 'stock') {
    const side = new URLSearchParams(query).get('side');
    return {
      page,
      code: stockOf(code ?? '') ? code : lastStock(),
      side: side === 'buy' || side === 'sell' ? side : undefined,
    };
  }
  return { page: 'market' };
}

export function lastStock(): string {
  try {
    const c = sessionStorage.getItem(LAST);
    if (c && stockOf(c)) return c;
  } catch {
    // 存储不可用时退回默认股票
  }
  return '600519';
}

export function rememberStock(code: string) {
  try {
    sessionStorage.setItem(LAST, code);
  } catch {
    // 忽略：只影响导航栏“个股”的默认目标
  }
}

export const stockHref = (code: string, side?: 'buy' | 'sell') => `#/stock/${code}${side ? `?side=${side}` : ''}`;
export const go = (href: string) => {
  location.hash = href;
};

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};
export const useHash = () => useSyncExternalStore(subscribe, () => location.hash);
