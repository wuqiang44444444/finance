import { listHoldings, nyDate, type Holding } from "../holdings";
import {
  alignedReturns,
  beta,
  closes,
  maxDrawdown,
  periodReturn,
  rsi,
  sma,
  volatility,
  ytdReturn,
} from "../market/indicators";
import { INDEXES, SAMPLE_HOLDINGS, SECTOR_BY_SYMBOL, SP100, sectorLabel } from "../market/universe";
import {
  getChart,
  getCharts,
  getFundamentals,
  getNews,
  getQuotes,
  type ChartSeries,
  type Quote,
} from "../market/yahoo";
import { sql } from "../db";
import type { DailyReport, HoldingAnalysis, Opportunity, SectorSlice } from "./types";

const DISCLAIMER =
  "本页分析基于公开延迟行情与规则化模型，仅供研究参考，不构成投资建议。买卖决策请自行判断，并注意行情可能延迟约 15 分钟。";

function money(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function earningsDate(quote: Quote | undefined, fallback: string | null): string | null {
  if (fallback) return fallback;
  if (!quote?.earningsTimestamp) return null;
  return new Date(quote.earningsTimestamp * 1000).toISOString().slice(0, 10);
}

function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const target = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(target)) return null;
  return Math.round((target - Date.now()) / 86_400_000);
}

function stanceFor(item: Omit<HoldingAnalysis, "stance" | "notes">): HoldingAnalysis["stance"] {
  if ((item.weight >= 0.28 || (item.rsi !== null && item.rsi >= 75) || (item.dayPnlPercent <= -3))) {
    return "注意风险";
  }
  if (item.pe !== null && item.pe >= 45) return "估值偏高";
  if (item.sma50 && item.sma200 && item.price > item.sma50 && item.sma50 > item.sma200) return "趋势偏强";
  return "持有观察";
}

function holdingNotes(item: Omit<HoldingAnalysis, "stance" | "notes">): string[] {
  const notes: string[] = [];
  if (item.weight >= 0.25) notes.push(`仓位占组合 ${(item.weight * 100).toFixed(1)}%，集中度偏高`);
  if (item.dayPnlPercent <= -3) notes.push(`今日下跌 ${item.dayPnlPercent.toFixed(1)}%，波动明显`);
  if (item.dayPnlPercent >= 3) notes.push(`今日上涨 ${item.dayPnlPercent.toFixed(1)}%`);
  if (item.rsi !== null && item.rsi >= 70) notes.push(`RSI ${item.rsi.toFixed(0)}，短线偏热`);
  if (item.rsi !== null && item.rsi <= 30) notes.push(`RSI ${item.rsi.toFixed(0)}，短线超卖`);
  if (item.sma200 && item.price < item.sma200) notes.push("价格位于 200 日均线下方，中期趋势偏弱");
  if (item.sma50 && item.sma200 && item.price > item.sma50 && item.sma50 > item.sma200) {
    notes.push("价格站上 50 日与 200 日均线，趋势仍偏强");
  }
  const until = daysUntil(item.earningsDate);
  if (until !== null && until >= 0 && until <= 10) notes.push(`约 ${until} 天后公布财报，波动可能加大`);
  if (item.pe !== null && item.pe >= 40) notes.push(`市盈率 ${item.pe.toFixed(1)}，估值不便宜`);
  if (notes.length === 0) notes.push("暂无突出风险信号，继续按原计划观察");
  return notes.slice(0, 4);
}

function analyzeHolding(
  holding: Holding,
  quote: Quote | undefined,
  chart: ChartSeries | undefined,
  spy: ChartSeries | undefined,
  totalValue: number,
  fundamentalsSector: string | null,
  earnings: string | null,
): HoldingAnalysis {
  const price = quote?.price ?? chart?.price ?? holding.costBasis;
  const prev = quote?.previousClose ?? chart?.previousClose ?? price;
  const marketValue = price * holding.shares;
  const costValue = holding.costBasis * holding.shares;
  const dayPnl = (price - prev) * holding.shares;
  const values = chart ? closes(chart.points) : [];
  const aligned = chart && spy ? alignedReturns(chart.points, spy.points) : { stock: [], bench: [] };
  const base = {
    symbol: holding.symbol,
    name: quote?.name || holding.name || holding.symbol,
    sector: sectorLabel(fundamentalsSector, holding.symbol),
    shares: holding.shares,
    costBasis: holding.costBasis,
    price,
    marketValue,
    costValue,
    dayPnl,
    dayPnlPercent: prev ? ((price - prev) / prev) * 100 : 0,
    totalPnl: marketValue - costValue,
    totalPnlPercent: costValue ? ((marketValue - costValue) / costValue) * 100 : 0,
    weight: totalValue > 0 ? marketValue / totalValue : 0,
    rsi: rsi(values),
    sma50: sma(values, 50) ?? quote?.fiftyDayAverage ?? null,
    sma200: sma(values, 200) ?? quote?.twoHundredDayAverage ?? null,
    return1m: periodReturn(values, 21),
    return3m: periodReturn(values, 63),
    ytd: chart ? ytdReturn(chart.points) : null,
    volatility: volatility(values),
    drawdown: maxDrawdown(values.slice(-63)),
    beta: beta(aligned.stock, aligned.bench),
    pe: quote?.forwardPE ?? quote?.trailingPE ?? null,
    analystRating: quote?.analystRating ?? null,
    earningsDate: earningsDate(quote, earnings),
    sparkline: values.slice(-40),
  };
  return { ...base, stance: stanceFor(base), notes: holdingNotes(base) };
}

function sectorSlices(holdings: HoldingAnalysis[]): SectorSlice[] {
  const total = holdings.reduce((sum, item) => sum + item.marketValue, 0);
  const map = new Map<string, number>();
  for (const item of holdings) {
    map.set(item.sector, (map.get(item.sector) ?? 0) + item.marketValue);
  }
  return [...map.entries()]
    .map(([sector, value]) => ({ sector, value, weight: total > 0 ? value / total : 0 }))
    .sort((a, b) => b.weight - a.weight);
}

function parseAnalyst(rating: string | null): number | null {
  if (!rating) return null;
  const match = rating.match(/^(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

function heldSet(holdings: Holding[]): Set<string> {
  const set = new Set(holdings.map((item) => item.symbol));
  if (set.has("GOOGL")) set.add("GOOG");
  if (set.has("GOOG")) set.add("GOOGL");
  return set;
}

async function scoreOpportunities(
  holdings: Holding[],
  sectors: SectorSlice[],
  spyQuote: Quote | undefined,
  spyChart: ChartSeries | undefined,
): Promise<Opportunity[]> {
  const owned = heldSet(holdings);
  const overweight = new Set(sectors.filter((item) => item.weight >= 0.4).map((item) => item.sector));
  const quotes = await getQuotes(SP100.map((item) => item.symbol));
  const spy52 = spyQuote?.fiftyTwoWeekChangePercent ?? 0;
  const ranked = SP100.filter((item) => !owned.has(item.symbol))
    .map((item) => {
      const quote = quotes.get(item.symbol);
      if (!quote || quote.price <= 0) return null;
      let score = 0;
      const reasons: string[] = [];
      const risks: string[] = [];
      if (quote.fiftyDayAverage && quote.price > quote.fiftyDayAverage) {
        score += 1 + Math.min((quote.price / quote.fiftyDayAverage - 1) * 4, 0.6);
        reasons.push("价格站上 50 日均线");
      }
      if (quote.twoHundredDayAverage && quote.price > quote.twoHundredDayAverage) {
        score += 1.4 + Math.min((quote.price / quote.twoHundredDayAverage - 1) * 2, 0.8);
        reasons.push("中期趋势仍在 200 日均线上方");
      } else if (quote.twoHundredDayAverage && quote.price < quote.twoHundredDayAverage) {
        score -= 0.8;
        risks.push("价格仍在 200 日均线下方");
      }
      if (
        quote.fiftyDayAverage &&
        quote.twoHundredDayAverage &&
        quote.fiftyDayAverage > quote.twoHundredDayAverage
      ) {
        score += 0.8;
      }
      const yearChange = quote.fiftyTwoWeekChangePercent ?? 0;
      if (yearChange > spy52) {
        score += 1 + Math.min((yearChange - spy52) / 40, 0.8);
        reasons.push("近一年走势强于标普 500");
      }
      const pe = quote.forwardPE ?? quote.trailingPE;
      if (pe !== null && pe >= 8 && pe <= 28) {
        score += 1.1 + (28 - pe) / 40;
        reasons.push(`预期市盈率 ${pe.toFixed(1)}，估值相对克制`);
      } else if (pe !== null && pe > 45) {
        score -= 0.9;
        risks.push(`市盈率 ${pe.toFixed(1)}，估值偏高`);
      }
      const analyst = parseAnalyst(quote.analystRating);
      if (analyst !== null && analyst <= 2.4) {
        score += 0.7;
        reasons.push(`分析师平均评级偏积极（${quote.analystRating}）`);
      }
      const high = quote.fiftyTwoWeekHigh;
      const low = quote.fiftyTwoWeekLow;
      if (high && low && high > low) {
        const pos = (quote.price - low) / (high - low);
        if (pos >= 0.55 && pos <= 0.88) {
          score += 0.5;
          reasons.push("处于一年区间中上沿，尚未过度拥挤");
        }
        if (pos > 0.96) {
          score -= 0.5;
          risks.push("接近 52 周高点，追高风险上升");
        }
      }
      if (overweight.has(item.sector)) {
        score -= 0.8;
        risks.push(`你的组合已较集中于${item.sector}`);
      } else if (holdings.length > 0 && !sectors.some((slice) => slice.sector === item.sector && slice.weight > 0.15)) {
        score += 0.9;
        reasons.push(`可分散当前组合，补充${item.sector}敞口`);
      }
      if (quote.changePercent <= -2.5 && quote.twoHundredDayAverage && quote.price > quote.twoHundredDayAverage) {
        score += 0.4;
        reasons.push("今日回调，但仍守住中期趋势");
      }
      if (reasons.length === 0) reasons.push("大型蓝筹，流动性充足，适合作为观察名单");
      return {
        symbol: item.symbol,
        name: quote.name || item.name,
        sector: item.sector,
        price: quote.price,
        changePercent: quote.changePercent,
        score,
        pe: pe ?? null,
        analystRating: quote.analystRating,
        return1m: null as number | null,
        vsSpy3m: null as number | null,
        reasons: reasons.slice(0, 3),
        risks: risks.slice(0, 2),
        sparkline: [] as number[],
        quote,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 16);

  const charts = await getCharts(ranked.map((item) => item.symbol), "6mo");
  const spyReturn3m = spyChart ? periodReturn(closes(spyChart.points), 63) : null;
  return ranked
    .map((item) => {
      const chart = charts.get(item.symbol);
      const values = chart ? closes(chart.points) : [];
      const ret3m = periodReturn(values, 63);
      const vsSpy3m = ret3m !== null && spyReturn3m !== null ? ret3m - spyReturn3m : null;
      const score = item.score + (vsSpy3m ?? 0) * 6;
      const reasons = [...item.reasons];
      if (vsSpy3m !== null && vsSpy3m > 0.03) reasons.unshift("近三月跑赢标普 500");
      return {
        symbol: item.symbol,
        name: item.name,
        sector: item.sector,
        price: item.price,
        changePercent: item.changePercent,
        score: Number(score.toFixed(2)),
        pe: item.pe,
        analystRating: item.analystRating,
        return1m: periodReturn(values, 21),
        vsSpy3m,
        reasons: reasons.slice(0, 3),
        risks: item.risks,
        sparkline: values.slice(-40),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

function buildNarrative(report: Omit<DailyReport, "headline" | "summary" | "actions" | "disclaimer">): {
  headline: string;
  summary: string[];
  actions: string[];
} {
  const { totals, holdings, indexes, opportunities, sectors } = report;
  const spy = indexes.find((item) => item.symbol === "SPY");
  const best = [...holdings].sort((a, b) => b.dayPnl - a.dayPnl)[0];
  const worst = [...holdings].sort((a, b) => a.dayPnl - b.dayPnl)[0];
  const headline =
    holdings.length === 0
      ? "先录入持仓，系统会按当日行情生成组合简报和新机会"
      : totals.dayPnl >= 0
        ? `组合今日上涨 ${money(totals.dayPnl)}，市值 ${money(totals.marketValue)}`
        : `组合今日回撤 ${money(totals.dayPnl)}，市值 ${money(totals.marketValue)}`;

  const summary: string[] = [];
  if (holdings.length === 0) {
    summary.push("当前还没有持仓。添加股票代码、股数和成本价后，我会按每个交易日的收盘数据复盘盈亏、集中度和风险。");
  } else {
    summary.push(
      `组合市值 ${money(totals.marketValue)}，今日 ${totals.dayPnl >= 0 ? "盈利" : "亏损"} ${money(Math.abs(totals.dayPnl))}（${totals.dayPnlPercent.toFixed(2)}%），累计盈亏 ${money(totals.totalPnl)}（${totals.totalPnlPercent.toFixed(1)}%）。`,
    );
    if (best && worst && best.symbol !== worst.symbol) {
      summary.push(
        `今日贡献最大的是 ${best.symbol}（${money(best.dayPnl)}），拖累最大的是 ${worst.symbol}（${money(worst.dayPnl)}）。`,
      );
    }
    if (spy) {
      const excess = totals.dayPnlPercent - spy.changePercent;
      summary.push(
        `标普 500 今日 ${spy.changePercent >= 0 ? "上涨" : "下跌"} ${Math.abs(spy.changePercent).toFixed(2)}%，组合相对大盘 ${excess >= 0 ? "跑赢" : "跑输"} ${Math.abs(excess).toFixed(2)} 个百分点。`,
      );
    }
    if (sectors[0]) {
      summary.push(
        `行业上，${sectors[0].sector}占比 ${(sectors[0].weight * 100).toFixed(0)}%${sectors[0].weight >= 0.4 ? "，集中度需要留意" : ""}。前三大持仓合计 ${(totals.top3Weight * 100).toFixed(0)}%。`,
      );
    }
  }
  if (opportunities[0]) {
    summary.push(
      `今日优先观察的新机会是 ${opportunities[0].symbol}（${opportunities[0].name}）：${opportunities[0].reasons[0]}。`,
    );
  }

  const actions: string[] = [];
  if (holdings.length === 0) {
    actions.push("先在持仓页录入真实仓位，或载入示例组合查看完整日报。");
  }
  for (const item of holdings.filter((row) => row.stance === "注意风险").slice(0, 3)) {
    actions.push(`${item.symbol}：${item.notes[0]}`);
  }
  if (totals.topWeight >= 0.3) {
    actions.push("单一持仓权重超过 30%，可评估是否需要降低集中度。");
  }
  if (opportunities[0]) {
    actions.push(`新机会先放入观察名单：${opportunities.slice(0, 3).map((item) => item.symbol).join("、")}，确认基本面后再决定是否建仓。`);
  }
  if (actions.length === 0) actions.push("今日没有必须立刻处理的信号，按原计划跟踪即可。");
  return { headline, summary, actions };
}

export async function buildDailyReport(owner: string): Promise<DailyReport> {
  const holdings = await listHoldings(owner);
  const symbols = holdings.map((item) => item.symbol);
  const indexSymbols = INDEXES.map((item) => item.symbol);
  const quotes = await getQuotes([...symbols, ...indexSymbols, "SPY"]);
  const charts = await getCharts([...symbols, "SPY"], "1y");
  const spyChart = charts.get("SPY") ?? (await getChart("SPY", "1y").catch(() => undefined));
  const spyQuote = quotes.get("SPY");

  const fundamentals = await Promise.all(
    holdings.slice(0, 12).map(async (item) => [item.symbol, await getFundamentals(item.symbol)] as const),
  );
  const fundMap = new Map(fundamentals);

  const provisionalValue = holdings.reduce((sum, holding) => {
    const price = quotes.get(holding.symbol)?.price ?? holding.costBasis;
    return sum + price * holding.shares;
  }, 0);

  const analyzed = holdings.map((holding) =>
    analyzeHolding(
      holding,
      quotes.get(holding.symbol),
      charts.get(holding.symbol),
      spyChart,
      provisionalValue,
      fundMap.get(holding.symbol)?.sector ?? SECTOR_BY_SYMBOL.get(holding.symbol) ?? null,
      fundMap.get(holding.symbol)?.earningsDate ?? null,
    ),
  );
  const marketValue = analyzed.reduce((sum, item) => sum + item.marketValue, 0);
  const costValue = analyzed.reduce((sum, item) => sum + item.costValue, 0);
  const dayPnl = analyzed.reduce((sum, item) => sum + item.dayPnl, 0);
  const prevValue = marketValue - dayPnl;
  const weights = [...analyzed].sort((a, b) => b.weight - a.weight);
  const sectors = sectorSlices(analyzed);
  const betaWeighted =
    marketValue > 0
      ? analyzed.reduce((sum, item) => sum + (item.beta ?? 1) * item.marketValue, 0) / marketValue
      : null;

  const indexes = INDEXES.map((item) => {
    const quote = quotes.get(item.symbol);
    return {
      symbol: item.symbol,
      name: item.name,
      price: quote?.price ?? 0,
      changePercent: quote?.changePercent ?? 0,
    };
  }).filter((item) => item.price > 0);

  const opportunities = await scoreOpportunities(holdings, sectors, spyQuote, spyChart);

  const newsSymbols = (holdings.length > 0 ? holdings : SAMPLE_HOLDINGS.map((item) => ({ symbol: item.symbol })))
    .slice(0, 5)
    .map((item) => item.symbol);
  const newsLists = await Promise.all(
    newsSymbols.map(async (symbol) => {
      const items = await getNews(symbol).catch(() => []);
      return items.slice(0, 2).map((item) => ({ symbol, ...item }));
    }),
  );

  const risks: string[] = [];
  if (weights[0] && weights[0].weight >= 0.25) {
    risks.push(`${weights[0].symbol} 权重 ${(weights[0].weight * 100).toFixed(1)}%，单一标的影响过大。`);
  }
  if (sectors[0] && sectors[0].weight >= 0.45) {
    risks.push(`${sectors[0].sector} 占比 ${(sectors[0].weight * 100).toFixed(0)}%，行业暴露偏集中。`);
  }
  if (betaWeighted !== null && betaWeighted >= 1.25) {
    risks.push(`组合相对标普的估算贝塔约 ${betaWeighted.toFixed(2)}，大盘波动会被放大。`);
  }
  for (const item of analyzed) {
    const until = daysUntil(item.earningsDate);
    if (until !== null && until >= 0 && until <= 7) {
      risks.push(`${item.symbol} 将在 ${item.earningsDate} 前后公布财报。`);
    }
  }
  const vix = indexes.find((item) => item.symbol === "^VIX");
  if (vix && vix.price >= 22) risks.push(`VIX 升至 ${vix.price.toFixed(1)}，市场避险情绪升温。`);
  if (risks.length === 0 && holdings.length > 0) risks.push("今日未触发高优先级风险规则，仍需关注隔夜消息与财报日程。");

  const firstQuote = [...quotes.values()][0];
  const draft = {
    reportDate: nyDate(),
    generatedAt: new Date().toISOString(),
    marketState: firstQuote?.marketState ?? "UNKNOWN",
    delayedBy: firstQuote?.delayedBy ?? 15,
    totals: {
      marketValue,
      costValue,
      dayPnl,
      dayPnlPercent: prevValue ? (dayPnl / prevValue) * 100 : 0,
      totalPnl: marketValue - costValue,
      totalPnlPercent: costValue ? ((marketValue - costValue) / costValue) * 100 : 0,
      beta: betaWeighted,
      topWeight: weights[0]?.weight ?? 0,
      top3Weight: weights.slice(0, 3).reduce((sum, item) => sum + item.weight, 0),
      holdingsCount: holdings.length,
    },
    indexes,
    holdings: analyzed.sort((a, b) => b.marketValue - a.marketValue),
    sectors,
    risks,
    opportunities,
    news: newsLists.flat().slice(0, 8),
  };
  const narrative = buildNarrative(draft);
  return { ...draft, ...narrative, disclaimer: DISCLAIMER };
}

type ReportRow = { payload: DailyReport | string; created_at: string | Date; report_date: string };

export async function getSavedReport(owner: string, date = nyDate()): Promise<DailyReport | null> {
  const rows = await sql<ReportRow>(
    "select payload, created_at, report_date::text as report_date from daily_reports where owner = $1 and report_date = $2",
    [owner, date],
  );
  if (rows.length === 0) return null;
  const payload = typeof rows[0].payload === "string" ? (JSON.parse(rows[0].payload) as DailyReport) : rows[0].payload;
  return payload;
}

export async function listReportDates(owner: string): Promise<Array<{ reportDate: string; generatedAt: string; headline: string }>> {
  const rows = await sql<ReportRow>(
    "select payload, created_at, report_date::text as report_date from daily_reports where owner = $1 order by report_date desc limit 30",
    [owner],
  );
  return rows.map((row) => {
    const payload = typeof row.payload === "string" ? (JSON.parse(row.payload) as DailyReport) : row.payload;
    return {
      reportDate: row.report_date,
      generatedAt: new Date(row.created_at).toISOString(),
      headline: payload.headline,
    };
  });
}

const generating = new Map<string, Promise<DailyReport>>();
const lastRun = new Map<string, number>();

export async function getOrCreateReport(owner: string, force = false): Promise<DailyReport> {
  if (!force) {
    const saved = await getSavedReport(owner);
    if (saved) return saved;
  } else {
    const last = lastRun.get(owner) ?? 0;
    if (Date.now() - last < 90_000) {
      const saved = await getSavedReport(owner);
      if (saved) return saved;
    }
  }
  const pending = generating.get(owner);
  if (pending) return pending;
  const task = (async () => {
    const report = await buildDailyReport(owner);
    await sql(
      `insert into daily_reports (id, owner, report_date, payload)
       values ($1, $2, $3, $4::jsonb)
       on conflict (owner, report_date) do update set payload = excluded.payload, created_at = now()`,
      [crypto.randomUUID(), owner, report.reportDate, JSON.stringify(report)],
    );
    lastRun.set(owner, Date.now());
    return report;
  })().finally(() => generating.delete(owner));
  generating.set(owner, task);
  return task;
}
