import fs from "node:fs"
import path from "node:path"

import { expect, test } from "@playwright/test"

import { buildWidgetEmbedSnippet } from "@/lib/embed/runtime-snippets"
import { signScopeToken } from "@/lib/embed/scope-token"
import { ARTIFACT_TTL_3_DAYS_MS, getFreshArtifact } from "../e2e_legacy/helpers/artifacts"

type ScopedArtifact = {
  service_id: string
  tenant_id: string
  org_id: string
}

function requireScopedArtifact(artifact: ScopedArtifact | null): ScopedArtifact {
  if (!artifact?.service_id || !artifact.tenant_id || !artifact.org_id) {
    throw new Error("Missing fresh scoped embed artifact. Run the scoped create-service verification first.")
  }
  return artifact
}

async function loadScopedServiceArtifact(): Promise<ScopedArtifact> {
  const artifact = await getFreshArtifact<ScopedArtifact>("create_service_iframe_chat_scope_v1", ARTIFACT_TTL_3_DAYS_MS)
  return requireScopedArtifact(artifact)
}

function resolveEmbedSigningSecret(): string {
  const envSecret =
    process.env.SERVICEGEN_EMBED_SIGNING_SECRET || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (envSecret) return envSecret

  const envLocalPath = path.resolve(__dirname, "..", "..", ".env.local")
  if (fs.existsSync(envLocalPath)) {
    const envLocal = fs.readFileSync(envLocalPath, "utf8")
    const match = envLocal.match(/^(?:AUTH_SECRET|SERVICEGEN_EMBED_SIGNING_SECRET|NEXTAUTH_SECRET)=(.+)$/m)
    if (match?.[1]) {
      return match[1].trim()
    }
  }

  throw new Error("Embed signing secret unavailable to embed-host widget test")
}

function buildEmbedHostUrl(snippet: string): string {
  const snippetB64 = Buffer.from(snippet, "utf8").toString("base64")
  const embedUrl = new URL("http://chatbot-embed-test/")
  embedUrl.searchParams.set("sg_snippet_b64", snippetB64)
  return embedUrl.toString()
}

test.describe("embed host widget", () => {
  test.setTimeout(180_000)

  test("loads widget on embed-test host using real signed scope token", async ({ page }) => {
    process.env.AUTH_SECRET = process.env.AUTH_SECRET || resolveEmbedSigningSecret()

    const scoped = await loadScopedServiceArtifact()
    const token = signScopeToken(
      {
        service_id: scoped.service_id,
        tenant_id: scoped.tenant_id,
        org_id: scoped.org_id,
        access_scope: "public_embed",
      },
      60 * 60,
    )

    const snippet = buildWidgetEmbedSnippet({
      serviceId: scoped.service_id,
      tenantId: scoped.tenant_id,
      orgId: scoped.org_id,
      scopeToken: token,
      botBaseUrl: "https://bot.servicegen.local",
      apiBaseUrl: "https://api.servicegen.local",
      context: "public",
    })

    const iframeRequest = page.waitForRequest(
      (request) => {
        const url = request.url()
        return (
          url.includes("bot.servicegen.local/embed?") &&
          url.includes("embed=1") &&
          url.includes(`service_id=${scoped.service_id}`) &&
          url.includes(`tenant_id=${scoped.tenant_id}`) &&
          url.includes(`org_id=${scoped.org_id}`) &&
          url.includes("sg_scope_token=")
        )
      },
      { timeout: 90_000 },
    )

    await page.goto(buildEmbedHostUrl(snippet), { waitUntil: "domcontentloaded", timeout: 120_000 })
    await expect(page.locator("#status")).toContainText("Widget loaded from exact playground snippet.", {
      timeout: 60_000,
    })
    await iframeRequest
  })
})
