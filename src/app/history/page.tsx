"use client";

import { useEffect, useState } from "react";
import type { DailyReport } from "@/lib/analysis/types";
import { formatMoney, formatPct, formatShanghaiTime, pnlClass } from "@/lib/format";

type HistoryItem = { reportDate: string; generatedAt: string; headline: string };

export default function HistoryPage() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [report, setReport] = useState<DailyReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/report?history=1")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "读取历史失败");
        setItems(data.reports);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "读取历史失败"));
  }, []);

  async function open(date: string) {
    setError("");
    const response = await fetch(`/api/report?date=${date}`);
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "读取日报失败");
      return;
    }
    setReport(data.report);
  }

  return (
    <main className="page">
      <div className="hero">
        <div>
          <div className="kicker">Archive</div>
          <h1>历史日报</h1>
          <p className="muted">每个美东日期保留一份简报，方便回看当时的组合状态。</p>
        </div>
      </div>
      {error ? <div className="banner">{error}</div> : null}
      <section className="card" style={{ marginBottom: 16 }}>
        {items.length === 0 ? (
          <p className="muted">还没有历史日报。先打开今日简报生成第一份。</p>
          ) : (
          <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>摘要</th>
                <th>生成时间</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.reportDate}>
                  <td>
                    <button className="btn secondary" onClick={() => void open(item.reportDate)}>
                      {item.reportDate}
                    </button>
                  </td>
                  <td>{item.headline}</td>
                  <td className="muted">{formatShanghaiTime(item.generatedAt)} 北京时间</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </section>
      {report ? (
        <section className="card">
          <h2>
            {report.reportDate} · {report.headline}
          </h2>
          <p>
            市值 {formatMoney(report.totals.marketValue, 0)} · 当日{" "}
            <span className={pnlClass(report.totals.dayPnl)}>{formatPct(report.totals.dayPnlPercent, 2, true)}</span>
          </p>
          <ul className="list">
            {report.summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
