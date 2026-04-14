import crypto from "node:crypto"

import { NextRequest, NextResponse } from "next/server"

import { buildServiceGenApiUrl } from "@/lib/servicegen-config"

type ResolveLoginResponse = {
  user_id: string
  tenant_id: string
  org_id?: string | null
  role: string
  status: string
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "")
}

function signHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }))
  const body = base64Url(JSON.stringify(payload))
  const signature = crypto
    .createHmac("sha256", secret)
    .update(`${header}.${body}`)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "")
  return `${header}.${body}.${signature}`
}

function isBootstrapEnabled(): boolean {
  return process.env.ENABLE_TEST_AUTH_BOOTSTRAP === "1"
}

function setSessionCookies(response: NextResponse, token: string): void {
  const sessionCookieName = process.env.SESSION_COOKIE_NAME || "session"
  const cookieNames = Array.from(new Set(["session_token", sessionCookieName, "sg_session"]))
  for (const name of cookieNames) {
    response.cookies.set(name, token, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: 6 * 60 * 60,
    })
  }
}

export async function POST(request: NextRequest) {
  if (!isBootstrapEnabled()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 })
  }

  const expectedSecret = process.env.TEST_AUTH_BOOTSTRAP_SECRET || ""
  const providedSecret = request.headers.get("x-test-auth-secret") || ""
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return NextResponse.json({ error: "forbidden", message: "Invalid bootstrap secret" }, { status: 403 })
  }

  const sessionSecret = process.env.SESSION_SECRET || ""
  if (!sessionSecret) {
    return NextResponse.json({ error: "server_error", message: "SESSION_SECRET is required" }, { status: 500 })
  }

  const body = (await request.json().catch(() => ({}))) as {
    email?: string
    subject?: string
    roles?: string[]
  }
  const email = (body.email || process.env.E2E_LOGIN_EMAIL || "test@servicegen.com").trim().toLowerCase()
  const subject = (body.subject || `e2e|${email}`).trim()

  const resolveResponse = await fetch(buildServiceGenApiUrl("/api/tenant/v1/login/resolve"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-correlation-id": crypto.randomUUID(),
    },
    body: JSON.stringify({
      email,
      subject,
      correlation_id: crypto.randomUUID(),
    }),
    cache: "no-store",
  })

  if (!resolveResponse.ok) {
    const reason = await resolveResponse.text().catch(() => "")
    return NextResponse.json(
      { error: "resolve_failed", status: resolveResponse.status, reason },
      { status: 400 },
    )
  }

  const resolved = (await resolveResponse.json()) as ResolveLoginResponse
  const now = Math.floor(Date.now() / 1000)
  const roles = Array.from(
    new Set(
      [
        ...(Array.isArray(body.roles) ? body.roles : []),
        resolved.role || "tenant_admin",
      ].filter((value): value is string => Boolean(value && value.trim())),
    ),
  )
  const token = signHs256Jwt(
    {
      sub: subject,
      email,
      tenant_id: resolved.tenant_id,
      org_id: resolved.org_id || null,
      roles,
      realm_access: { roles },
      iat: now,
      exp: now + 6 * 60 * 60,
      jti: crypto.randomUUID(),
    },
    sessionSecret,
  )

  const response = NextResponse.json({
    ok: true,
    email,
    sub: subject,
    tenant_id: resolved.tenant_id,
    org_id: resolved.org_id || null,
    role: resolved.role,
  })
  setSessionCookies(response, token)
  response.cookies.set("sg_tenant_id", resolved.tenant_id, {
    httpOnly: false,
    secure: false,
    sameSite: "lax",
    path: "/",
    maxAge: 6 * 60 * 60,
  })
  if (resolved.org_id) {
    response.cookies.set("sg_org_id", resolved.org_id, {
      httpOnly: false,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: 6 * 60 * 60,
    })
  }
  return response
}

