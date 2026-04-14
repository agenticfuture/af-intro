import { expect, test } from "@playwright/test"
import { loginExistingUser } from "./helpers/auth"

test.describe("full signin existing user", () => {
  test.setTimeout(600_000)

  test("click Sign In from home, authenticate in Keycloak, load dashboard with scoped context", async ({
    page,
  }) => {
    await loginExistingUser(page)

    const sessionContextResponse = await page.request.get("https://saas.servicegen.local/api/session-context")
    expect(sessionContextResponse.ok()).toBeTruthy()
    const sessionContext = (await sessionContextResponse.json()) as {
      authenticated: boolean
      tenant_id?: string | null
      org_id?: string | null
    }
    expect(sessionContext.authenticated).toBeTruthy()
    expect(sessionContext.tenant_id).toBeTruthy()
    expect(sessionContext.org_id).toBeTruthy()

    const servicesUrl = new URL("https://api.servicegen.local/api/service/v1/services")
    servicesUrl.searchParams.set("tenant_id", String(sessionContext.tenant_id))
    servicesUrl.searchParams.set("org_id", String(sessionContext.org_id))
    const servicesResponse = await page.request.get(servicesUrl.toString(), {
      headers: { "x-correlation-id": crypto.randomUUID() },
    })
    expect(servicesResponse.ok()).toBeTruthy()

    await page.goto("https://saas.servicegen.local/", {
      waitUntil: "domcontentloaded",
      timeout: 180_000,
    })
    await page.waitForURL(/https:\/\/saas\.servicegen\.local\/dashboard/, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    })

    await page.goto("https://saas.servicegen.local/register", {
      waitUntil: "domcontentloaded",
      timeout: 180_000,
    })
    await page.waitForURL(/https:\/\/saas\.servicegen\.local\/dashboard/, {
      timeout: 60_000,
      waitUntil: "domcontentloaded",
    })
  })
})
