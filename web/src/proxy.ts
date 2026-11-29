import { NextResponse, type NextRequest } from "next/server";

const allowedAdminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export function proxy(request: NextRequest) {
  const hostname = request.headers.get("host") ?? "";
  const configuredAdminHost = process.env.ADMIN_HOST?.trim().toLowerCase();
  const adminHostConfigured = Boolean(configuredAdminHost);
  const adminHost = adminHostConfigured
    && hostname.split(":")[0]?.toLowerCase() === configuredAdminHost;
  const adminPath = request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/");

  if (adminHost && !adminPath && request.nextUrl.pathname === "/") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/admin";
    return NextResponse.rewrite(destination);
  }
  if (adminHostConfigured && adminPath && !adminHost) return new NextResponse(null, { status: 404 });
  if (adminPath) {
    const sessionCookie = request.cookies.get("better-auth.session_token")?.value
      ?? request.cookies.get("__Secure-better-auth.session_token")?.value;
    if (!sessionCookie) return new NextResponse(null, { status: 404 });
    // The authoritative role and allowlist checks run in the server layout.
    if (!allowedAdminEmails.length) return new NextResponse(null, { status: 404 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/admin/:path*"],
};
