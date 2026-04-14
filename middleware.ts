import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"

type RouteGatewayPolicy = {
  authRequired?: boolean
  redirectAuthenticatedToDashboard?: boolean
  extras?: Record<string, string | boolean>
}

const ROUTE_GATEWAY_POLICIES: Array<{ prefix: string; policy: RouteGatewayPolicy }> = [
  {
    prefix: "/dashboard",
    policy: {
      authRequired: true,
      extras: { routeGroup: "dashboard", domain: "saas-web" },
    },
  },
  {
    prefix: "/onboarding",
    policy: {
      authRequired: true,
      extras: { routeGroup: "onboarding", domain: "saas-web" },
    },
  },
]

const AUTH_ENTRY_PAGES = new Set(["/", "/login", "/register"])
const PUBLIC_EXACT = new Set([
  "/auth/callback",
  "/auth/error",
  "/terms",
  "/privacy",
  "/favicon.ico",
  "/sitemap.xml",
  "/robots.txt",
  "/icon.png",
])

function hasValidSession(request: NextRequest): boolean {
  const configuredName = process.env.SESSION_COOKIE_NAME
  const cookieCandidates = [configuredName, "session_token", "sg_session", "session"].filter(
    (value): value is string => Boolean(value),
  )
  return cookieCandidates.some((name) => Boolean(request.cookies.get(name)?.value))
}

function resolveRoutePolicy(pathname: string): RouteGatewayPolicy | undefined {
  return ROUTE_GATEWAY_POLICIES.find(({ prefix }) => pathname.startsWith(prefix))?.policy
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  const forceLogin = request.nextUrl.searchParams.get("force_login") === "1"

  if (
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/static/") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/api/")
  ) {
    return NextResponse.next()
  }

  if (PUBLIC_EXACT.has(pathname)) {
    return NextResponse.next()
  }

  const authenticated = hasValidSession(request)
  const routePolicy = resolveRoutePolicy(pathname)

  if (routePolicy?.authRequired && !authenticated) {
    const target = request.nextUrl.clone()
    target.pathname = "/login"
    target.search = ""
    return NextResponse.redirect(target)
  }

  if (AUTH_ENTRY_PAGES.has(pathname) && authenticated && !forceLogin) {
    const target = request.nextUrl.clone()
    target.pathname = "/dashboard"
    target.search = ""
    return NextResponse.redirect(target)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     */
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|icon.png).*)",
  ],
}
