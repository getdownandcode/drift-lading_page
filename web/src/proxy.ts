import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const allowedAdminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export default clerkMiddleware(async (auth, request) => {
  const hostname = request.headers.get("host") ?? "";
  const configuredAdminHost = process.env.ADMIN_HOST?.trim().toLowerCase();
  const adminHostConfigured = Boolean(configuredAdminHost);
  const isAdminHost = adminHostConfigured && hostname.split(":")[0]?.toLowerCase() === configuredAdminHost;
  const isAdminPath = request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/");

  if (isAdminHost && !isAdminPath && request.nextUrl.pathname === "/") {
    const destination = request.nextUrl.clone();
    destination.pathname = "/admin";
    return NextResponse.rewrite(destination);
  }
  if (adminHostConfigured && isAdminPath && !isAdminHost) {
    return new NextResponse(null, { status: 404 });
  }
  if (isAdminPath) {
    if (!allowedAdminEmails.length) {
      return new NextResponse(null, { status: 404 });
    }
    const { userId } = await auth();
    if (!userId) {
      return new NextResponse(null, { status: 404 });
    }
  }
});

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
