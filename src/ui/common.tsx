import { memo, useMemo, useState, type ReactNode } from 'react';
import { dayData, type Quote } from '../engine/market';
import type { Stock } from '../engine/stocks';
import { dayOf, dayStart } from '../engine/time';
import { useApp } from '../state/store';
import { px } from './format';

/** 价格变化时短暂加底色。用 key 重新挂载来重启动画。 */
export function Flash({ value, children }: { value: number; children?: ReactNode }) {
  const [st, setSt] = useState({ value, dir: '', n: 0 });
  if (st.value !== value) setSt({ value, dir: value > st.value ? 'flash-up' : 'flash-down', n: st.n + 1 });
  return (
    <span key={st.n} className={`flash ${st.dir}`}>
      {children ?? px(value)}
    </span>
  );
}

const SPARK_POINTS = 56;
const W = 104;
const H = 26;

/** 当日走势缩略图：已走完的时段铺满宽度，虚线为昨收。 */
export const Spark = memo(
  function Spark({ stock, sec, q }: { stock: Stock; sec: number; q: Quote }) {
    const day = dayOf(sec);
    const minute = Math.floor((sec - dayStart(day)) / 60);
    const sampled = useMemo(() => {
      const d = dayData(stock, day);
      const out = [d.open];
      for (let i = 1; i < SPARK_POINTS - 1; i++) {
        const m = Math.floor((minute * i) / (SPARK_POINTS - 1)) - 1;
        out.push(m >= 0 ? d.c[m] : d.open);
      }
      return out;
    }, [stock, day, minute]);
    const pts = [...sampled, q.last];
    const hi = Math.max(q.prevClose, ...pts);
    const lo = Math.min(q.prevClose, ...pts);
    const y = (p: number) => (hi === lo ? H / 2 : 1.5 + ((hi - p) / (hi - lo)) * (H - 3)).toFixed(1);
    const path = pts.map((p, i) => `${((i / (SPARK_POINTS - 1)) * W).toFixed(1)},${y(p)}`).join(' ');
    const base = y(q.prevClose);
    return (
      <svg className={`spark ${q.change > 0 ? 'up' : q.change < 0 ? 'down' : 'flat'}`} viewBox={`0 0 ${W} ${H}`} aria-hidden>
        <line x1="0" x2={W} y1={base} y2={base} className="spark-base" />
        <polygon points={`0,${base} ${path} ${W},${base}`} className="spark-fill" />
        <polyline points={path} className="spark-line" />
      </svg>
    );
  },
  (a, b) => a.stock === b.stock && a.q.last === b.q.last && Math.floor(a.sec / 60) === Math.floor(b.sec / 60),
);

export function Star({ stock }: { stock: Stock }) {
  const on = useApp((s) => s.watch.includes(stock.code));
  const toggle = useApp((s) => s.toggleWatch);
  const label = on ? `从自选移除${stock.name}` : `把${stock.name}加入自选`;
  return (
    <button
      type="button"
      className={`star ${on ? 'on' : ''}`}
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        toggle(stock.code);
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d="M8 1.6l1.95 4.1 4.45.58-3.26 3.1.83 4.45L8 11.67l-3.97 2.16.83-4.45L1.6 6.28l4.45-.58z" />
      </svg>
    </button>
  );
}

export function Seg<T extends string>({
  value, options, onChange, label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;
