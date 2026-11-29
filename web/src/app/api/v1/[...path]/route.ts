import { auth } from "@/lib/auth";
import { adminEmailAllowed } from "@/lib/admin-access";
import { headers } from "next/headers";

type SupportedMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type ProxyContext = { params: Promise<{ path: string[] }> };

async function proxyRequest(request: Request, context: ProxyContext) {
  const { path } = await context.params;
  const upstreamBase = process.env.GO_BACKEND_URL;
  if (!upstreamBase) return Response.json({ error: "backend_unavailable" }, { status: 503 });

  const incomingHeaders = await headers();
  const current = await auth.api.getSession({ headers: incomingHeaders });
  const isAdminRoute = path[0] === "admin";
  if (isAdminRoute && (current?.user.role !== "admin" || !adminEmailAllowed(current.user.email))) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  let authorization: string | undefined;
  if (current) {
    const token = await auth.api.getToken({ headers: incomingHeaders });
    if (token?.token) authorization = `Bearer ${token.token}`;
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
