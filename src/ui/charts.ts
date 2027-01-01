/** lightweight-charts 的封装：分时图、K 线图、净值曲线。React 组件只负责挂载和传入最新行情。 */
import {
  BaselineSeries, CandlestickSeries, createChart, CrosshairMode, HistogramSeries, LineSeries, LineStyle, TickMarkType,
  type IChartApi, type IPriceLine, type ISeriesApi, type MouseEventParams, type Time, type UTCTimestamp,
} from 'lightweight-charts';
import { macd, sma } from '../engine/indicators';
import { dailyBars, minuteSeries, quoteAt, weeklyBars, type Bar } from '../engine/market';
import type { Stock } from '../engine/stocks';
import { dayOf, dayStart, fmtDate, fmtHm, fmtMd, fmtWeekday, MIN_PER_DAY, toChartTime } from '../engine/time';
import { lots, px, spct, spx, tone } from './format';

export const COLORS = {
  up: '#f2433d',
  down: '#1fae6b',
  flat: '#9aa3ad',
  ma: ['#e6e8eb', '#e3b341', '#c77dff', '#4aa3df'],
};
const MA = [5, 10, 20, 60];

export interface LegendItem {
  label: string;
  value: string;
  tone?: string;
  color?: string;
}

export interface ChartHandle {
  update(sec: number): void;
  setCost(cents: number | null): void;
  zoom(factor: number): void;
  reset(): void;
  destroy(): void;
}

const ct = (sec: number) => toChartTime(sec) as UTCTimestamp;
/** ct 的逆运算：图表时间 → 绝对秒 */
const fromCt = (t: Time) => (t as number) - 8 * 3600;

function baseChart(el: HTMLElement, intraday: boolean): IChartApi {
  return createChart(el, {
    autoSize: true,
    layout: {
      background: { color: 'transparent' },
      textColor: '#7f8994',
      fontSize: 11,
      fontFamily: getComputedStyle(document.body).fontFamily,
      attributionLogo: false,
      panes: { separatorColor: '#1e242b', separatorHoverColor: '#2c343d', enableResize: true },
    },
    grid: { vertLines: { color: '#14181d' }, horzLines: { color: '#171c21' } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: '#5c6672', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#323b45' },
      horzLine: { color: '#5c6672', width: 1, style: LineStyle.Dashed, labelBackgroundColor: '#323b45' },
    },
    localization: {
      locale: 'zh-CN',
      timeFormatter: (t: Time) => {
        const s = fromCt(t);
        return intraday ? fmtHm(s) : `${fmtDate(s)} ${fmtWeekday(s)}`;
      },
    },
    rightPriceScale: { borderColor: '#1e242b', minimumWidth: 62 },
    timeScale: {
      borderColor: '#1e242b',
      timeVisible: intraday,
      secondsVisible: false,
      minBarSpacing: 0.1,
      rightOffset: intraday ? 0 : 3,
      tickMarkFormatter: (t: Time, type: TickMarkType) => {
        const s = fromCt(t);
        if (intraday) return fmtHm(s);
        if (type === TickMarkType.Year) return fmtDate(s).slice(0, 4);
        if (type === TickMarkType.Month) return fmtDate(s).slice(0, 7);
        return fmtMd(s);
      },
    },
  });
}

function zoomable(chart: IChartApi, home: () => { from: number; to: number }) {
  return {
    zoom(factor: number) {
      const ts = chart.timeScale();
      const r = ts.getVisibleLogicalRange();
      if (!r) return;
      const mid = (r.from + r.to) / 2;
      const half = Math.max(4, ((r.to - r.from) / 2) * factor);
      ts.setVisibleLogicalRange({ from: mid - half, to: mid + half });
    },
    reset() {
      chart.timeScale().setVisibleLogicalRange(home());
      for (const pane of chart.panes()) pane.priceScale('right').setAutoScale(true);
    },
  };
}

const hoverIndex = (p: MouseEventParams, n: number) =>
  p.logical === undefined || p.point === undefined ? null : Math.max(0, Math.min(n - 1, Math.round(p.logical)));

const costLine = (series: ISeriesApi<'Line'> | ISeriesApi<'Candlestick'>) => {
  let line: IPriceLine | null = null;
  return (cents: number | null) => {
    if (line) series.removePriceLine(line);
    line =
      cents === null
        ? null
        : series.createPriceLine({
            price: cents / 100, color: '#8b7340', lineWidth: 1, lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: false, title: '成本',
          });
  };
};

// ───────────────────────── 分时 ─────────────────────────

export function mountTimeChart(
  el: HTMLElement, stock: Stock, sec0: number, compact: boolean, onLegend: (l: LegendItem[]) => void,
): ChartHandle {
  const chart = baseChart(el, true);
  const day = dayOf(sec0);
  const q0 = quoteAt(stock, sec0);
  const prev = q0.prevClose;
  let pts = minuteSeries(stock, sec0);
  let hi = q0.high;
  let lo = q0.low;
  let hover: number | null = null;

  // 昨收居中，上下对称
  const autoscaleInfoProvider = () => {
    const dev = Math.max(hi - prev, prev - lo, prev * 0.004) * 1.06;
    return { priceRange: { minValue: (prev - dev) / 100, maxValue: (prev + dev) / 100 } };
  };
  const quiet = { lastValueVisible: false, priceLineVisible: false, autoscaleInfoProvider } as const;

  // 空白点撑满 00:00–24:00 的横轴
  const axis = chart.addSeries(LineSeries, { ...quiet, crosshairMarkerVisible: false });
  axis.setData(Array.from({ length: MIN_PER_DAY }, (_, i) => ({ time: ct(dayStart(day) + i * 60) })));

  const avg = chart.addSeries(LineSeries, { ...quiet, color: '#d9a441', lineWidth: 1, crosshairMarkerVisible: false });
  const price = chart.addSeries(LineSeries, {
    color: '#dfe3e8', lineWidth: 1, autoscaleInfoProvider, priceLineVisible: true,
    priceLineStyle: LineStyle.Dotted, priceLineColor: '#4b5561', crosshairMarkerRadius: 3,
    priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
  });
  price.createPriceLine({
    price: prev / 100, color: '#56606c', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '',
  });
  const ratio = chart.addSeries(LineSeries, {
    ...quiet, color: 'transparent', priceScaleId: 'left', crosshairMarkerVisible: false,
    priceFormat: { type: 'custom', minMove: 0.0001, formatter: (p: number) => spct((p * 100) / prev - 1) },
  });
  chart.applyOptions({ leftPriceScale: { visible: !compact, borderColor: '#1e242b', minimumWidth: 52 } });
  const volume = chart.addSeries(
    HistogramSeries, { priceFormat: { type: 'custom', formatter: lots, minMove: 1 }, lastValueVisible: false, priceLineVisible: false }, 1,
  );
  chart.panes()[0].setStretchFactor(3.4);
  chart.panes()[1].setStretchFactor(1);
  for (const id of ['left', 'right']) chart.priceScale(id, 0).applyOptions({ scaleMargins: { top: 0.06, bottom: 0.04 } });
  chart.priceScale('right', 1).applyOptions({ scaleMargins: { top: 0.14, bottom: 0 } });

  const volPoint = (i: number) => {
    const from = i ? pts[i - 1].price : q0.open;
    return {
      time: ct(pts[i].sec), value: pts[i].volume,
      color: pts[i].price > from ? '#b5362f' : pts[i].price < from ? '#1b8453' : '#56606c',
    };
  };
  const line = (get: (p: (typeof pts)[number]) => number) => pts.map((p) => ({ time: ct(p.sec), value: get(p) / 100 }));
  price.setData(line((p) => p.price));
  ratio.setData(line((p) => p.price));
  avg.setData(line((p) => p.avg));
  volume.setData(pts.map((_, i) => volPoint(i)));

  const legend = () => {
    const i = hover ?? pts.length - 1;
    const p = pts[i];
    const t = tone(p.price - prev);
    onLegend([
      { label: '时间', value: fmtHm(p.sec) },
      { label: '价格', value: px(p.price), tone: t },
      { label: '均价', value: px(p.avg), color: '#d9a441' },
      { label: '涨跌', value: `${spx(p.price - prev)}  ${spct(p.price / prev - 1)}`, tone: t },
      { label: '量', value: `${lots(p.volume)}手` },
    ]);
  };
  chart.subscribeCrosshairMove((p) => {
    hover = hoverIndex(p, pts.length);
    legend();
  });
  legend();
  const view = zoomable(chart, () => ({ from: -28, to: MIN_PER_DAY + 27 }));
  view.reset();

  // 用户没有手动缩放时，窗口尺寸变化后仍铺满全天
  let untouched = true;
  const touch = () => (untouched = false);
  el.addEventListener('wheel', touch, { passive: true });
  el.addEventListener('pointerdown', touch);
  chart.timeScale().subscribeSizeChange(() => untouched && view.reset());

  return {
    zoom(factor) {
      touch();
      view.zoom(factor);
    },
    reset() {
      untouched = true;
      view.reset();
    },
    setCost: costLine(price),
    update(sec) {
      const from = pts.length - 1;
      const q = quoteAt(stock, sec);
      hi = q.high;
      lo = q.low;
      pts = minuteSeries(stock, sec);
      for (let i = from; i < pts.length; i++) {
        const time = ct(pts[i].sec);
        price.update({ time, value: pts[i].price / 100 });
        ratio.update({ time, value: pts[i].price / 100 });
        avg.update({ time, value: pts[i].avg / 100 });
        volume.update(volPoint(i));
      }
      legend();
    },
    destroy() {
      el.removeEventListener('wheel', touch);
      el.removeEventListener('pointerdown', touch);
      chart.remove();
    },
  };
}

// ───────────────────────── 日K / 周K ─────────────────────────

export function mountKChart(
  el: HTMLElement, stock: Stock, sec0: number, period: 'day' | 'week', compact: boolean, showMacd: boolean,
  onLegend: (l: LegendItem[]) => void,
): ChartHandle {
  const chart = baseChart(el, false);
  const load = (sec: number): Bar[] => (period === 'day' ? dailyBars(stock, sec) : weeklyBars(stock, sec));
  let bars = load(sec0);
  let hover: number | null = null;

  const candles = chart.addSeries(CandlestickSeries, {
    // 国内行情软件习惯：阳线空心红、阴线实心绿
    upColor: 'rgba(0,0,0,0)', borderUpColor: COLORS.up, wickUpColor: COLORS.up,
    downColor: COLORS.down, borderDownColor: COLORS.down, wickDownColor: COLORS.down,
    priceLineStyle: LineStyle.Dotted,
    priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
  });
  const maSeries = MA.map((_, i) =>
    chart.addSeries(LineSeries, {
      color: COLORS.ma[i], lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false,
    }),
  );
  const volume = chart.addSeries(
    HistogramSeries, { priceFormat: { type: 'custom', formatter: lots, minMove: 1 }, lastValueVisible: false, priceLineVisible: false }, 1,
  );
  const macdOpts = { lastValueVisible: false, priceLineVisible: false, priceFormat: { type: 'price', precision: 2, minMove: 0.01 } } as const;
  const macdSeries = showMacd
    ? {
        hist: chart.addSeries(HistogramSeries, macdOpts, 2),
        dif: chart.addSeries(LineSeries, { ...macdOpts, color: COLORS.ma[0], lineWidth: 1, crosshairMarkerVisible: false }, 2),
        dea: chart.addSeries(LineSeries, { ...macdOpts, color: COLORS.ma[1], lineWidth: 1, crosshairMarkerVisible: false }, 2),
      }
    : null;
  chart.panes()[0].setStretchFactor(3.6);
  chart.panes()[1].setStretchFactor(1);
  if (showMacd) chart.panes()[2].setStretchFactor(1);
  chart.priceScale('right', 0).applyOptions({ scaleMargins: { top: 0.1, bottom: 0.06 } });
  chart.priceScale('right', 1).applyOptions({ scaleMargins: { top: 0.14, bottom: 0 } });

  const compute = () => {
    const c = bars.map((b) => b.close / 100);
    return { ma: MA.map((n) => sma(c, n)), macd: macd(c) };
  };
  let ind = compute();

  const candle = (b: Bar) => ({
    time: ct(b.sec), open: b.open / 100, high: b.high / 100, low: b.low / 100, close: b.close / 100,
  });
  const vol = (b: Bar) => ({ time: ct(b.sec), value: b.volume, color: b.close >= b.open ? '#b5362f' : '#1b8453' });
  const hist = (i: number) => ({
    time: ct(bars[i].sec), value: ind.macd.hist[i], color: ind.macd.hist[i] >= 0 ? '#b5362f' : '#1b8453',
  });
  const point = (i: number, v: number | null) =>
    v === null ? { time: ct(bars[i].sec) } : { time: ct(bars[i].sec), value: v };

  candles.setData(bars.map(candle));
  volume.setData(bars.map(vol));
  maSeries.forEach((s, k) => s.setData(ind.ma[k].map((v, i) => point(i, v))));
  if (macdSeries) {
    macdSeries.hist.setData(bars.map((_, i) => hist(i)));
    macdSeries.dif.setData(ind.macd.dif.map((v, i) => point(i, v)));
    macdSeries.dea.setData(ind.macd.dea.map((v, i) => point(i, v)));
  }

  const legend = () => {
    const i = hover ?? bars.length - 1;
    const b = bars[i];
    const prev = i ? bars[i - 1].close : b.open;
    const v = (x: number) => ({ value: px(x), tone: tone(x - prev) });
    onLegend([
      { label: '', value: fmtDate(b.sec) + (period === 'week' ? ' 当周' : ` ${fmtWeekday(b.sec)}`) },
      { label: '开', ...v(b.open) },
      { label: '高', ...v(b.high) },
      { label: '低', ...v(b.low) },
      { label: '收', ...v(b.close) },
      { label: '幅', value: spct(b.close / prev - 1), tone: tone(b.close - prev) },
      { label: '量', value: `${lots(b.volume)}手` },
      ...MA.flatMap((n, k) => {
        const m = ind.ma[k][i];
        return m === null ? [] : [{ label: `MA${n}`, value: m.toFixed(2), color: COLORS.ma[k] }];
      }),
      ...(showMacd
        ? [
            { label: 'DIF', value: ind.macd.dif[i].toFixed(2), color: COLORS.ma[0] },
            { label: 'DEA', value: ind.macd.dea[i].toFixed(2), color: COLORS.ma[1] },
            { label: 'MACD', value: ind.macd.hist[i].toFixed(2), tone: tone(ind.macd.hist[i]) },
          ]
        : []),
    ]);
  };
  chart.subscribeCrosshairMove((p) => {
    hover = hoverIndex(p, bars.length);
    legend();
  });
  legend();
  const view = zoomable(chart, () => ({ from: bars.length - (compact ? 46 : 92), to: bars.length + 2 }));
  view.reset();

  return {
    ...view,
    setCost: costLine(candles),
    update(sec) {
      bars = load(sec);
      ind = compute();
      const i = bars.length - 1;
      candles.update(candle(bars[i]));
      volume.update(vol(bars[i]));
      maSeries.forEach((s, k) => s.update(point(i, ind.ma[k][i])));
      if (macdSeries) {
        macdSeries.hist.update(hist(i));
        macdSeries.dif.update(point(i, ind.macd.dif[i]));
        macdSeries.dea.update(point(i, ind.macd.dea[i]));
      }
      legend();
    },
    destroy: () => chart.remove(),
  };
}

// ───────────────────────── 净值曲线 ─────────────────────────

export function mountEquityChart(el: HTMLElement, base: number) {
  const chart = baseChart(el, false);
  chart.applyOptions({ handleScroll: false, handleScale: false, timeScale: { rightOffset: 0 }, rightPriceScale: { scaleMargins: { top: 0.14, bottom: 0.1 } } });
  const series = chart.addSeries(BaselineSeries, {
    baseValue: { type: 'price', price: base / 100 },
    topLineColor: COLORS.up, topFillColor1: 'rgba(242,67,61,.22)', topFillColor2: 'rgba(242,67,61,.02)',
    bottomLineColor: COLORS.down, bottomFillColor1: 'rgba(31,174,107,.02)', bottomFillColor2: 'rgba(31,174,107,.22)',
    lineWidth: 1, priceLineVisible: false,
    priceFormat: { type: 'custom', minMove: 0.01, formatter: (p: number) => `${(p / 1e4).toFixed(2)}万` },
  });
  series.createPriceLine({
    price: base / 100, color: '#56606c', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '本金',
  });
  let n = 0;
  return {
    set(points: { sec: number; value: number }[]) {
      series.setData(points.map((p) => ({ time: ct(p.sec), value: p.value / 100 })));
      if (points.length !== n) chart.timeScale().fitContent();
      n = points.length;
    },
    destroy: () => chart.remove(),
  };
}
