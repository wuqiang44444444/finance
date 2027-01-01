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
import { sectorLabel } from "../market/universe";
import { getChart, getFundamentals, getNews, getQuotes } from "../market/yahoo";
import { normalizeSymbol } from "../symbols";

export async function getStockSnapshot(rawSymbol: string) {
  const symbol = normalizeSymbol(rawSymbol);
  if (!symbol) throw new Error("股票代码无效");
  const [quotes, chart, spy, fundamentals, news] = await Promise.all([
    getQuotes([symbol, "SPY"]),
    getChart(symbol, "1y"),
    getChart("SPY", "1y"),
    getFundamentals(symbol),
    getNews(symbol),
  ]);
  const quote = quotes.get(symbol);
  if (!quote && chart.points.length === 0) throw new Error("找不到这只股票");
  const values = closes(chart.points);
  const aligned = alignedReturns(chart.points, spy.points);
  return {
    symbol,
    name: quote?.name || chart.name,
    sector: sectorLabel(fundamentals?.sector, symbol),
    industry: fundamentals?.industry ?? null,
    summary: fundamentals?.summary ?? null,
    price: quote?.price ?? chart.price,
    change: quote?.change ?? 0,
    changePercent: quote?.changePercent ?? 0,
    previousClose: quote?.previousClose ?? chart.previousClose,
    marketState: quote?.marketState ?? "UNKNOWN",
    delayedBy: quote?.delayedBy ?? 15,
    marketCap: quote?.marketCap ?? null,
    pe: quote?.forwardPE ?? quote?.trailingPE ?? null,
    trailingPE: quote?.trailingPE ?? null,
    dividendYield: quote?.dividendYield ?? null,
    fiftyTwoWeekHigh: quote?.fiftyTwoWeekHigh ?? chart.fiftyTwoWeekHigh,
    fiftyTwoWeekLow: quote?.fiftyTwoWeekLow ?? chart.fiftyTwoWeekLow,
    analystRating: quote?.analystRating ?? fundamentals?.recommendation ?? null,
    targetMean: fundamentals?.targetMean ?? null,
    profitMargin: fundamentals?.profitMargin ?? null,
    revenueGrowth: fundamentals?.revenueGrowth ?? null,
    earningsDate: fundamentals?.earningsDate ?? null,
    rsi: rsi(values),
    sma50: sma(values, 50),
    sma200: sma(values, 200),
    return1m: periodReturn(values, 21),
    return3m: periodReturn(values, 63),
    ytd: ytdReturn(chart.points),
    volatility: volatility(values),
    drawdown: maxDrawdown(values.slice(-63)),
    beta: beta(aligned.stock, aligned.bench),
    points: chart.points.map((point) => ({ t: point.t, close: point.close })),
    news,
  };
}
