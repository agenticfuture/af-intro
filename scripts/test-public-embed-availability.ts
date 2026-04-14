import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"

type ScopedArtifact = {
  service_id: string
  tenant_id: string
  org_id: string
}

type StoredArtifact<T> = {
  updated_at: number
  data: T
}

async function readScopedArtifact(): Promise<ScopedArtifact> {
  const artifactPath = path.resolve(__dirname, "..", "tests", "e2e_legacy", ".artifacts", "create_service_iframe_chat_scope_v1.json")
  const raw = await fs.readFile(artifactPath, "utf8")
  const parsed = JSON.parse(raw) as StoredArtifact<ScopedArtifact>
  assert.ok(parsed?.data?.service_id, "scoped service artifact missing service_id")
  assert.ok(parsed?.data?.tenant_id, "scoped service artifact missing tenant_id")
  assert.ok(parsed?.data?.org_id, "scoped service artifact missing org_id")
  return parsed.data
}

async function main() {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"

  const scoped = await readScopedArtifact()
  const url = new URL("https://api.servicegen.local/api/service/v1/embed/availability")
  url.searchParams.set("tenant_id", scoped.tenant_id)
  url.searchParams.set("org_id", scoped.org_id)
  url.searchParams.set("service_id", scoped.service_id)
  url.searchParams.set("access_scope", "public_embed")

  const response = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
  })
  const body = await response.json() as {
    allowed: boolean
    reason: string
    hide_widget: boolean
    service_status: string
    deployment_status: string
    billing_status: string
    access_scope: string
  }

  assert.equal(response.status, 200, "embed availability must return 200")
  assert.equal(response.headers.get("access-control-allow-origin"), "*", "public embed endpoint must be CORS-readable")
  assert.equal(body.access_scope, "public_embed")
  assert.ok(typeof body.allowed === "boolean")
  assert.ok(typeof body.reason === "string")
  assert.ok(typeof body.hide_widget === "boolean")
  assert.ok(typeof body.service_status === "string")
  assert.ok(typeof body.deployment_status === "string")
  assert.ok(typeof body.billing_status === "string")

  console.log("public-embed-availability:", JSON.stringify(body))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
