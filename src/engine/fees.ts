/** A 股交易费用，金额单位均为“分”。 */
export const COMMISSION_MIN = 500;
/** 每 10 万元成交额对应的费用（元）：佣金万 2.5、印花税万 5、过户费万 0.1 */
const COMMISSION = 25;
const STAMP = 50;
const TRANSFER = 1;

export interface Fees {
  commission: number;
  stamp: number;
  transfer: number;
}

export const ZERO_FEES: Fees = { commission: 0, stamp: 0, transfer: 0 };
export const feeTotal = (f: Fees) => f.commission + f.stamp + f.transfer;
export const addFees = (a: Fees, b: Fees): Fees => ({
  commission: a.commission + b.commission,
  stamp: a.stamp + b.stamp,
  transfer: a.transfer + b.transfer,
});
export const subFees = (a: Fees, b: Fees): Fees => ({
  commission: a.commission - b.commission,
  stamp: a.stamp - b.stamp,
  transfer: a.transfer - b.transfer,
});

/** 整数运算后再四舍五入到分，避免 0.00025 之类的小数在 .5 边界上出错。 */
const bp = (amount: number, per100k: number) => Math.round((amount * per100k) / 100_000);

/**
 * 按一笔委托的累计成交额计费：佣金万 2.5、最低 5 元；印花税万 5 只在卖出收；过户费万 0.1 双向。
 * 分多次成交时，每次收取累计费用的增量，所以 5 元最低佣金一笔委托只收一次。
 */
export function calcFees(side: 'buy' | 'sell', amount: number): Fees {
  if (amount <= 0) return ZERO_FEES;
  return {
    commission: Math.max(COMMISSION_MIN, bp(amount, COMMISSION)),
    stamp: side === 'sell' ? bp(amount, STAMP) : 0,
    transfer: bp(amount, TRANSFER),
  };
}
