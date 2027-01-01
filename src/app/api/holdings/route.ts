import { errorJson, json, ownerKey, requireViewer } from "@/lib/auth";
import { listHoldings, loadSampleHoldings, upsertHolding } from "@/lib/holdings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const holdings = await listHoldings(ownerKey(viewer));
  return json({ holdings });
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const owner = ownerKey(viewer);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorJson("请求格式无效", 400);
  }
  try {
    if (body.sample === true) {
      const holdings = await loadSampleHoldings(owner);
      return json({ holdings, sample: true });
    }
    const holding = await upsertHolding(owner, {
      symbol: String(body.symbol ?? ""),
      shares: Number(body.shares),
      costBasis: Number(body.costBasis),
      notes: typeof body.notes === "string" ? body.notes : "",
      name: typeof body.name === "string" ? body.name : "",
    });
    return json({ holding });
  } catch (error) {
    return errorJson(error instanceof Error ? error.message : "保存失败", 400);
  }
}
