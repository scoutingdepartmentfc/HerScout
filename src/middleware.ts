import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, isValidAdminToken, parseScoutToken, SCOUT_COOKIE } from "@/lib/adminSession";

// Public auth endpoints and cron/warm routes
const PUBLIC_PATHS = [
  "/login",
  "/register",
  "/onboarding",
  "/auth/callback",
  "/api/admin/login",
  "/api/auth/scout-login",
  "/api/auth/magic-link",
  "/api/auth/scout-session",
  "/api/auth/register",
  "/api/players/warm",
];
// The Hub jobs (pg_cron → pg_net) check their own secret (HUB_CRON_SECRET)
const PUBLIC_PREFIXES = ["/api/hub/jobs/"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const isAdmin = await isValidAdminToken(req.cookies.get(ADMIN_COOKIE)?.value);
  if (isAdmin) return NextResponse.next();

  const scout = await parseScoutToken(req.cookies.get(SCOUT_COOKIE)?.value);
  if (scout) {
    const isAdminArea = pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/admin/");
    if (isAdminArea && scout.role !== "admin") {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Admin access required" }, { status: 403 });
      }
      const hubUrl = req.nextUrl.clone();
      hubUrl.pathname = "/hub";
      hubUrl.search = "";
      return NextResponse.redirect(hubUrl);
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Login required" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except Next.js assets and static files
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
