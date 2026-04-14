import path from "node:path"
import { expect, test, type Page } from "@playwright/test"
import { createScopedService } from "./helpers/service"
import { ARTIFACT_TTL_3_DAYS_MS, getFreshArtifact, setArtifact } from "./helpers/artifacts"

const AUTH_STATE_PATH = path.resolve(__dirname, ".auth", "servicegen-user.json")
test.use({ storageState: AUTH_STATE_PATH })

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`
}

async function serviceStillAccessible(page: Page, serviceId: string): Promise<boolean> {
  const response = await page.request
    .get(`https://saas.servicegen.local/api/service/v1/services/${serviceId}`, { timeout: 20_000 })
    .catch(() => null)
  return Boolean(response?.ok())
}

async function getOrCreateService(page: Page) {
  const key = "embed_runtime_standardization_service_v1"
  const cached = await getFreshArtifact<{ service_id: string }>(key, ARTIFACT_TTL_3_DAYS_MS)
  if (cached && (await serviceStillAccessible(page, cached.service_id))) {
    return cached
  }
  const serviceId = await createScopedService(page, `embed-runtime-${uniqueSuffix()}`)
  const artifact = { service_id: serviceId }
  await setArtifact(key, artifact)
  return artifact
}

async function ensureDashboardSession(page: Page) {
  await page.goto("https://saas.servicegen.local/dashboard", {
    waitUntil: "domcontentloaded",
    timeout: 180_000,
  })
  await expect(page).toHaveURL(/https:\/\/saas\.servicegen\.local\/dashboard/, {
    timeout: 60_000,
  })
}

test.describe("embed runtime standardization", () => {
  test.setTimeout(300_000)

  test.beforeEach(async ({ page }) => {
    await ensureDashboardSession(page)
  })

  test("deployment success snippets are standardized and tokenized across widget/iframe/react", async ({
    page,
  }) => {
    const { service_id } = await getOrCreateService(page)
    await page.goto(`https://saas.servicegen.local/dashboard/services/${service_id}/success`, {
      waitUntil: "domcontentloaded",
      timeout: 180_000,
    })

    await expect(page.getByText("Embed Your Chatbot")).toBeVisible({ timeout: 60_000 })
    await page.getByRole("tab", { name: "Widget" }).click()
    await expect(page.locator("pre code").first()).toContainText("scopeToken", { timeout: 60_000 })
    await expect(page.locator("pre code").first()).toContainText("/api/service/v1/embed/availability")
    await expect(page.locator("pre code").first()).toContainText("attachShadow")

    await page.getByRole("tab", { name: "Iframe" }).click()
    await expect(page.locator("pre code").first()).toContainText("scopeToken")
    await expect(page.locator("pre code").first()).toContainText("mode")

    await page.getByRole("tab", { name: "React" }).click()
    await expect(page.locator("pre code").first()).toContainText("useEffect")
    await expect(page.locator("pre code").first()).toContainText("scopeToken")
  })
})
