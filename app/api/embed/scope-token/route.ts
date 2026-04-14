import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { signScopeToken, verifyScopeShape } from "@/lib/embed/scope-token"

const querySchema = z.object({
  service_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  org_id: z.string().uuid(),
  access_scope: z.enum(["playground", "public_embed"]),
})

const DEFAULT_TTL_SECONDS = 60 * 60 * 24 * 7
const PLAYGROUND_TTL_SECONDS = 60 * 30

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 })
  }

  const url = new URL(request.url)
  const parsed = querySchema.safeParse({
    service_id: url.searchParams.get("service_id"),
    tenant_id: url.searchParams.get("tenant_id"),
    org_id: url.searchParams.get("org_id"),
    access_scope: url.searchParams.get("access_scope"),
  })

  if (!parsed.success || !verifyScopeShape(parsed.data)) {
    return NextResponse.json({ error: "invalid_scope_params" }, { status: 400 })
  }

  const sessionTenant = session.user.tenant_id || null
  const sessionOrg = session.user.org_id || null
  if (
    (sessionTenant && sessionTenant !== parsed.data.tenant_id) ||
    (sessionOrg && sessionOrg !== parsed.data.org_id)
  ) {
    return NextResponse.json({ error: "scope_mismatch" }, { status: 403 })
  }

  const ttl =
    parsed.data.access_scope === "playground"
      ? PLAYGROUND_TTL_SECONDS
      : Number.parseInt(process.env.SERVICEGEN_EMBED_PUBLIC_TTL_SECONDS || "", 10) ||
        DEFAULT_TTL_SECONDS

  let token: string
  try {
    token = signScopeToken(
      {
        tenant_id: parsed.data.tenant_id,
        org_id: parsed.data.org_id,
        service_id: parsed.data.service_id,
        access_scope: parsed.data.access_scope,
      },
      ttl
    )
  } catch {
    return NextResponse.json({ error: "token_signing_unavailable" }, { status: 500 })
  }

  return NextResponse.json({
    token,
    expires_in: ttl,
    scope: parsed.data,
  })
}
