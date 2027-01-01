import { errorJson, json, requireViewer } from "@/lib/auth";
import { searchSymbols } from "@/lib/market/yahoo";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 1 || q.length > 40) return errorJson("请输入股票代码或名称", 400);
  try {
    const results = await searchSymbols(q);
    return json({ results });
  } catch (error) {
    return errorJson(error instanceof Error ? error.message : "搜索失败", 502);
  }
}
