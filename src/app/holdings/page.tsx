"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type Holding = {
  id: string;
  symbol: string;
  name: string;
  shares: number;
  costBasis: number;
  notes: string;
};

type SearchHit = { symbol: string; name: string; exchange: string };

export default function HoldingsPage() {
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [symbol, setSymbol] = useState("");
  const [shares, setShares] = useState("");
  const [costBasis, setCostBasis] = useState("");
  const [notes, setNotes] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const response = await fetch("/api/holdings");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "读取持仓失败");
    setHoldings(data.holdings);
  }

  useEffect(() => {
    refresh().catch((err: unknown) => setError(err instanceof Error ? err.message : "读取持仓失败"));
  }, []);

  useEffect(() => {
    if (symbol.trim().length < 1) {
      setHits([]);
      return;
    }
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(symbol.trim())}`)
        .then((response) => response.json())
        .then((data) => setHits(data.results ?? []))
        .catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [symbol]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/holdings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          symbol,
          shares: Number(shares),
          costBasis: Number(costBasis),
          notes,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "保存失败");
      setSymbol("");
      setShares("");
      setCostBasis("");
      setNotes("");
      setHits([]);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function loadSample() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/holdings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sample: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "载入失败");
      setHoldings(data.holdings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "载入失败");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    setError("");
    const response = await fetch(`/api/holdings/${id}`, { method: "DELETE" });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "删除失败");
      return;
    }
    await refresh();
  }

  async function saveRow(holding: Holding, nextShares: string, nextCost: string) {
    const response = await fetch(`/api/holdings/${holding.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shares: Number(nextShares), costBasis: Number(nextCost) }),
    });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error || "更新失败");
      return;
    }
    await refresh();
  }

  return (
    <main className="page">
      <div className="hero">
        <div>
          <div className="kicker">Portfolio</div>
          <h1>我的持仓</h1>
          <p className="muted">录入代码、股数和成本价。保存后，今日简报会按新仓位重算。</p>
        </div>
        <button className="btn secondary" onClick={() => void loadSample()} disabled={saving}>
          载入示例组合
        </button>
      </div>

      {error ? <div className="banner">{error}</div> : null}

      <section className="card" style={{ marginBottom: 16 }}>
        <h2>添加或更新持仓</h2>
        <form className="form" onSubmit={(event) => void onSubmit(event)}>
          <div style={{ position: "relative" }}>
            <input
              value={symbol}
              onChange={(event) => setSymbol(event.target.value.toUpperCase())}
              placeholder="代码，如 AAPL"
              required
            />
            {hits.length > 0 ? (
              <div className="suggest">
                {hits.map((hit) => (
                  <button
                    type="button"
                    key={hit.symbol}
                    onClick={() => {
                      setSymbol(hit.symbol);
                      setHits([]);
                    }}
                  >
                    <strong>{hit.symbol}</strong> {hit.name} <span className="muted">{hit.exchange}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <input value={shares} onChange={(event) => setShares(event.target.value)} placeholder="股数" required />
          <input value={costBasis} onChange={(event) => setCostBasis(event.target.value)} placeholder="成本价 USD" required />
          <input value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="备注，可选" />
          <button className="btn" disabled={saving}>
            保存
          </button>
        </form>
        <p className="muted" style={{ marginBottom: 0 }}>
          示例组合使用演示成本和股数，方便先看分析效果，之后可改成你的真实持仓。同一代码再次保存会覆盖原记录。
        </p>
      </section>

      <section className="card">
        <h2>当前持仓 {holdings.length} / 40</h2>
        {holdings.length === 0 ? (
          <div className="empty muted">还没有持仓。</div>
        ) : (
          <>
          <div className="table-wrap holdings-table">
          <table>
            <thead>
              <tr>
                <th>代码</th>
                <th>股数</th>
                <th>成本价</th>
                <th>备注</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {holdings.map((holding) => (
                <HoldingRow key={holding.id} holding={holding} onSave={saveRow} onDelete={remove} />
              ))}
            </tbody>
          </table>
          </div>
          <div className="holding-cards">
            {holdings.map((holding) => (
              <HoldingCard key={holding.id} holding={holding} onSave={saveRow} onDelete={remove} />
            ))}
          </div>
          </>
        )}
      </section>
    </main>
  );
}

function HoldingCard({
  holding,
  onSave,
  onDelete,
}: {
  holding: Holding;
  onSave: (holding: Holding, shares: string, cost: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [shares, setShares] = useState(String(holding.shares));
  const [cost, setCost] = useState(String(holding.costBasis));
  return (
    <div className="holding-card">
      <div>
        <Link href={`/stocks/${holding.symbol}`}>
          <strong>{holding.symbol}</strong>
        </Link>
        <div className="muted">{holding.name}</div>
      </div>
      <div className="fields">
        <label>
          <div className="muted">股数</div>
          <input value={shares} onChange={(event) => setShares(event.target.value)} />
        </label>
        <label>
          <div className="muted">成本价</div>
          <input value={cost} onChange={(event) => setCost(event.target.value)} />
        </label>
      </div>
      <div className="muted">{holding.notes || "无备注"}</div>
      <div className="row-actions">
        <button className="btn secondary" type="button" onClick={() => void onSave(holding, shares, cost)}>
          更新
        </button>
        <button className="btn danger" type="button" onClick={() => void onDelete(holding.id)}>
          删除
        </button>
      </div>
    </div>
  );
}

function HoldingRow({
  holding,
  onSave,
  onDelete,
}: {
  holding: Holding;
  onSave: (holding: Holding, shares: string, cost: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [shares, setShares] = useState(String(holding.shares));
  const [cost, setCost] = useState(String(holding.costBasis));
  return (
    <tr>
      <td>
        <Link href={`/stocks/${holding.symbol}`}>
          <strong>{holding.symbol}</strong>
        </Link>
        <div className="muted">{holding.name}</div>
      </td>
      <td>
        <input value={shares} onChange={(event) => setShares(event.target.value)} />
      </td>
      <td>
        <input value={cost} onChange={(event) => setCost(event.target.value)} />
      </td>
      <td className="muted">{holding.notes || "—"}</td>
      <td>
        <div className="row-actions">
          <button className="btn secondary" type="button" onClick={() => void onSave(holding, shares, cost)}>
            更新
          </button>
          <button className="btn danger" type="button" onClick={() => void onDelete(holding.id)}>
            删除
          </button>
        </div>
      </td>
    </tr>
  );
}
