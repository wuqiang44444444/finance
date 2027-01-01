"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Sparkline } from "@/components/Sparkline";
import type { DailyReport } from "@/lib/analysis/types";
import { formatMoney, formatPct, formatShanghaiTime, marketStateLabel, pnlClass } from "@/lib/format";

export default function HomePage() {
  const [report, setReport] = useState<DailyReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load(force = false) {
    setError("");
    if (force) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await fetch("/api/report", {
        method: force ? "POST" : "GET",
        headers: force ? { "content-type": "application/json" } : undefined,
        body: force ? JSON.stringify({ force: true }) : undefined,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "读取日报失败");
      setReport(data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : "读取日报失败");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void load(false);
  }, []);

  return (
    <main className="page">
      <div className="hero">
        <div>
          <div className="kicker">Daily Brief</div>
          <h1>{report?.headline ?? "正在生成今日持仓简报"}</h1>
          <p className="muted">
            {report
              ? `${report.reportDate} · ${marketStateLabel(report.marketState)} · 生成于 ${formatShanghaiTime(report.generatedAt)} 北京时间`
              : "首次打开会拉取最新行情，大约需要十几秒。"}
          </p>
        </div>
        <div className="row-actions">
          <button className="btn" onClick={() => void load(true)} disabled={refreshing || loading}>
            {refreshing ? "正在重算…" : "重新分析"}
          </button>
          <Link className="btn secondary" href="/holdings">
            管理持仓
          </Link>
        </div>
      </div>

      {error ? <div className="banner">{error}</div> : null}
      {loading ? <div className="card">正在读取行情并分析组合，请稍候。</div> : null}

      {report ? (
        <div className="stack">
          {report.holdings.length === 0 ? (
            <div className="banner">
              还没有持仓。去 <Link href="/holdings">我的持仓</Link> 录入股票，或先载入示例组合查看完整日报。
            </div>
          ) : null}

          <section className="grid-4">
            <article className="card kpi">
              <div className="label">组合市值</div>
              <div className="value">{formatMoney(report.totals.marketValue, 0)}</div>
              <div className="sub muted">{report.totals.holdingsCount} 只持仓</div>
            </article>
            <article className="card kpi">
              <div className="label">今日盈亏</div>
              <div className={`value ${pnlClass(report.totals.dayPnl)}`}>{formatMoney(report.totals.dayPnl, 0)}</div>
              <div className={`sub ${pnlClass(report.totals.dayPnl)}`}>{formatPct(report.totals.dayPnlPercent, 2, true)}</div>
            </article>
            <article className="card kpi">
              <div className="label">累计盈亏</div>
              <div className={`value ${pnlClass(report.totals.totalPnl)}`}>{formatMoney(report.totals.totalPnl, 0)}</div>
              <div className={`sub ${pnlClass(report.totals.totalPnl)}`}>{formatPct(report.totals.totalPnlPercent, 1, true)}</div>
            </article>
            <article className="card kpi">
              <div className="label">相对标普贝塔</div>
              <div className="value">{report.totals.beta === null ? "—" : report.totals.beta.toFixed(2)}</div>
              <div className="sub muted">前三大仓位 {(report.totals.top3Weight * 100).toFixed(0)}%</div>
            </article>
          </section>

          <section className="grid-2">
            <article className="card">
              <h2>今日解读</h2>
              <ul className="list">
                {report.summary.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <h3 style={{ marginTop: 18 }}>建议动作</h3>
              <ul className="list">
                {report.actions.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </article>
            <article className="card">
              <h2>市场温度</h2>
              <div className="stack">
                {report.indexes.map((item) => (
                  <div key={item.symbol} style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>
                      {item.name} <span className="muted">{item.symbol}</span>
                    </span>
                    <span className={pnlClass(item.changePercent)}>
                      {item.price.toFixed(2)} · {formatPct(item.changePercent, 2, true)}
                    </span>
                  </div>
                ))}
              </div>
              <h3 style={{ marginTop: 18 }}>行业分布</h3>
              <div className="bars">
                {report.sectors.length === 0 ? <p className="muted">录入持仓后显示行业权重。</p> : null}
                {report.sectors.map((slice) => (
                  <div className="bar-row" key={slice.sector}>
                    <span>{slice.sector}</span>
                    <div className="bar">
                      <span style={{ width: `${Math.max(slice.weight * 100, 4)}%` }} />
                    </div>
                    <span>{(slice.weight * 100).toFixed(0)}%</span>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="card">
            <h2>持仓明细</h2>
            {report.holdings.length === 0 ? (
              <p className="muted">暂无持仓。</p>
            ) : (
              <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>代码</th>
                    <th>现价</th>
                    <th>今日</th>
                    <th>市值</th>
                    <th>权重</th>
                    <th>累计</th>
                    <th>走势</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {report.holdings.map((item) => (
                    <tr key={item.symbol}>
                      <td>
                        <Link href={`/stocks/${item.symbol}`}>
                          <strong>{item.symbol}</strong>
                        </Link>
                        <div className="muted">{item.name}</div>
                      </td>
                      <td>{formatMoney(item.price)}</td>
                      <td className={pnlClass(item.dayPnlPercent)}>{formatPct(item.dayPnlPercent, 2, true)}</td>
                      <td>{formatMoney(item.marketValue, 0)}</td>
                      <td>{(item.weight * 100).toFixed(1)}%</td>
                      <td className={pnlClass(item.totalPnl)}>{formatPct(item.totalPnlPercent, 1, true)}</td>
                      <td style={{ width: 120 }}>
                        <Sparkline values={item.sparkline} positive={item.return1m === null ? undefined : item.return1m >= 0} />
                      </td>
                      <td>
                        <span className={`pill ${item.stance === "注意风险" ? "bad" : item.stance === "趋势偏强" ? "good" : "warn"}`}>
                          {item.stance}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </section>

          <section className="grid-2">
            <article className="card">
              <h2>风险提示</h2>
              <ul className="list">
                {report.risks.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </article>
            <article className="card">
              <h2>今日新机会</h2>
              <div className="stack">
                {report.opportunities.slice(0, 3).map((item) => (
                  <Link key={item.symbol} href={`/stocks/${item.symbol}`} className="opp">
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <strong>
                        {item.symbol} · {item.name}
                      </strong>
                      <span className={pnlClass(item.changePercent)}>{formatPct(item.changePercent, 2, true)}</span>
                    </div>
                    <div className="muted">{item.reasons[0]}</div>
                  </Link>
                ))}
              </div>
              <div style={{ marginTop: 14 }}>
                <Link href="/opportunities">查看全部机会 →</Link>
              </div>
            </article>
          </section>

          <section className="card news">
            <h2>相关新闻</h2>
            <div className="stack">
              {report.news.length === 0 ? <p className="muted">暂时没有抓到新闻。</p> : null}
              {report.news.map((item) => (
                <div key={`${item.symbol}-${item.link}`}>
                  <span className="pill">{item.symbol}</span>{" "}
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
