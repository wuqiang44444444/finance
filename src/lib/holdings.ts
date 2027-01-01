import { sql } from "./db";
import { SAMPLE_HOLDINGS } from "./market/universe";
import { getQuotes } from "./market/yahoo";
import { normalizeSymbol } from "./symbols";

export type Holding = {
  id: string;
  symbol: string;
  name: string;
  shares: number;
  costBasis: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

type HoldingRow = {
  id: string;
  symbol: string;
  name: string;
  shares: number | string;
  cost_basis: number | string;
  notes: string;
  created_at: string | Date;
  updated_at: string | Date;
};

function mapHolding(row: HoldingRow): Holding {
  return {
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    shares: Number(row.shares),
    costBasis: Number(row.cost_basis),
    notes: row.notes,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listHoldings(owner: string): Promise<Holding[]> {
  const rows = await sql<HoldingRow>(
    "select id, symbol, name, shares, cost_basis, notes, created_at, updated_at from holdings where owner = $1 order by symbol",
    [owner],
  );
  return rows.map(mapHolding);
}

export async function upsertHolding(
  owner: string,
  input: { symbol: string; shares: number; costBasis: number; notes?: string; name?: string },
): Promise<Holding> {
  const symbol = normalizeSymbol(input.symbol);
  if (!symbol) throw new Error("股票代码无效");
  if (!Number.isFinite(input.shares) || input.shares <= 0 || input.shares > 1_000_000_000) {
    throw new Error("股数必须是正数");
  }
  if (!Number.isFinite(input.costBasis) || input.costBasis < 0 || input.costBasis > 10_000_000) {
    throw new Error("成本价无效");
  }
  const notes = (input.notes ?? "").trim().slice(0, 200);
  const existing = await listHoldings(owner);
  if (!existing.some((item) => item.symbol === symbol) && existing.length >= 40) {
    throw new Error("最多保存 40 只持仓");
  }
  let name = (input.name ?? "").trim().slice(0, 80);
  if (!name) {
    const quotes = await getQuotes([symbol]).catch(() => new Map());
    name = quotes.get(symbol)?.name ?? symbol;
  }
  const id = crypto.randomUUID();
  const rows = await sql<HoldingRow>(
    `insert into holdings (id, owner, symbol, name, shares, cost_basis, notes)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (owner, symbol) do update set
       name = excluded.name,
       shares = excluded.shares,
       cost_basis = excluded.cost_basis,
       notes = excluded.notes,
       updated_at = now()
     returning id, symbol, name, shares, cost_basis, notes, created_at, updated_at`,
    [id, owner, symbol, name, input.shares, input.costBasis, notes],
  );
  await invalidateTodayReport(owner);
  return mapHolding(rows[0]);
}

export async function updateHolding(
  owner: string,
  id: string,
  input: { shares?: number; costBasis?: number; notes?: string },
): Promise<Holding | null> {
  const current = await sql<HoldingRow>(
    "select id, symbol, name, shares, cost_basis, notes, created_at, updated_at from holdings where owner = $1 and id = $2",
    [owner, id],
  );
  if (current.length === 0) return null;
  const shares = input.shares ?? Number(current[0].shares);
  const costBasis = input.costBasis ?? Number(current[0].cost_basis);
  const notes = input.notes !== undefined ? input.notes.trim().slice(0, 200) : current[0].notes;
  if (!Number.isFinite(shares) || shares <= 0 || shares > 1_000_000_000) throw new Error("股数必须是正数");
  if (!Number.isFinite(costBasis) || costBasis < 0 || costBasis > 10_000_000) throw new Error("成本价无效");
  const rows = await sql<HoldingRow>(
    `update holdings set shares = $1, cost_basis = $2, notes = $3, updated_at = now()
     where owner = $4 and id = $5
     returning id, symbol, name, shares, cost_basis, notes, created_at, updated_at`,
    [shares, costBasis, notes, owner, id],
  );
  await invalidateTodayReport(owner);
  return rows[0] ? mapHolding(rows[0]) : null;
}

export async function deleteHolding(owner: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from holdings where owner = $1 and id = $2 returning id",
    [owner, id],
  );
  if (rows.length > 0) await invalidateTodayReport(owner);
  return rows.length > 0;
}

export async function loadSampleHoldings(owner: string): Promise<Holding[]> {
  for (const item of SAMPLE_HOLDINGS) {
    await upsertHolding(owner, item);
  }
  return listHoldings(owner);
}

export function nyDate(from = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(from);
}

async function invalidateTodayReport(owner: string): Promise<void> {
  await sql("delete from daily_reports where owner = $1 and report_date = $2", [owner, nyDate()]);
}
