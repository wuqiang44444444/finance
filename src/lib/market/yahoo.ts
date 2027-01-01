import { yahooSymbol } from "../symbols";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

type YahooSession = { cookie: string; crumb: string; at: number };

const g = globalThis as unknown as {
  yahooSession?: YahooSession;
  yahooQuoteCache?: Map<string, { at: number; quote: Quote }>;
  yahooChartCache?: Map<string, { at: number; chart: ChartSeries }>;
};

export type Quote = {
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  currency: string;
  marketState: string;
  marketTime: number | null;
  delayedBy: number | null;
  fiftyDayAverage: number | null;
  twoHundredDayAverage: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  fiftyTwoWeekChangePercent: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  marketCap: number | null;
  volume: number | null;
  avgVolume: number | null;
  dividendYield: number | null;
  eps: number | null;
  analystRating: string | null;
  earningsTimestamp: number | null;
  quoteType: string | null;
  exchange: string | null;
};

export type ChartPoint = { t: number; close: number; volume: number | null };

export type ChartSeries = {
  symbol: string;
  name: string;
  currency: string;
  price: number;
  previousClose: number;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  marketTime: number | null;
  points: ChartPoint[];
};

export type NewsItem = {
  title: string;
  publisher: string;
  link: string;
  publishedAt: number | null;
};

export type SearchHit = {
  symbol: string;
  name: string;
  exchange: string;
  quoteType: string;
  sector: string | null;
};

export type Fundamentals = {
  symbol: string;
  sector: string | null;
  industry: string | null;
  summary: string | null;
  recommendation: string | null;
  targetMean: number | null;
  profitMargin: number | null;
  revenueGrowth: number | null;
  earningsDate: string | null;
  website: string | null;
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

async function yahooFetch(url: string, cookie?: string): Promise<Response> {
  const headers: Record<string, string> = {
    "User-Agent": UA,
    Accept: "application/json,text/plain,*/*",
  };
  if (cookie) headers.Cookie = cookie;
  return fetch(url, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
}

function readCookies(response: Response): string {
  const cookies = response.headers.getSetCookie?.() ?? [];
  return cookies.map((item) => item.split(";")[0]).filter(Boolean).join("; ");
}

async function ensureSession(force = false): Promise<YahooSession> {
  const existing = g.yahooSession;
  if (!force && existing && Date.now() - existing.at < 30 * 60 * 1000) return existing;
  const fc = await yahooFetch("https://fc.yahoo.com");
  const cookie = readCookies(fc) || existing?.cookie || "";
  const crumbRes = await yahooFetch("https://query1.finance.yahoo.com/v1/test/getcrumb", cookie);
  const crumb = (await crumbRes.text()).trim();
  if (!crumbRes.ok || crumb === "" || crumb.includes("<")) {
    throw new Error("无法获取行情会话");
  }
  const session = { cookie, crumb, at: Date.now() };
  g.yahooSession = session;
  return session;
}

async function yahooJson(url: string, needsCrumb: boolean): Promise<unknown> {
  if (!needsCrumb) {
    const response = await yahooFetch(url);
    if (!response.ok) throw new Error(`行情请求失败 (${response.status})`);
    return response.json();
  }
  let session = await ensureSession();
  const join = url.includes("?") ? "&" : "?";
  let response = await yahooFetch(`${url}${join}crumb=${encodeURIComponent(session.crumb)}`, session.cookie);
  if (response.status === 401) {
    session = await ensureSession(true);
    response = await yahooFetch(`${url}${join}crumb=${encodeURIComponent(session.crumb)}`, session.cookie);
  }
  if (!response.ok) throw new Error(`行情请求失败 (${response.status})`);
  return response.json();
}

function mapQuote(raw: Record<string, unknown>): Quote | null {
  const symbol = str(raw.symbol);
  const price = num(raw.regularMarketPrice);
  if (!symbol || price === null) return null;
  const previousClose = num(raw.regularMarketPreviousClose) ?? price;
  const change = num(raw.regularMarketChange) ?? price - previousClose;
  const changePercent = num(raw.regularMarketChangePercent) ?? (previousClose ? (change / previousClose) * 100 : 0);
  const dividendYield = num(raw.trailingAnnualDividendYield) ?? (num(raw.dividendYield) !== null ? (num(raw.dividendYield)! > 1 ? num(raw.dividendYield)! / 100 : num(raw.dividendYield)) : null);
  return {
    symbol: symbol.replace(/-/g, "."),
    name: str(raw.longName) || str(raw.shortName) || symbol,
    price,
    previousClose,
    change,
    changePercent,
    currency: str(raw.currency) || "USD",
    marketState: str(raw.marketState) || "UNKNOWN",
    marketTime: num(raw.regularMarketTime),
    delayedBy: num(raw.exchangeDataDelayedBy),
    fiftyDayAverage: num(raw.fiftyDayAverage),
    twoHundredDayAverage: num(raw.twoHundredDayAverage),
    fiftyTwoWeekHigh: num(raw.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: num(raw.fiftyTwoWeekLow),
    fiftyTwoWeekChangePercent: num(raw.fiftyTwoWeekChangePercent),
    trailingPE: num(raw.trailingPE),
    forwardPE: num(raw.forwardPE),
    marketCap: num(raw.marketCap),
    volume: num(raw.regularMarketVolume),
    avgVolume: num(raw.averageDailyVolume3Month),
    dividendYield,
    eps: num(raw.epsTrailingTwelveMonths),
    analystRating: str(raw.averageAnalystRating),
    earningsTimestamp: num(raw.earningsTimestampStart) ?? num(raw.earningsTimestamp),
    quoteType: str(raw.quoteType),
    exchange: str(raw.fullExchangeName) || str(raw.exchange),
  };
}

export async function getQuotes(symbols: string[]): Promise<Map<string, Quote>> {
  const unique = [...new Set(symbols.map((s) => s.trim()).filter(Boolean))];
  const out = new Map<string, Quote>();
  g.yahooQuoteCache ??= new Map();
  const missing: string[] = [];
  for (const symbol of unique) {
    const cached = g.yahooQuoteCache.get(symbol);
    if (cached && Date.now() - cached.at < 60_000) out.set(symbol, cached.quote);
    else missing.push(symbol);
  }
  for (let i = 0; i < missing.length; i += 40) {
    const batch = missing.slice(i, i + 40);
    const yahoo = batch.map(yahooSymbol).join(",");
    const data = (await yahooJson(
      `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${encodeURIComponent(yahoo)}`,
      true,
    )) as { quoteResponse?: { result?: Record<string, unknown>[] } };
    for (const raw of data.quoteResponse?.result ?? []) {
      const quote = mapQuote(raw);
      if (!quote) continue;
      g.yahooQuoteCache.set(quote.symbol, { at: Date.now(), quote });
      out.set(quote.symbol, quote);
    }
  }
  return out;
}

export async function getChart(symbol: string, range = "1y"): Promise<ChartSeries> {
  g.yahooChartCache ??= new Map();
  const key = `${symbol}:${range}`;
  const cached = g.yahooChartCache.get(key);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.chart;
  const data = (await yahooJson(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(symbol))}?interval=1d&range=${encodeURIComponent(range)}`,
    false,
  )) as {
    chart?: {
      result?: Array<{
        meta?: Record<string, unknown>;
        timestamp?: number[];
        indicators?: { quote?: Array<{ close?: Array<number | null>; volume?: Array<number | null> }> };
      }>;
    };
  };
  const result = data.chart?.result?.[0];
  if (!result?.meta) throw new Error(`找不到 ${symbol} 的行情`);
  const closes = result.indicators?.quote?.[0]?.close ?? [];
  const volumes = result.indicators?.quote?.[0]?.volume ?? [];
  const points: ChartPoint[] = [];
  for (let i = 0; i < (result.timestamp?.length ?? 0); i += 1) {
    const close = closes[i];
    if (typeof close !== "number" || !Number.isFinite(close)) continue;
    points.push({
      t: result.timestamp![i],
      close,
      volume: typeof volumes[i] === "number" ? volumes[i]! : null,
    });
  }
  const meta = result.meta;
  const chart: ChartSeries = {
    symbol: displayFromMeta(str(meta.symbol) || symbol),
    name: str(meta.longName) || str(meta.shortName) || symbol,
    currency: str(meta.currency) || "USD",
    price: num(meta.regularMarketPrice) ?? points.at(-1)?.close ?? 0,
    previousClose: num(meta.chartPreviousClose) ?? points.at(-2)?.close ?? 0,
    fiftyTwoWeekHigh: num(meta.fiftyTwoWeekHigh),
    fiftyTwoWeekLow: num(meta.fiftyTwoWeekLow),
    marketTime: num(meta.regularMarketTime),
    points,
  };
  g.yahooChartCache.set(key, { at: Date.now(), chart });
  return chart;
}

function displayFromMeta(symbol: string): string {
  return symbol.replace(/-/g, ".");
}

export async function getCharts(symbols: string[], range = "1y"): Promise<Map<string, ChartSeries>> {
  const out = new Map<string, ChartSeries>();
  const unique = [...new Set(symbols)];
  const queue = [...unique];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length > 0) {
      const symbol = queue.shift();
      if (!symbol) return;
      try {
        out.set(symbol, await getChart(symbol, range));
      } catch {
        // Skip symbols Yahoo cannot chart; callers handle missing series.
      }
    }
  });
  await Promise.all(workers);
  return out;
}

export async function searchSymbols(query: string): Promise<SearchHit[]> {
  const q = query.trim().slice(0, 40);
  if (q === "") return [];
  const data = (await yahooJson(
    `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`,
    false,
  )) as { quotes?: Array<Record<string, unknown>> };
  return (data.quotes ?? [])
    .map((item) => ({
      symbol: (str(item.symbol) || "").replace(/-/g, "."),
      name: str(item.longname) || str(item.shortname) || str(item.symbol) || "",
      exchange: str(item.exchDisp) || str(item.exchange) || "",
      quoteType: str(item.quoteType) || "",
      sector: str(item.sectorDisp) || str(item.sector),
    }))
    .filter((item) => item.symbol && (item.quoteType === "EQUITY" || item.quoteType === "ETF"))
    .filter((item) => !/\.(TO|V|NE|CN|L|DE|PA|HK|SS|SZ|AX|T|SW)$/i.test(item.symbol))
    .sort((a, b) => Number(b.symbol === q.toUpperCase()) - Number(a.symbol === q.toUpperCase()));
}

export async function getNews(symbol: string): Promise<NewsItem[]> {
  const data = (await yahooJson(
    `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(yahooSymbol(symbol))}&quotesCount=1&newsCount=6`,
    false,
  )) as { news?: Array<Record<string, unknown>> };
  return (data.news ?? [])
    .map((item) => ({
      title: str(item.title) || "",
      publisher: str(item.publisher) || "",
      link: str(item.link) || "",
      publishedAt: num(item.providerPublishTime),
    }))
    .filter((item) => item.title && item.link.startsWith("https://"));
}

function rawNum(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value && typeof value === "object" && "raw" in value) return num((value as { raw: unknown }).raw);
  return null;
}

function rawStr(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "fmt" in value) return str((value as { fmt: unknown }).fmt);
  return null;
}

export async function getFundamentals(symbol: string): Promise<Fundamentals | null> {
  try {
    const data = (await yahooJson(
      `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(yahooSymbol(symbol))}?modules=assetProfile,financialData,calendarEvents,summaryDetail`,
      true,
    )) as { quoteSummary?: { result?: Array<Record<string, unknown>> } };
    const result = data.quoteSummary?.result?.[0];
    if (!result) return null;
    const profile = (result.assetProfile ?? {}) as Record<string, unknown>;
    const financial = (result.financialData ?? {}) as Record<string, unknown>;
    const calendar = (result.calendarEvents ?? {}) as Record<string, unknown>;
    const earnings = (calendar.earnings ?? {}) as Record<string, unknown>;
    const dates = Array.isArray(earnings.earningsDate) ? earnings.earningsDate : [];
    return {
      symbol,
      sector: str(profile.sector),
      industry: str(profile.industry),
      summary: str(profile.longBusinessSummary),
      recommendation: str(financial.recommendationKey),
      targetMean: rawNum(financial.targetMeanPrice),
      profitMargin: rawNum(financial.profitMargins),
      revenueGrowth: rawNum(financial.revenueGrowth),
      earningsDate: rawStr(dates[0]),
      website: str(profile.website),
    };
  } catch {
    return null;
  }
}
