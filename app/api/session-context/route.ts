import { NextResponse } from "next/server"
import { cookies } from "next/headers"

import { appClient } from "@/lib/auth0"
import { buildServiceGenApiUrl } from "@/lib/servicegen-config"

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/")
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4)
  return Buffer.from(padded, "base64").toString("utf8")
}

function decodePayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length < 2) return null
    return JSON.parse(decodeBase64Url(parts[1]))
  } catch {
    return null
  }
}

export async function GET() {
  const cookieStore = await cookies()
  const token = (
    cookieStore.get("session_token")?.value ||
    cookieStore.get(process.env.SESSION_COOKIE_NAME || "session")?.value ||
    cookieStore.get("sg_session")?.value
  )
  if (!token) {
    return NextResponse.json({ authenticated: false, tenant_id: null, org_id: null, sub: null })
  }

  const session = await appClient.getSession()
  const payload = token ? decodePayload(token) : null

  const subject =
    (typeof payload?.sub === "string" ? payload.sub : null) ||
    ((session?.user?.sub as string | null | undefined) ?? null)
  const email =
    (typeof payload?.email === "string" ? payload.email : null) ||
    ((session?.user?.email as string | null | undefined) ?? null)

  if (!subject && !session) {
    return NextResponse.json({ authenticated: false, tenant_id: null, org_id: null, sub: null })
  }

  const tenantIdFromCookie = cookieStore.get("sg_tenant_id")?.value || null
  const orgIdFromCookie = cookieStore.get("sg_org_id")?.value || null
  let tenantId =
    (typeof payload?.tenant_id === "string" ? payload.tenant_id : null) ||
    ((session?.user?.tenant_id as string | null | undefined) ?? null) ||
    tenantIdFromCookie
  let orgId = typeof payload?.org_id === "string"
    ? payload.org_id
    : ((session?.user?.org_id as string | null | undefined) ?? orgIdFromCookie)

  // If token exists but scope claims are missing, resolve canonical tenant/org from backend.
  if ((!tenantId || !orgId) && subject && email) {
    try {
      const resolveResponse = await fetch(buildServiceGenApiUrl("/api/tenant/v1/login/resolve"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-correlation-id": crypto.randomUUID(),
        },
        body: JSON.stringify({
          subject,
          email,
          correlation_id: crypto.randomUUID(),
        }),
        cache: "no-store",
      })
      if (resolveResponse.ok) {
        const resolved = (await resolveResponse.json()) as { tenant_id?: string | null; org_id?: string | null }
        tenantId = resolved.tenant_id || tenantId
        orgId = resolved.org_id || orgId
      }
    } catch {
      // Keep best-effort fallback values from token/cookies.
    }
  }

  return NextResponse.json({
    authenticated: true,
    tenant_id: tenantId,
    org_id: orgId,
    sub: subject,
  })
}
