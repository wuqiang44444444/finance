import { useEffect, useRef, useState } from 'react';
import type { Stock } from '../engine/stocks';
import { dayOf } from '../engine/time';
import { useApp } from '../state/store';
import { mountKChart, mountTimeChart, type ChartHandle, type LegendItem } from './charts';
import { Seg } from './common';

type Mode = 'time' | 'day' | 'week';
const MODES = [['time', '分时'], ['day', '日K'], ['week', '周K']] as const;

const compactQuery = window.matchMedia('(max-width: 820px)');

export function StockChart({ stock, avgCost }: { stock: Stock; avgCost: number | null }) {
  const sec = useApp((s) => s.sec);
  const day = dayOf(sec);
  const [mode, setMode] = useState<Mode>('time');
  const [showMacd, setShowMacd] = useState(false);
  const [legend, setLegend] = useState<LegendItem[]>([]);
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<ChartHandle | null>(null);

  useEffect(() => {
    const el = host.current!;
    const now = useApp.getState().sec;
    const compact = compactQuery.matches;
    const h =
      mode === 'time'
        ? mountTimeChart(el, stock, now, compact, setLegend)
        : mountKChart(el, stock, now, mode, compact, showMacd, setLegend);
    handle.current = h;
    return () => {
      handle.current = null;
      h.destroy();
    };
  }, [stock, mode, showMacd, day]);

  useEffect(() => handle.current?.update(sec), [sec]);
  useEffect(() => handle.current?.setCost(avgCost), [avgCost, stock, mode, showMacd, day]);

  return (
    <section className="panel chart-panel" aria-label="走势图">
      <div className="chart-bar">
        <Seg label="图表周期" value={mode} options={MODES} onChange={setMode} />
        {mode !== 'time' && (
          <button type="button" className="tool" aria-pressed={showMacd} onClick={() => setShowMacd(!showMacd)}>
            MACD
          </button>
        )}
        <div className="chart-tools">
          <button type="button" className="tool" aria-label="放大" title="放大（也可滚动鼠标滚轮）" onClick={() => handle.current?.zoom(0.7)}>＋</button>
          <button type="button" className="tool" aria-label="缩小" title="缩小" onClick={() => handle.current?.zoom(1.4)}>－</button>
          <button type="button" className="tool" title="恢复默认显示范围" onClick={() => handle.current?.reset()}>复位</button>
        </div>
      </div>
      <div className="legend num" data-testid="chart-legend">
        {legend.map((l) => (
          <span key={l.label}>
            {l.label && <i>{l.label}</i>}
            <b className={l.tone} style={l.color ? { color: l.color } : undefined}>{l.value}</b>
          </span>
        ))}
      </div>
      <div className="chart-host" ref={host} data-testid="chart" />
    </section>
  );
}
