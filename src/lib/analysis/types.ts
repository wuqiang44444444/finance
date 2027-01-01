export type MarketIndex = {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
};

export type HoldingAnalysis = {
  symbol: string;
  name: string;
  sector: string;
  shares: number;
  costBasis: number;
  price: number;
  marketValue: number;
  costValue: number;
  dayPnl: number;
  dayPnlPercent: number;
  totalPnl: number;
  totalPnlPercent: number;
  weight: number;
  rsi: number | null;
  sma50: number | null;
  sma200: number | null;
  return1m: number | null;
  return3m: number | null;
  ytd: number | null;
  volatility: number | null;
  drawdown: number | null;
  beta: number | null;
  pe: number | null;
  analystRating: string | null;
  earningsDate: string | null;
  sparkline: number[];
  stance: "持有观察" | "注意风险" | "趋势偏强" | "估值偏高";
  notes: string[];
};

export type SectorSlice = {
  sector: string;
  weight: number;
  value: number;
};

export type Opportunity = {
  symbol: string;
  name: string;
  sector: string;
  price: number;
  changePercent: number;
  score: number;
  pe: number | null;
  analystRating: string | null;
  return1m: number | null;
  vsSpy3m: number | null;
  reasons: string[];
  risks: string[];
  sparkline: number[];
};

export type NewsItem = {
  symbol: string;
  title: string;
  publisher: string;
  link: string;
  publishedAt: number | null;
};

export type DailyReport = {
  reportDate: string;
  generatedAt: string;
  marketState: string;
  delayedBy: number | null;
  headline: string;
  summary: string[];
  actions: string[];
  totals: {
    marketValue: number;
    costValue: number;
    dayPnl: number;
    dayPnlPercent: number;
    totalPnl: number;
    totalPnlPercent: number;
    beta: number | null;
    topWeight: number;
    top3Weight: number;
    holdingsCount: number;
  };
  indexes: MarketIndex[];
  holdings: HoldingAnalysis[];
  sectors: SectorSlice[];
  risks: string[];
  opportunities: Opportunity[];
  news: NewsItem[];
  disclaimer: string;
};
