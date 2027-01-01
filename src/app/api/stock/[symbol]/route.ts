import { errorJson, json, requireViewer } from "@/lib/auth";
import { getStockSnapshot } from "@/lib/analysis/stock";
import { normalizeSymbol } from "@/lib/symbols";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ symbol: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const { symbol } = await context.params;
  if (!normalizeSymbol(decodeURIComponent(symbol))) return errorJson("股票代码无效", 400);
  try {
    const stock = await getStockSnapshot(decodeURIComponent(symbol));
    return json({ stock });
  } catch (error) {
    return errorJson(error instanceof Error ? error.message : "读取个股失败", 502);
  }
}
