import { errorJson, json, ownerKey, requireViewer } from "@/lib/auth";
import { getOrCreateReport, getSavedReport, listReportDates } from "@/lib/analysis/report";
import { nyDate } from "@/lib/holdings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const owner = ownerKey(viewer);
  const url = new URL(request.url);
  if (url.searchParams.get("history") === "1") {
    return json({ reports: await listReportDates(owner) });
  }
  const date = url.searchParams.get("date") || nyDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return errorJson("日期无效", 400);
  if (date !== nyDate()) {
    const saved = await getSavedReport(owner, date);
    if (!saved) return errorJson("这一天还没有日报", 404);
    return json({ report: saved, cached: true });
  }
  try {
    const report = await getOrCreateReport(owner, false);
    return json({ report, cached: true });
  } catch (error) {
    return errorJson(error instanceof Error ? error.message : "生成日报失败", 502);
  }
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  let force = false;
  try {
    const body = (await request.json()) as { force?: boolean };
    force = body.force === true;
  } catch {
    force = false;
  }
  try {
    const report = await getOrCreateReport(ownerKey(viewer), force);
    return json({ report, cached: false });
  } catch (error) {
    return errorJson(error instanceof Error ? error.message : "生成日报失败", 502);
  }
}
