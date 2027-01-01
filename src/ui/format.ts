const group = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat('zh-CN');

export const px = (cents: number) => (cents / 100).toFixed(2);
export const px3 = (cents: number) => (cents / 100).toFixed(3);
export const money = (cents: number) => group.format(Math.round(cents) / 100);
export const signed = (cents: number) => (Math.round(cents) > 0 ? '+' : '') + money(cents);
export const pct = (x: number, digits = 2) => `${(x * 100).toFixed(digits)}%`;
export const spct = (x: number) => {
  const s = pct(x);
  return s === '-0.00%' ? '0.00%' : x > 0 && s !== '0.00%' ? `+${s}` : s;
};
export const spx = (cents: number) => (cents > 0 ? '+' : '') + px(cents);
export const shares = (n: number) => int.format(n);

const big = (x: number) => {
  const a = Math.abs(x);
  if (a >= 1e12) return `${(x / 1e12).toFixed(2)}万亿`;
  if (a >= 1e8) return `${(x / 1e8).toFixed(2)}亿`;
  if (a >= 1e4) return `${(x / 1e4).toFixed(a >= 1e6 ? 1 : 2)}万`;
  return int.format(Math.round(x));
};
/** 成交量，手 */
export const lots = (n: number) => big(n);
/** 成交额，分 → 元 */
export const amount = (cents: number) => big(cents / 100);

/** 红涨绿跌 */
export const tone = (x: number) => (x > 0 ? 'up' : x < 0 ? 'down' : 'flat');
