/**
 * 模拟行情引擎。
 *
 * 行情是“时间的纯函数”：给定股票和时刻，价格永远相同，不保存任何行情状态。
 * 因此刷新、多标签页、关掉几天再打开，看到的都是同一条连续走势。
 *
 * 四层数据逐层生成，上层约束下层，保证聚合后严格一致：
 *   日收盘 → 1440 根分钟线（首尾落在昨收缺口与当日收盘上）→ 每分钟 60 个逐秒成交（恰好触及该分钟高低收）
 * 日K、周K、分时、盘口、最新价都由同一组数据聚合或截断得到。
 *
 * 价格单位为“分”（整数），成交量单位为“手”。
 */
import { hash, hash01, Rng } from './rng';
import { STOCKS, type Stock } from './stocks';
import { dayOf, dayStart, MIN_PER_DAY, secOfDay, weekOf } from './time';

/** 2024-01-01，模拟市场的第一个交易日 */
export const EPOCH_DAY = 19_723;
const SEED = 20_240_101;
const enum Salt {
  Market = 1,
  Sector,
  Daily,
  Minute,
  Tick,
  Level,
  Depth,
  Phase,
}

export type Side = 'B' | 'S';

export interface Quote {
  code: string;
  last: number;
  prevClose: number;
  open: number;
  high: number;
  low: number;
  change: number;
  /** 涨跌幅，小数 */
  pct: number;
  /** 手 */
  volume: number;
  /** 分 */
  amount: number;
  avg: number;
  /** 换手率，小数 */
  turnover: number;
  /** 振幅，小数 */
  amplitude: number;
  limitUp: number;
  limitDown: number;
  side: Side;
}

export interface Tick {
  sec: number;
  price: number;
  lots: number;
  side: Side;
}

export interface Level {
  price: number;
  lots: number;
}

export interface Book {
  /** 由优到劣，最多 5 档 */
  asks: Level[];
  bids: Level[];
}

export interface Bar {
  /** 该 K 线起点的绝对秒 */
  sec: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  amount: number;
}

interface DayData {
  open: number;
  prev: number;
  limitUp: number;
  limitDown: number;
  o: Int32Array;
  h: Int32Array;
  l: Int32Array;
  c: Int32Array;
  v: Int32Array;
  a: Float64Array;
  /** 截至该分钟（含）的累计值 */
  cumV: Float64Array;
  cumA: Float64Array;
  cumH: Int32Array;
  cumL: Int32Array;
}

interface MinuteTicks {
  p: Int32Array;
  v: Int32Array;
  s: Uint8Array;
}

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

export const limitUpOf = (prev: number, pct: number) => Math.round((prev * (100 + pct)) / 100);
export const limitDownOf = (prev: number, pct: number) => Math.round((prev * (100 - pct)) / 100);

// ───────────────────────── 日线 ─────────────────────────

const SECTOR_IDS = new Map<string, number>();
for (const s of STOCKS) if (!SECTOR_IDS.has(s.sector)) SECTOR_IDS.set(s.sector, SECTOR_IDS.size);

interface Traits {
  sigma: number;
  beta: number;
  waveAmp: number;
  wavePeriod: number;
  wavePhase: number;
}
const TRAITS: Traits[] = STOCKS.map((s) => {
  const r = new Rng(hash(SEED, s.id, 99));
  const lively = clamp(Math.log2(1 + s.turnover * 2) / 2, 0.25, 1.4);
  return {
    sigma: (0.006 + 0.009 * lively) * (s.limitPct === 20 ? 1.25 : 1),
    beta: 0.55 + 0.6 * lively,
    waveAmp: 0.08 + 0.14 * r.next(),
    wavePeriod: 130 + 260 * r.next(),
    wavePhase: 2 * Math.PI * r.next(),
  };
});

const normOf = (a: number, b: number, c: number) => new Rng(hash(SEED, a, b, c)).norm();

/** closes[id][d - EPOCH_DAY + 1]；下标 0 为首日的昨收 */
const closes: number[][] = STOCKS.map((s) => [Math.round(s.anchor * 100)]);
const devs: number[] = STOCKS.map(() => 0);

function extendCloses(stock: Stock, upto: number) {
  const arr = closes[stock.id];
  const t = TRAITS[stock.id];
  const sector = SECTOR_IDS.get(stock.sector)!;
  for (let d = EPOCH_DAY + arr.length - 1; d <= upto; d++) {
    const r = new Rng(hash(SEED, Salt.Daily, stock.id, d));
    let ret =
      t.beta * 0.0075 * normOf(Salt.Market, d, 0) +
      0.0085 * normOf(Salt.Sector, d, sector) +
      t.sigma * r.norm();
    // 偶发的消息面大波动，制造涨停、跌停
    if (r.next() < 0.013) ret += (r.next() < 0.6 ? 1 : -1) * (stock.limitPct / 100) * (0.6 + 0.6 * r.next());
    devs[stock.id] = devs[stock.id] * 0.985 + ret;
    const wave = t.waveAmp * Math.sin((2 * Math.PI * (d - EPOCH_DAY)) / t.wavePeriod + t.wavePhase);
    const target = Math.round(stock.anchor * 100 * Math.exp(devs[stock.id] + wave));
    const prev = arr[arr.length - 1];
    arr.push(clamp(target, limitDownOf(prev, stock.limitPct), limitUpOf(prev, stock.limitPct)));
  }
}

/** 某交易日的收盘价。今天的收盘价属于“未来”，界面不得直接使用。 */
export function closeOfDay(stock: Stock, day: number): number {
  if (day < EPOCH_DAY) return closes[stock.id][0];
  const i = day - EPOCH_DAY + 1;
  if (closes[stock.id].length <= i) extendCloses(stock, day);
  return closes[stock.id][i];
}

// ───────────────────────── 分钟线 ─────────────────────────

const PROFILE = (() => {
  const bump = (m: number, at: number, w: number, h: number) => h * Math.exp(-(((m - at) / w) ** 2));
  const raw = Float64Array.from(
    { length: MIN_PER_DAY },
    (_, m) =>
      0.3 +
      bump(m, 2, 12, 0.9) +
      bump(m, 575, 55, 1.5) +
      bump(m, 690, 90, 0.5) +
      bump(m, 870, 70, 1.1) +
      bump(m, 1275, 90, 0.7),
  );
  const sum = raw.reduce((x, y) => x + y, 0);
  return raw.map((x) => x / sum);
})();
const MEAN_PROFILE = 1 / MIN_PER_DAY;

function allocDay(): DayData {
  const i32 = () => new Int32Array(MIN_PER_DAY);
  const f64 = () => new Float64Array(MIN_PER_DAY);
  return {
    open: 0, prev: 0, limitUp: 0, limitDown: 0,
    o: i32(), h: i32(), l: i32(), c: i32(), v: i32(), a: f64(),
    cumV: f64(), cumA: f64(), cumH: i32(), cumL: i32(),
  };
}

const bridge = new Float64Array(MIN_PER_DAY);
const clockT = new Float64Array(MIN_PER_DAY);

function genDay(stock: Stock, day: number, out: DayData): DayData {
  const prev = closeOfDay(stock, day - 1);
  const close = closeOfDay(stock, day);
  const up = limitUpOf(prev, stock.limitPct);
  const down = limitDownOf(prev, stock.limitPct);
  const t = TRAITS[stock.id];
  const r = new Rng(hash(SEED, Salt.Minute, stock.id, day));
  const dayRet = close / prev - 1;
  const open = clamp(Math.round(prev * (1 + 0.0035 * r.norm() + 0.2 * dayRet)), down, up);
  const sealed = close === up || close === down;
  const sealAt = sealed ? 60 + r.int(1000) : MIN_PER_DAY;

  let s = 0;
  let T = 0;
  for (let m = 0; m < sealAt; m++) {
    const w = 0.5 + 0.5 * (PROFILE[m] / MEAN_PROFILE);
    s += Math.sqrt(w) * r.norm();
    T += w;
    bridge[m] = s;
    clockT[m] = T;
  }
  const sN = s;
  const amp = (prev * t.sigma * 1.15) / Math.sqrt(T);
  const minuteSd = (prev * t.sigma) / Math.sqrt(MIN_PER_DAY);
  const wiggle = 2 * minuteSd + 1.2;
  const dayLots =
    stock.float * 1e4 * stock.turnover * Math.exp(0.32 * r.norm()) * (1 + Math.min(Math.abs(dayRet) * 18, 2.2));

  let prevC = open;
  let cv = 0;
  let ca = 0;
  let hi = open;
  let lo = open;
  for (let m = 0; m < MIN_PER_DAY; m++) {
    let c: number;
    if (m >= sealAt) c = close;
    else {
      const f = clockT[m] / T;
      c = clamp(Math.round(open + (close - open) * f + amp * (bridge[m] - f * sN)), down, up);
    }
    const o = prevC;
    const calm = m > sealAt;
    const u1 = r.next();
    const u2 = r.next();
    const h = calm ? close : Math.min(up, Math.max(o, c) + Math.floor(u1 * wiggle));
    const l = calm ? close : Math.max(down, Math.min(o, c) - Math.floor(u2 * wiggle));
    const u3 = r.next();
    const burst = 1 + Math.min(Math.abs(c - o) / (minuteSd + 1), 3) * 0.45;
    const noise = 0.35 + 1.5 * u3 * u3 * u3 + 0.45 * u1;
    const v = Math.max(3, Math.round(dayLots * PROFILE[m] * noise * burst * (calm ? 0.35 : 1)));
    const a = (v * 100 * (o + h + l + c)) / 4;
    cv += v;
    ca += a;
    if (h > hi) hi = h;
    if (l < lo) lo = l;
    out.o[m] = o; out.h[m] = h; out.l[m] = l; out.c[m] = c; out.v[m] = v; out.a[m] = a;
    out.cumV[m] = cv; out.cumA[m] = ca; out.cumH[m] = hi; out.cumL[m] = lo;
    prevC = c;
  }
  out.open = open;
  out.prev = prev;
  out.limitUp = up;
  out.limitDown = down;
  return out;
}

const DAY_CACHE_MAX = STOCKS.length * 3;
const dayCache = new Map<number, DayData>();
const keyOf = (id: number, n: number) => n * 256 + id;

export function dayData(stock: Stock, day: number): DayData {
  const k = keyOf(stock.id, day);
  let d = dayCache.get(k);
  if (!d) {
    if (dayCache.size >= DAY_CACHE_MAX) dayCache.delete(dayCache.keys().next().value!);
    d = genDay(stock, day, allocDay());
    dayCache.set(k, d);
  }
  return d;
}

// ───────────────────────── 逐秒成交 ─────────────────────────

const TICK_CACHE_MAX = 6000;
const tickCache = new Map<number, MinuteTicks>();

export function minuteTicks(stock: Stock, day: number, m: number): MinuteTicks {
  const k = keyOf(stock.id, day * MIN_PER_DAY + m);
  let t = tickCache.get(k);
  if (!t) {
    if (tickCache.size >= TICK_CACHE_MAX) tickCache.clear();
    t = genTicks(stock, day, m);
    tickCache.set(k, t);
  }
  return t;
}

function genTicks(stock: Stock, day: number, m: number): MinuteTicks {
  const d = dayData(stock, day);
  const o = d.o[m], h = d.h[m], l = d.l[m], c = d.c[m], v = d.v[m];
  const r = new Rng(hash(SEED, Salt.Tick, stock.id, day * MIN_PER_DAY + m));

  let i1 = 2 + r.int(26);
  let i2 = 30 + r.int(27);
  const lowFirst = c >= o ? r.next() < 0.7 : r.next() < 0.3;
  const x1 = lowFirst ? l : h;
  const x2 = lowFirst ? h : l;

  const p = new Int32Array(60);
  const lots = new Int32Array(60);
  const side = new Uint8Array(60);

  const k = clamp(Math.round(60 * clamp(0.42 + 0.09 * Math.log10(1 + v), 0.42, 0.82)), 3, v);
  lots[i1] = lots[i2] = lots[59] = 1;
  for (let left = k - 3; left > 0; ) {
    const s = r.int(60);
    if (lots[s] === 0) {
      lots[s] = 1;
      left--;
    }
  }
  let rest = v - k;
  if (rest > 0) {
    const w = new Float64Array(60);
    let sum = 0;
    for (let s = 0; s < 60; s++) {
      if (lots[s]) {
        const u = r.next();
        w[s] = 0.08 + u * u * u;
        sum += w[s];
      }
    }
    const pool = rest;
    for (let s = 0; s < 60; s++) {
      const add = Math.floor((pool * w[s]) / sum);
      lots[s] += add;
      rest -= add;
    }
    for (let s = r.int(60); rest > 0; s = (s + 1) % 60) {
      if (lots[s]) {
        lots[s]++;
        rest--;
      }
    }
  }

  const jitter = Math.max((h - l) * 0.28, h > l ? 0.75 : 0);
  let prev = o;
  let dir = 1;
  for (let s = 0; s < 60; s++) {
    let price = prev;
    if (lots[s]) {
      if (s === i1) price = x1;
      else if (s === i2) price = x2;
      else if (s === 59) price = c;
      else {
        const [a, b, from, to] =
          s < i1 ? [-1, i1, o, x1] : s < i2 ? [i1, i2, x1, x2] : [i2, 59, x2, c];
        const base = from + ((to - from) * (s - a)) / (b - a);
        price = clamp(Math.round(base + jitter * (r.next() * 2 - 1)), l, h);
      }
      if (price > prev) dir = 1;
      else if (price < prev) dir = 0;
      else if (r.next() < 0.45) dir = 1 - dir;
      if (price === d.limitUp) dir = 0;
      if (price === d.limitDown) dir = 1;
    }
    p[s] = price;
    side[s] = dir;
    prev = price;
  }
  return { p, v: lots, s: side };
}

// ───────────────────────── 对外查询 ─────────────────────────

export function quoteAt(stock: Stock, sec: number): Quote {
  const day = dayOf(sec);
  const so = secOfDay(sec);
  const m = Math.floor(so / 60);
  const s = so % 60;
  const d = dayData(stock, day);
  const t = minuteTicks(stock, day, m);
  let high = m > 0 ? d.cumH[m - 1] : d.open;
  let low = m > 0 ? d.cumL[m - 1] : d.open;
  let partial = 0;
  for (let i = 0; i <= s; i++) {
    partial += t.v[i];
    if (t.p[i] > high) high = t.p[i];
    if (t.p[i] < low) low = t.p[i];
  }
  const volume = (m > 0 ? d.cumV[m - 1] : 0) + partial;
  const amount = (m > 0 ? d.cumA[m - 1] : 0) + (d.a[m] * partial) / d.v[m];
  const last = t.p[s];
  return {
    code: stock.code,
    last,
    prevClose: d.prev,
    open: d.open,
    high,
    low,
    change: last - d.prev,
    pct: last / d.prev - 1,
    volume,
    amount,
    avg: volume ? amount / (volume * 100) : last,
    turnover: volume / (stock.float * 1e6),
    amplitude: (high - low) / d.prev,
    limitUp: d.limitUp,
    limitDown: d.limitDown,
    side: t.s[s] ? 'B' : 'S',
  };
}

/** 最近 n 笔成交，新的在前，只取当日。 */
export function recentTicks(stock: Stock, sec: number, n: number): Tick[] {
  const day = dayOf(sec);
  const base = dayStart(day);
  const so = sec - base;
  const out: Tick[] = [];
  for (let m = Math.floor(so / 60); m >= 0 && out.length < n; m--) {
    const t = minuteTicks(stock, day, m);
    for (let s = Math.min(59, so - m * 60); s >= 0 && out.length < n; s--) {
      if (t.v[s]) out.push({ sec: base + m * 60 + s, price: t.p[s], lots: t.v[s], side: t.s[s] ? 'B' : 'S' });
    }
  }
  return out;
}

/**
 * 五档盘口。最新价是主动买成交时等于卖一，主动卖成交时等于买一，所以最新价始终落在买一与卖一之间。
 * 涨停时没有卖盘，跌停时没有买盘。每档挂单量按价位缓慢变化，不会整屏乱跳。
 */
export function bookAt(stock: Stock, sec: number, q = quoteAt(stock, sec)): Book {
  const { last, limitUp, limitDown } = q;
  const occupancy = clamp(1 / (last * 0.00012), 0.02, 1);
  const d = dayData(stock, dayOf(sec));
  const perMinute = d.cumV[MIN_PER_DAY - 1] / MIN_PER_DAY;

  const lotsAt = (price: number, rank: number) => {
    const phase = hash(SEED, Salt.Phase, stock.id, price) % 97;
    const bucket = Math.floor((sec + phase) / (rank === 0 ? 2 : 5 + (phase % 7)));
    const slow = hash01(SEED, Salt.Depth, stock.id * 1e6 + price);
    const fast = hash01(SEED, Salt.Depth, stock.id * 1e6 + price, bucket);
    const round = price % 100 === 0 ? 2.4 : price % 10 === 0 ? 1.5 : 1;
    return Math.max(1, Math.round(perMinute * round * (0.25 + 1.1 * slow) * (0.55 + 0.9 * fast)));
  };
  const scan = (from: number, step: 1 | -1, end: number): Level[] => {
    const levels: Level[] = [];
    for (let price = from, i = 0; levels.length < 5 && i < 600; price += step, i++) {
      if (step > 0 ? price > end : price < end) break;
      if (i === 0 || hash01(SEED, Salt.Level, stock.id, price) < occupancy)
        levels.push({ price, lots: lotsAt(price, levels.length) });
    }
    return levels;
  };

  let asks: Level[];
  let bids: Level[];
  if (last >= limitUp) {
    asks = [];
    bids = scan(last, -1, limitDown);
    bids[0].lots = Math.round(bids[0].lots * 40);
  } else if (last <= limitDown) {
    bids = [];
    asks = scan(last, 1, limitUp);
    asks[0].lots = Math.round(asks[0].lots * 40);
  } else {
    const buy = q.side === 'B';
    asks = scan(buy ? last : last + 1, 1, limitUp);
    bids = scan(buy ? last - 1 : last, -1, limitDown);
  }
  return { asks, bids };
}

/** 当日分时：已走完的分钟加上当前分钟，最后一点等于最新价。 */
export function minuteSeries(stock: Stock, sec: number): { sec: number; price: number; avg: number; volume: number }[] {
  const day = dayOf(sec);
  const d = dayData(stock, day);
  const base = dayStart(day);
  const m = Math.floor((sec - base) / 60);
  const out = [];
  for (let i = 0; i < m; i++) {
    out.push({ sec: base + i * 60, price: d.c[i], avg: d.cumA[i] / (d.cumV[i] * 100), volume: d.v[i] });
  }
  const q = quoteAt(stock, sec);
  out.push({ sec: base + m * 60, price: q.last, avg: q.avg, volume: q.volume - (m ? d.cumV[m - 1] : 0) });
  return out;
}

const scratch = allocDay();
const dayBarCache = new Map<number, Bar>();

/** 已收盘交易日的日 K */
function closedDayBar(stock: Stock, day: number): Bar {
  const k = keyOf(stock.id, day);
  let b = dayBarCache.get(k);
  if (!b) {
    const d = dayCache.get(k) ?? genDay(stock, day, scratch);
    const e = MIN_PER_DAY - 1;
    b = {
      sec: dayStart(day),
      open: d.open, high: d.cumH[e], low: d.cumL[e], close: d.c[e],
      volume: d.cumV[e], amount: d.cumA[e],
    };
    dayBarCache.set(k, b);
  }
  return b;
}

export const todayBar = (sec: number, q: Quote): Bar => ({
  sec: dayStart(dayOf(sec)),
  open: q.open, high: q.high, low: q.low, close: q.last, volume: q.volume, amount: q.amount,
});

export function dailyBars(stock: Stock, sec: number, count = 500): Bar[] {
  const today = dayOf(sec);
  const out: Bar[] = [];
  for (let d = Math.max(EPOCH_DAY, today - count + 1); d < today; d++) out.push(closedDayBar(stock, d));
  out.push(todayBar(sec, quoteAt(stock, sec)));
  return out;
}

export function toWeekly(daily: Bar[]): Bar[] {
  const out: Bar[] = [];
  let wk = NaN;
  for (const b of daily) {
    const w = weekOf(dayOf(b.sec));
    if (w !== wk) {
      out.push({ ...b });
      wk = w;
    } else {
      const x = out[out.length - 1];
      x.high = Math.max(x.high, b.high);
      x.low = Math.min(x.low, b.low);
      x.close = b.close;
      x.volume += b.volume;
      x.amount += b.amount;
    }
  }
  return out;
}

export function weeklyBars(stock: Stock, sec: number, weeks = 105): Bar[] {
  const today = dayOf(sec);
  const weekday = (today + 3) % 7;
  return toWeekly(dailyBars(stock, sec, (weeks - 1) * 7 + weekday + 1));
}

// ───────────────────────── 指数 ─────────────────────────

const INDEX_DEFS = [
  { key: 'sh', name: '上证指数', base: 3900, pick: (s: Stock) => s.exchange === 'SH' },
  { key: 'sz', name: '深证成指', base: 13200, pick: (s: Stock) => s.exchange === 'SZ' },
  { key: 'cy', name: '创业板指', base: 3150, pick: (s: Stock) => s.board === '创业板' },
  { key: 'hs', name: '沪深300', base: 4600, pick: () => true },
].map((d) => ({ ...d, members: STOCKS.filter(d.pick) }));

export interface IndexQuote {
  key: string;
  name: string;
  value: number;
  change: number;
  pct: number;
}

/** 由本应用收录的成分股按流通市值开方加权合成，与真实指数点位无关。 */
export function indexQuotes(quotes: Map<string, Quote>): IndexQuote[] {
  return INDEX_DEFS.map(({ key, name, base, members }) => {
    let now = 0;
    let prev = 0;
    let sum = 0;
    for (const s of members) {
      const q = quotes.get(s.code)!;
      const w = Math.sqrt(s.anchor * s.float);
      const ref = s.anchor * 100;
      now += (w * q.last) / ref;
      prev += (w * q.prevClose) / ref;
      sum += w;
    }
    const value = (base * now) / sum;
    const before = (base * prev) / sum;
    return { key, name, value, change: value - before, pct: value / before - 1 };
  });
}

export function allQuotes(sec: number): Map<string, Quote> {
  return new Map(STOCKS.map((s) => [s.code, quoteAt(s, sec)]));
}
