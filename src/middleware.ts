import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional access gate. If ENSEMBLE_ACCESS_CODE is set, every page and API route
 * requires the access cookie, except the Clay endpoint (it has its own key).
 */
export function middleware(req: NextRequest) {
  const code = process.env.ENSEMBLE_ACCESS_CODE;
  if (!code) return NextResponse.next();
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/clay/") || pathname === "/login" || pathname === "/api/login") return NextResponse.next();
  // Capture webhooks authenticate with x-ensemble-key instead of the cookie.
  if ((pathname.startsWith("/api/events/") || pathname.startsWith("/api/hooks/")) && req.method === "POST") return NextResponse.next();
  // A scheduler can trigger the Composio pull with the ingest key instead of the cookie (checked in the route).
  if (pathname === "/api/composio/sync" && req.method === "POST" && req.nextUrl.searchParams.has("key")) return NextResponse.next();
  // n8n / Clay can read the playbook with the ingest key (checked in the route).
  if (pathname.startsWith("/api/playbook") && req.method === "GET" && (req.nextUrl.searchParams.has("key") || req.headers.has("x-ensemble-key"))) return NextResponse.next();
  // Tracked attachment links are opened by prospects.
  if (pathname.startsWith("/a/")) return NextResponse.next();
  if (req.cookies.get("ensemble_access")?.value === code) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.redirect(new URL("/login", req.url));
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|jpg|webp|ico)$).*)"] };
