import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { buildTenantLogoutUrl } from "@/lib/routes/servicegen-api"
import { saasRouteRegistry } from "@/lib/routes/path-registry"

const CLEAR_COOKIE_NAMES = [
  "pkce_verifier",
  "sg_auth_flow",
  "sg_pending_org_name",
  "sg_pending_legal_consent",
  "sg_pending_terms_version",
  "sg_pending_privacy_version",
  "sg_org_id",
  "sg_tenant_id",
  "tenant_registration_id",
  "session_token",
  "sg_session",
  process.env.SESSION_COOKIE_NAME || "session",
]

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/")
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4)
  return Buffer.from(padded, "base64").toString("utf8")
}

function tryDecodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length < 2) return null
    return JSON.parse(decodeBase64Url(parts[1]))
  } catch {
    return null
  }
}

function getPublicOrigin(request: Request): string {
  const configured =
    process.env.NEXTAUTH_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.NEXT_PUBLIC_SAAS_BASE_URL

  if (configured) {
    try {
      return new URL(configured).origin
    } catch {
      // fallback below
    }
  }

  const requestUrl = new URL(request.url)
  const proto = request.headers.get("x-forwarded-proto") ?? requestUrl.protocol.replace(":", "")
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? requestUrl.host
  return `${proto}://${host}`
}

function resolvePostLogoutRedirect(raw: string | null): string {
  const fallback = saasRouteRegistry.pages.root()
  if (!raw) return fallback
  const value = raw.trim()
  if (!value) return fallback
  if (value.startsWith("/") && !value.startsWith("//")) return value
  return fallback
}

function resolveSessionToken(store: Awaited<ReturnType<typeof cookies>>): string | null {
  const candidates = ["session_token", process.env.SESSION_COOKIE_NAME || "session", "sg_session"]
  for (const name of candidates) {
    const value = store.get(name)?.value
    if (value) return value
  }
  return null
}

function extractCookieValues(request: Request, cookieName: string): string[] {
  const rawCookieHeader = request.headers.get("cookie") || ""
  if (!rawCookieHeader) return []
  return rawCookieHeader
    .split(";")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith(`${cookieName}=`))
    .map((entry) => {
      const [, value = ""] = entry.split("=")
      try {
        return decodeURIComponent(value)
      } catch {
        return value
      }
    })
    .filter(Boolean)
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const publicOrigin = getPublicOrigin(request)
  const redirectPath = resolvePostLogoutRedirect(requestUrl.searchParams.get("redirect"))
  const redirectUrl = new URL(redirectPath, publicOrigin)

  const cookieStore = await cookies()
  const sessionToken = resolveSessionToken(cookieStore)
  const csrfCookie = cookieStore.get("sg_logout_csrf")?.value || ""
  const allCsrfCookies = extractCookieValues(request, "sg_logout_csrf")
  const csrfQuery = requestUrl.searchParams.get("csrf") || ""
  const csrfMatch =
    Boolean(csrfQuery) &&
    (csrfCookie === csrfQuery || allCsrfCookies.includes(csrfQuery))
  if (!csrfMatch) {
    // If there's no active local session anymore (e.g. duplicate browser call after a successful logout),
    // treat this as already-logged-out and avoid surfacing a CSRF error page.
    if (!sessionToken) {
      return NextResponse.redirect(redirectUrl)
    }
    return NextResponse.redirect(new URL(`${saasRouteRegistry.pages.authError()}?error=logout_csrf_rejected`, publicOrigin))
  }
  const payload = sessionToken ? tryDecodeJwtPayload(sessionToken) : null

  if (sessionToken && payload && typeof payload.sub === "string") {
    try {
      const tenantId = typeof payload.tenant_id === "string" ? payload.tenant_id : cookieStore.get("sg_tenant_id")?.value || null
      const orgId = typeof payload.org_id === "string" ? payload.org_id : cookieStore.get("sg_org_id")?.value || null
      const sessionJti = typeof payload.jti === "string" ? payload.jti : null
      await fetch(buildTenantLogoutUrl(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "authorization": `Bearer ${sessionToken}`,
          "x-correlation-id": crypto.randomUUID(),
          "origin": publicOrigin,
          ...(tenantId ? { "x-tenant-id": tenantId } : {}),
          ...(orgId ? { "x-org-id": orgId } : {}),
        },
        body: JSON.stringify({
          subject: payload.sub,
          tenant_id: tenantId,
          org_id: orgId,
          session_jti: sessionJti,
          session_exp: typeof payload.exp === "number" ? payload.exp : null,
          logout_all_devices: false,
          redirect_to: redirectPath,
        }),
        cache: "no-store",
      })
    } catch (error) {
      console.error("logout_tenant backend call failed", error)
    }
  }

  const response = NextResponse.redirect(redirectUrl)
  for (const name of CLEAR_COOKIE_NAMES) {
    if (!name) continue
    response.cookies.delete(name)
  }
  response.cookies.delete("sg_logout_csrf")
  response.headers.set("Clear-Site-Data", "\"cache\", \"cookies\", \"storage\"")
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
  response.headers.set("Pragma", "no-cache")
  response.headers.set("Expires", "0")
  return response
}
