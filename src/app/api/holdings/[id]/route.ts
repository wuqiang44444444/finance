import { errorJson, json, ownerKey, requireViewer } from "@/lib/auth";
import { deleteHolding, updateHolding } from "@/lib/holdings";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorJson("持仓编号无效", 400);
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return errorJson("请求格式无效", 400);
  }
  try {
    const holding = await updateHolding(ownerKey(viewer), id, {
      shares: body.shares === undefined ? undefined : Number(body.shares),
      costBasis: body.costBasis === undefined ? undefined : Number(body.costBasis),
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });
    if (!holding) return errorJson("找不到这支持仓", 404);
    return json({ holding });
  } catch (error) {
    return errorJson(error instanceof Error ? error.message : "更新失败", 400);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return errorJson("持仓编号无效", 400);
  const ok = await deleteHolding(ownerKey(viewer), id);
  if (!ok) return errorJson("找不到这支持仓", 404);
  return json({ ok: true });
}
