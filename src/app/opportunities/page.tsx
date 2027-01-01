"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Sparkline } from "@/components/Sparkline";
import type { DailyReport } from "@/lib/analysis/types";
import { formatMoney, formatPct, pnlClass } from "@/lib/format";

export default function OpportunitiesPage() {
  const [report, setReport] = useState<DailyReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/report")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取机会失败");
        setReport(data.report);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "读取机会失败"));
  }, []);

  return (
    <main className="page">
      <div className="hero">
        <div>
          <div className="kicker">Ideas</div>
          <h1>今日新机会</h1>
          <p className="muted">从标普 100 里排除已持仓股票，按趋势、估值、分析师评级和组合分散度打分。</p>
        </div>
      </div>
      {error ? <div className="banner">{error}</div> : null}
      {!report && !error ? <div className="card">正在扫描大型美股，请稍候。</div> : null}
      <div className="grid-2">
        {report?.opportunities.map((item) => (
          <article className="card opp" key={item.symbol}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <div>
                <Link href={`/stocks/${item.symbol}`}>
                  <h2 style={{ marginBottom: 4 }}>
                    {item.symbol} · {item.name}
                  </h2>
                </Link>
                <div className="muted">
                  {item.sector} · 评分 {item.score.toFixed(2)}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div>{formatMoney(item.price)}</div>
                <div className={pnlClass(item.changePercent)}>{formatPct(item.changePercent, 2, true)}</div>
              </div>
            </div>
            <Sparkline values={item.sparkline} positive={(item.return1m ?? 0) >= 0} />
            <div className="muted">
              近一月 {formatPct(item.return1m)} · 近三月相对标普超额 {formatPct(item.vsSpy3m)} · 市盈率{" "}
              {item.pe === null ? "—" : item.pe.toFixed(1)}
            </div>
            <ul className="list">
              {item.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            {item.risks.length > 0 ? (
              <ul className="list">
                {item.risks.map((risk) => (
                  <li key={risk} className="muted">
                    {risk}
                  </li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
    </main>
  );
}
