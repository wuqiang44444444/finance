import { requireIdentity, type KeyIdentity, type PersonIdentity } from "../../cursor/identity";

export type Viewer = PersonIdentity | KeyIdentity;

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return identity;
}

export function ownerKey(viewer: Viewer): string {
  return `${viewer.stage}:${viewer.sub}`;
}

export function viewerLabel(viewer: Viewer): string {
  if (viewer.kind === "key") return viewer.name || "服务调用";
  return viewer.name || viewer.email || "已登录";
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function errorJson(message: string, status: number): Response {
  return json({ error: message }, status);
}
