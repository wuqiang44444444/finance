"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PriceChart } from "@/components/Sparkline";
import { formatCompact, formatMoney, formatNumber, formatPct, marketStateLabel, pnlClass } from "@/lib/format";

type Stock = {
  symbol: string;
  name: string;
  sector: string;
  industry: string | null;
  summary: string | null;
  price: number;
  change: number;
  changePercent: number;
  marketState: string;
  marketCap: number | null;
  pe: number | null;
  trailingPE: number | null;
  dividendYield: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  analystRating: string | null;
  targetMean: number | null;
  profitMargin: number | null;
  revenueGrowth: number | null;
  earningsDate: string | null;
  rsi: number | null;
  sma50: number | null;
  sma200: number | null;
  return1m: number | null;
  return3m: number | null;
  ytd: number | null;
  volatility: number | null;
  drawdown: number | null;
  beta: number | null;
  points: Array<{ t: number; close: number }>;
  news: Array<{ title: string; publisher: string; link: string }>;
};

export default function StockPage() {
  const params = useParams<{ symbol: string }>();
  const [stock, setStock] = useState<Stock | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/stock/${encodeURIComponent(params.symbol)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取个股失败");
        setStock(data.stock);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "读取个股失败"));
  }, [params.symbol]);

  return (
    <main className="page">
      <p>
        <Link href="/">← 返回简报</Link>
      </p>
      {error ? <div className="banner">{error}</div> : null}
      {!stock && !error ? <div className="card">正在读取个股资料。</div> : null}
      {stock ? (
        <div className="stack">
          <div className="hero">
            <div>
              <div className="kicker">{stock.sector}</div>
              <h1>
                {stock.symbol} · {stock.name}
              </h1>
              <p className="muted">
                {marketStateLabel(stock.marketState)}
                {stock.industry ? ` · ${stock.industry}` : ""}
                {stock.earningsDate ? ` · 财报 ${stock.earningsDate}` : ""}
              </p>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontSize: 36 }}>{formatMoney(stock.price)}</div>
              <div className={pnlClass(stock.changePercent)}>
                {formatMoney(stock.change)} · {formatPct(stock.changePercent, 2, true)}
              </div>
            </div>
          </div>

          <section className="card">
            <PriceChart points={stock.points} />
          </section>

          <section className="grid-4">
            <article className="card kpi">
              <div className="label">市值</div>
              <div className="value" style={{ fontSize: 22 }}>
                {formatCompact(stock.marketCap)}
              </div>
            </article>
            <article className="card kpi">
              <div className="label">预期市盈率</div>
              <div className="value" style={{ fontSize: 22 }}>
                {formatNumber(stock.pe, 1)}
              </div>
            </article>
            <article className="card kpi">
              <div className="label">RSI / 贝塔</div>
              <div className="value" style={{ fontSize: 22 }}>
                {formatNumber(stock.rsi, 0)} / {formatNumber(stock.beta, 2)}
              </div>
            </article>
            <article className="card kpi">
              <div className="label">分析师目标价</div>
              <div className="value" style={{ fontSize: 22 }}>
                {stock.targetMean ? formatMoney(stock.targetMean) : "—"}
              </div>
            </article>
          </section>

          <section className="grid-2">
            <article className="card">
              <h2>技术与回报</h2>
              <table>
                <tbody>
                  <tr>
                    <td>近一月</td>
                    <td className={pnlClass(stock.return1m ?? 0)}>{formatPct(stock.return1m)}</td>
                  </tr>
                  <tr>
                    <td>近三月</td>
                    <td className={pnlClass(stock.return3m ?? 0)}>{formatPct(stock.return3m)}</td>
                  </tr>
                  <tr>
                    <td>今年以来</td>
                    <td className={pnlClass(stock.ytd ?? 0)}>{formatPct(stock.ytd)}</td>
                  </tr>
                  <tr>
                    <td>50 / 200 日均线</td>
                    <td>
                      {formatNumber(stock.sma50)} / {formatNumber(stock.sma200)}
                    </td>
                  </tr>
                  <tr>
                    <td>52 周区间</td>
                    <td>
                      {formatNumber(stock.fiftyTwoWeekLow)} – {formatNumber(stock.fiftyTwoWeekHigh)}
                    </td>
                  </tr>
                  <tr>
                    <td>波动率 / 近三月回撤</td>
                    <td>
                      {formatPct(stock.volatility)} / {formatPct(stock.drawdown)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </article>
            <article className="card">
              <h2>基本面摘要</h2>
              <p className="muted">
                股息率 {formatPct(stock.dividendYield)} · 利润率 {formatPct(stock.profitMargin)} · 营收增长{" "}
                {formatPct(stock.revenueGrowth)} · 评级 {stock.analystRating ?? "—"}
              </p>
              <p style={{ lineHeight: 1.7 }}>{stock.summary ? `${stock.summary.slice(0, 420)}…` : "暂无公司简介。"}</p>
            </article>
          </section>

          <section className="card news">
            <h2>相关新闻</h2>
            <div className="stack">
              {stock.news.map((item) => (
                <div key={item.link}>
                  <a href={item.link} target="_blank" rel="noreferrer">
                    {item.title}
                  </a>
                  <div className="muted">{item.publisher}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
