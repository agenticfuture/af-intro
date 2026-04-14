import { chromium } from "@playwright/test"

import { buildWidgetEmbedSnippet } from "@/lib/embed/runtime-snippets"
import { signScopeToken } from "@/lib/embed/scope-token"

async function main() {
  const scoped = {
    service_id: "8ec3ebbc-5046-4fad-8370-f8fac5014f8d",
    tenant_id: "3cd153b2-1bbf-478a-9019-cb3de47a2966",
    org_id: "01cc21bb-db5c-46c8-970d-9e4ba8fe2fc0",
  }

  process.env.AUTH_SECRET =
    process.env.AUTH_SECRET ||
    "fada9390a400da8081d7a72088bc20b59d14b831fbd09cb131ff832064ba130e"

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

  const embedUrl = new URL("http://chatbot-embed-test/")
  embedUrl.searchParams.set("sg_snippet_b64", Buffer.from(snippet, "utf8").toString("base64"))

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ ignoreHTTPSErrors: true })
  const page = await context.newPage()

  page.on("console", (msg) => console.log("[console]", msg.type(), msg.text()))
  page.on("pageerror", (err) => console.log("[pageerror]", err.message))
  page.on("request", (req) => console.log("[request]", req.method(), req.url()))
  page.on("response", async (res) => {
    if (
      res.url().includes("embed/availability") ||
      res.url().includes("bot.servicegen.local/embed")
    ) {
      let body = ""
      try {
        body = await res.text()
      } catch {
        body = "<unreadable>"
      }
      console.log("[response]", res.status(), res.url(), body.slice(0, 400))
    }
  })

  await page.goto(embedUrl.toString(), { waitUntil: "domcontentloaded", timeout: 120_000 })
  console.log("[status]", await page.locator("#status").textContent())
  await page.waitForTimeout(15000)
  console.log("[frames]", JSON.stringify(page.frames().map((frame) => frame.url())))

  await browser.close()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
