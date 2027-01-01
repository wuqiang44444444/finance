import type { ReactNode } from 'react';
import {
  availableCash, LOT, marketBuyRef, maxBuyQty, sellable, sweep, validateOrder, type OrderSide, type OrderType,
} from '../engine/account';
import { calcFees, feeTotal } from '../engine/fees';
import type { Book, Quote } from '../engine/market';
import type { Stock } from '../engine/stocks';
import { dayOf } from '../engine/time';
import { useApp } from '../state/store';
import { Seg } from './common';
import { money, px, px3, shares, signed, tone } from './format';

export interface OrderForm {
  side: OrderSide;
  type: OrderType;
  /** 元，用户正在输入的原文 */
  price: string;
  qty: string;
}

const TYPES = [['limit', '限价'], ['market', '市价']] as const;
const FRACTIONS = [[1, '全部'], [2, '1/2'], [3, '1/3'], [4, '1/4']] as const;

export const toCents = (s: string) => {
  const n = Number(s);
  return s.trim() && Number.isFinite(n) ? Math.round(n * 100) : 0;
};

export function OrderPanel({
  stock, q, book, form, onChange, onPlaced,
}: {
  stock: Stock;
  q: Quote;
  book: Book;
  form: OrderForm;
  onChange: (f: OrderForm) => void;
  onPlaced?: () => void;
}) {
  const { account, sec, t1, place } = useApp();
  const buy = form.side === 'buy';
  const market = form.type === 'market';
  const price = toCents(form.price);
  const qty = Number.isInteger(Number(form.qty)) ? Number(form.qty) : 0;
  const set = (p: Partial<OrderForm>) => onChange({ ...form, ...p });

  const cash = availableCash(account);
  const hold = sellable(account, stock.code, dayOf(sec), t1);
  const position = account.positions[stock.code];
  const maxQty = buy ? maxBuyQty(cash, market ? marketBuyRef(q) : price) : hold.available;

  const fills = market ? sweep(buy ? book.asks : book.bids, qty) : [{ price, qty }];
  const filledQty = fills.reduce((s, f) => s + f.qty, 0);
  const gross = fills.reduce((s, f) => s + f.price * f.qty, 0);
  const fees = calcFees(form.side, gross);
  const total = buy ? gross + feeTotal(fees) : gross - feeTotal(fees);

  const req = { code: stock.code, side: form.side, type: form.type, price: market ? 0 : price, qty };
  const sealed = market && !(buy ? book.asks : book.bids).length;
  const short = market && buy && total > cash;
  const problem =
    validateOrder(account, req, { sec, t1, quote: q, book }) ??
    (sealed ? (buy ? '已封涨停，没有卖盘，市价单无法成交' : '已封跌停，没有买盘，市价单无法成交') : null) ??
    (short ? `可用资金不足：需 ${money(total)}，可用 ${money(cash)}` : null);

  const step = (d: number) => {
    const next = Math.min(q.limitUp, Math.max(q.limitDown, (price || q.last) + d));
    set({ price: px(next) });
  };
  const stepQty = (d: number) => set({ qty: String(Math.max(0, (qty || 0) + d)) });

  const submit = () => {
    if (!problem && place(req)) onPlaced?.();
  };

  return (
    <form
      className={`order ${form.side}`}
      aria-label="交易下单"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="side-tabs" role="group" aria-label="买卖方向">
        <button type="button" className="buy" aria-pressed={buy} onClick={() => set({ side: 'buy' })}>买入</button>
        <button type="button" className="sell" aria-pressed={!buy} onClick={() => set({ side: 'sell' })}>卖出</button>
      </div>

      <div className="order-body">
        <div className="field">
          <span>委托方式</span>
          <Seg label="委托方式" value={form.type} options={TYPES} onChange={(type) => set({ type })} />
        </div>

        <div className="field">
          <label htmlFor="price">委托价格</label>
          {market ? (
            <div className="static">最优五档，剩余撤销</div>
          ) : (
            <Stepper onDown={() => step(-1)} onUp={() => step(1)} name="价格">
              <input id="price" className="num" inputMode="decimal" autoComplete="off" value={form.price}
                onChange={(e) => /^\d{0,6}(\.\d{0,2})?$/.test(e.target.value) && set({ price: e.target.value })} />
            </Stepper>
          )}
        </div>
        {!market && (
          <div className="quick">
            <button type="button" className="down num" onClick={() => set({ price: px(q.limitDown) })}>跌停 {px(q.limitDown)}</button>
            <button type="button" onClick={() => set({ price: px(q.last) })}>现价</button>
            <button type="button" className="up num" onClick={() => set({ price: px(q.limitUp) })}>涨停 {px(q.limitUp)}</button>
          </div>
        )}

        <div className="field">
          <label htmlFor="qty">委托数量</label>
          <Stepper onDown={() => stepQty(-LOT)} onUp={() => stepQty(LOT)} name="数量">
            <input id="qty" className="num" inputMode="numeric" autoComplete="off" value={form.qty}
              onChange={(e) => /^\d{0,7}$/.test(e.target.value) && set({ qty: e.target.value })} />
          </Stepper>
        </div>
        <div className="quick four">
          {FRACTIONS.map(([n, label]) => (
            <button key={n} type="button" disabled={maxQty <= 0}
              onClick={() => set({ qty: String(n === 1 ? maxQty : Math.floor(maxQty / n / LOT) * LOT) })}>
              {n === 1 ? (buy ? '全仓' : '全部') : label}
            </button>
          ))}
        </div>

        <dl className="kv limits">
          {buy ? (
            <>
              <dt>可用资金</dt><dd className="num" data-testid="avail-cash">{money(cash)}</dd>
              <dt title={market ? '市价按最新价上浮 1% 估算，留出价格变动余量' : undefined}>{market ? '可买（上浮1%估算）' : '最多可买'}</dt>
              <dd className="num">{shares(maxQty)} 股</dd>
            </>
          ) : (
            <>
              <dt>持仓 / 可卖</dt>
              <dd className="num" data-testid="sellable">{shares(hold.held)} / {shares(hold.available)} 股</dd>
              {hold.frozen > 0 && (<><dt>卖单冻结</dt><dd className="num">{shares(hold.frozen)} 股</dd></>)}
              {position && (
                <>
                  <dt>成本 / 浮盈</dt>
                  <dd className="num">
                    {px3(position.cost / position.qty)} / <span className={tone(position.qty * q.last - position.cost)}>{signed(position.qty * q.last - position.cost)}</span>
                  </dd>
                </>
              )}
            </>
          )}
        </dl>

        {!buy && hold.locked > 0 && (
          <p className="note" role="note">
            今日买入的 {shares(hold.locked)} 股受 T+1 限制，下一交易日（北京时间 0 点后）才能卖出。可在设置中关闭 T+1。
          </p>
        )}

        <dl className="kv fees" data-testid="fee-box">
          <dt>{market ? '预估成交额' : '委托金额'}</dt><dd className="num">{money(gross)}</dd>
          <dt>佣金<small>万2.5，最低5元</small></dt><dd className="num">{money(fees.commission)}</dd>
          <dt>印花税<small>{buy ? '买入免收' : '万5'}</small></dt><dd className="num">{money(fees.stamp)}</dd>
          <dt>过户费<small>万0.1</small></dt><dd className="num">{money(fees.transfer)}</dd>
          <dt className="sum">{buy ? '预计支出' : '预计到账'}</dt><dd className="num sum">{money(total)}</dd>
        </dl>
        {market && filledQty > 0 && filledQty < qty && (
          <p className="note">当前五档只能成交约 {shares(filledQty)} 股，其余会自动撤销。</p>
        )}

        <button type="submit" className="submit" disabled={!!problem}>
          {buy ? '买入' : '卖出'} {stock.name}
        </button>
        <p className="problem" role="status">{problem}</p>
      </div>
    </form>
  );
}

function Stepper({ onDown, onUp, name, children }: { onDown: () => void; onUp: () => void; name: string; children: ReactNode }) {
  return (
    <div className="stepper">
      <button type="button" aria-label={`减少${name}`} onClick={onDown}>−</button>
      {children}
      <button type="button" aria-label={`增加${name}`} onClick={onUp}>+</button>
    </div>
  );
}
