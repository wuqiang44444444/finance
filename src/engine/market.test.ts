import { describe, expect, it } from 'vitest';
import {
  allQuotes, bookAt, closeOfDay, dailyBars, dayData, indexQuotes, limitDownOf, limitUpOf,
  minuteSeries, minuteTicks, quoteAt, recentTicks, toWeekly, weeklyBars, EPOCH_DAY,
} from './market';
import { mustStock, searchStocks, STOCKS } from './stocks';
import { DAY_SEC, dayOf, dayStart, secOfDay, weekOf } from './time';

// 2027-01-01 17:38:20 北京时间
const NOW = Date.UTC(2027, 0, 1, 9, 38, 20) / 1000;
const TODAY = dayOf(NOW);
const some = ['600519', '300750', '601398', '000725', '600036'].map(mustStock);

describe('时间', () => {
  it('交易日按北京时间零点切换，与运行环境时区无关', () => {
    const before = Date.UTC(2026, 11, 31, 15, 59, 59) / 1000;
    expect(dayOf(before + 1)).toBe(dayOf(before) + 1);
    expect(secOfDay(before + 1)).toBe(0);
  });
  it('周一为一周的开始', () => {
    const mon = dayOf(Date.UTC(2026, 11, 28, 4) / 1000);
    expect(weekOf(mon)).toBe(weekOf(mon + 6));
    expect(weekOf(mon - 1)).toBe(weekOf(mon) - 1);
  });
});

describe('行情连续性', () => {
  it('重新加载模块后，同一时刻的行情完全相同', async () => {
    const before = STOCKS.map((s) => quoteAt(s, NOW));
    const { vi } = await import('vitest');
    vi.resetModules();
    const fresh = await import('./market');
    // 换一种访问顺序，排除缓存或随机数消费顺序的影响
    fresh.dailyBars(STOCKS[7], NOW - 3 * DAY_SEC);
    expect([...STOCKS].reverse().map((s) => fresh.quoteAt(s, NOW)).reverse()).toEqual(before);
  });

  it('昨收等于前一交易日最后一笔成交价', () => {
    for (const s of some) {
      const start = dayStart(TODAY);
      expect(quoteAt(s, start).prevClose).toBe(quoteAt(s, start - 1).last);
      expect(quoteAt(s, start - 1).last).toBe(closeOfDay(s, TODAY - 1));
    }
  });

  it('相邻两秒的价格变化很小，成交量只增不减', () => {
    for (const s of some) {
      let prev = quoteAt(s, NOW - 600);
      for (let t = NOW - 599; t <= NOW; t++) {
        const q = quoteAt(s, t);
        expect(Math.abs(q.last / prev.last - 1)).toBeLessThan(0.012);
        expect(q.volume).toBeGreaterThanOrEqual(prev.volume);
        expect(q.amount).toBeGreaterThanOrEqual(prev.amount);
        prev = q;
      }
    }
  });
});

describe('同一价格源', () => {
  it('逐秒成交恰好聚合成分钟线', () => {
    for (const s of some) {
      const d = dayData(s, TODAY);
      for (let m = 0; m < 1440; m += 7) {
        const t = minuteTicks(s, TODAY, m);
        const traded = [...t.p].filter((_, i) => t.v[i] > 0);
        expect(Math.max(d.o[m], ...traded)).toBe(d.h[m]);
        expect(Math.min(d.o[m], ...traded)).toBe(d.l[m]);
        expect(t.p[59]).toBe(d.c[m]);
        expect(t.v.reduce((x, y) => x + y, 0)).toBe(d.v[m]);
      }
    }
  });

  it('列表、分时末点、日K与周K最后一根、最新一笔成交价格一致', () => {
    for (const s of STOCKS) {
      const q = quoteAt(s, NOW);
      const mins = minuteSeries(s, NOW);
      const day = dailyBars(s, NOW, 30).at(-1)!;
      const week = weeklyBars(s, NOW, 3).at(-1)!;
      expect(mins.at(-1)!.price).toBe(q.last);
      expect(day).toMatchObject({ open: q.open, high: q.high, low: q.low, close: q.last, volume: q.volume });
      expect(week.close).toBe(q.last);
      expect(recentTicks(s, NOW, 1)[0].price).toBe(q.last);
      expect(mins.reduce((x, p) => x + p.volume, 0)).toBe(q.volume);
    }
  });

  it('当天收盘后的日K与盘中最后一秒看到的一致', () => {
    const end = dayStart(TODAY + 1) - 1;
    for (const s of some) {
      const live = dailyBars(s, end, 5).at(-1)!;
      const closed = dailyBars(s, end + 1, 5).at(-2)!;
      expect({ ...closed, amount: 0 }).toEqual({ ...live, amount: 0 });
      expect(closed.amount / live.amount).toBeCloseTo(1, 9);
    }
  });

  it('周K由周一至周日的日K聚合', () => {
    const daily = dailyBars(some[0], NOW, 60);
    const weekly = toWeekly(daily);
    expect(weekly.reduce((x, b) => x + b.volume, 0)).toBeCloseTo(daily.reduce((x, b) => x + b.volume, 0));
    for (const b of weekly.slice(1)) expect((dayOf(b.sec) + 3) % 7).toBe(0);
  });
});

describe('涨跌停', () => {
  it('主板 10%，创业板 20%，四舍五入到分', () => {
    expect(limitUpOf(1005, 10)).toBe(1106);
    expect(limitDownOf(1005, 10)).toBe(905);
    expect(mustStock('300750').limitPct).toBe(20);
    expect(mustStock('600519').limitPct).toBe(10);
  });

  it('历史每天的最高最低都不越过涨跌停价，且能出现涨停', () => {
    let limitUps = 0;
    for (const s of STOCKS) {
      const bars = dailyBars(s, NOW, 200);
      for (let i = 1; i < bars.length; i++) {
        const up = limitUpOf(bars[i - 1].close, s.limitPct);
        expect(bars[i].high).toBeLessThanOrEqual(up);
        expect(bars[i].low).toBeGreaterThanOrEqual(limitDownOf(bars[i - 1].close, s.limitPct));
        expect(bars[i].high).toBeGreaterThanOrEqual(Math.max(bars[i].open, bars[i].close));
        expect(bars[i].low).toBeLessThanOrEqual(Math.min(bars[i].open, bars[i].close));
        if (bars[i].close === up) limitUps++;
      }
    }
    expect(limitUps).toBeGreaterThan(5);
  });

  it('长期价格围绕中枢波动，不会漂移到离谱的位置', () => {
    for (const s of STOCKS)
      for (let d = EPOCH_DAY; d < EPOCH_DAY + 3650; d += 30) {
        const r = closeOfDay(s, d) / (s.anchor * 100);
        expect(r).toBeGreaterThan(0.4);
        expect(r).toBeLessThan(2.5);
      }
  });
});

describe('五档盘口', () => {
  it('卖盘递增、买盘递减、不交叉，最新价落在买一卖一之间', () => {
    for (const s of STOCKS)
      for (let t = NOW - 40; t < NOW; t++) {
        const q = quoteAt(s, t);
        const { asks, bids } = bookAt(s, t, q);
        asks.slice(1).forEach((l, i) => expect(l.price).toBeGreaterThan(asks[i].price));
        bids.slice(1).forEach((l, i) => expect(l.price).toBeLessThan(bids[i].price));
        if (asks.length) expect(asks[0].price).toBeGreaterThanOrEqual(q.last);
        if (bids.length) expect(bids[0].price).toBeLessThanOrEqual(q.last);
        if (asks.length && bids.length) expect(bids[0].price).toBeLessThan(asks[0].price);
        for (const l of [...asks, ...bids]) {
          expect(l.price).toBeLessThanOrEqual(q.limitUp);
          expect(l.price).toBeGreaterThanOrEqual(q.limitDown);
          expect(l.lots).toBeGreaterThan(0);
        }
      }
  });

  it('封涨停时没有卖盘，封跌停时没有买盘', () => {
    let up = 0;
    let down = 0;
    for (const s of STOCKS)
      for (let d = TODAY - 120; d < TODAY; d++) {
        const q = quoteAt(s, dayStart(d + 1) - 1);
        if (q.last === q.limitUp) {
          expect(bookAt(s, dayStart(d + 1) - 1).asks).toEqual([]);
          up++;
        } else if (q.last === q.limitDown) {
          expect(bookAt(s, dayStart(d + 1) - 1).bids).toEqual([]);
          down++;
        }
      }
    expect(up).toBeGreaterThan(0);
    expect(down).toBeGreaterThan(0);
  });
});

describe('指数与搜索', () => {
  it('指数涨跌幅落在成分股涨跌幅范围内', () => {
    const quotes = allQuotes(NOW);
    const pcts = [...quotes.values()].map((q) => q.pct);
    for (const i of indexQuotes(quotes)) {
      expect(i.pct).toBeGreaterThan(Math.min(...pcts));
      expect(i.pct).toBeLessThan(Math.max(...pcts));
    }
  });
  it('支持代码、名称、拼音首字母', () => {
    expect(searchStocks('600519')[0].name).toBe('贵州茅台');
    expect(searchStocks('茅台')[0].code).toBe('600519');
    expect(searchStocks('GZMT')[0].code).toBe('600519');
    expect(searchStocks('zgsh').map((s) => s.name)).toEqual(['中国石化', '中国神华']);
    expect(searchStocks('不存在')).toEqual([]);
  });
  it('股票代码不重复', () => {
    expect(new Set(STOCKS.map((s) => s.code)).size).toBe(STOCKS.length);
  });
});
