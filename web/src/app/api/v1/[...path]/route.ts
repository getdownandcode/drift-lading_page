import { auth } from "@clerk/nextjs/server";
import { adminEmailAllowed } from "@/lib/admin-access";
import { ensureClerkUserSynced } from "@/lib/clerk-sync";

type SupportedMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type ProxyContext = { params: Promise<{ path: string[] }> };

async function proxyRequest(request: Request, context: ProxyContext) {
  const { path } = await context.params;
  const upstreamBase = process.env.GO_BACKEND_URL;
  if (!upstreamBase) return Response.json({ error: "backend_unavailable" }, { status: 503 });

  const { userId, getToken } = await auth();
  const isAdminRoute = path[0] === "admin";

  let syncedUser: Awaited<ReturnType<typeof ensureClerkUserSynced>> = null;
  if (userId) {
    syncedUser = await ensureClerkUserSynced();
  }

  if (isAdminRoute) {
    if (!userId || !syncedUser) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (syncedUser.role !== "admin" || !adminEmailAllowed(syncedUser.email)) {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
  }

  let authorization: string | undefined;
  if (userId) {
    const token = await getToken();
    if (token) authorization = `Bearer ${token}`;
  } else if (!isAdminRoute) {
    authorization = request.headers.get("authorization") ?? undefined;
  }

  const sourceUrl = new URL(request.url);
  const targetUrl = new URL(`/v1/${path.map(encodeURIComponent).join("/")}`, upstreamBase);
  targetUrl.search = sourceUrl.search;
  const headersOut = new Headers({ accept: request.headers.get("accept") ?? "application/json" });
  const contentType = request.headers.get("content-type");
  if (contentType) headersOut.set("content-type", contentType);
  if (authorization) headersOut.set("authorization", authorization);

  const method = request.method as SupportedMethod;
  const body = method === "GET" || method === "DELETE" ? undefined : await request.arrayBuffer();
  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers: headersOut,
      body,
      cache: "no-store",
      redirect: "manual",
    });
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.delete("content-encoding");
    responseHeaders.delete("content-length");
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: "backend_unavailable" }, { status: 502 });
  }
}

export async function GET(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}
export async function POST(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}
export async function PUT(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}
export async function PATCH(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}
export async function DELETE(request: Request, context: ProxyContext) {
  return proxyRequest(request, context);
}
