import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { ARTIFACT_TTL_3_DAYS_MS, getFreshArtifact, setArtifact } from "./helpers/artifacts"
import { loginExistingUser } from "./helpers/auth"
import { createScopedService, serviceDetails } from "./helpers/service"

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

async function ensureDashboardSession(page: Page) {
  await page.goto("https://saas.servicegen.local/dashboard", {
    waitUntil: "domcontentloaded",
    timeout: 180_000,
  })

  if (!page.url().startsWith("https://saas.servicegen.local/dashboard")) {
    await loginExistingUser(page)
  }
  await expect(page).toHaveURL(/https:\/\/saas\.servicegen\.local\/dashboard/, { timeout: 120_000 })
}

async function getOrCreateServiceArtifact(page: Page, key: string, namePrefix: string) {
  const cached = await getFreshArtifact<{ service_id: string; service_name: string }>(key, ARTIFACT_TTL_3_DAYS_MS)
  if (cached && (await serviceStillAccessible(page, cached.service_id))) {
    return cached
  }

  const serviceName = `${namePrefix}-${uniqueSuffix()}`
  const serviceId = await createScopedService(page, serviceName)
  const artifact = { service_id: serviceId, service_name: serviceName }
  await setArtifact(key, artifact)
  return artifact
}

function inputByLabel(page: Page, label: string) {
  return page
    .locator("label")
    .filter({ hasText: new RegExp(`^${label}$`, "i") })
    .first()
    .locator("xpath=following-sibling::input[1]")
}

function textareaByLabel(page: Page, label: string) {
  return page
    .locator("label")
    .filter({ hasText: new RegExp(`^${label}$`, "i") })
    .first()
    .locator("xpath=following-sibling::textarea[1]")
}

test.describe("modify service flow", () => {
  test.setTimeout(360_000)

  test.beforeEach(async ({ page }) => {
    await ensureDashboardSession(page)
  })

  test("modify route preloads existing values and persists step updates", async ({ page }) => {
    const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
      page,
      "modify_service_flow_v1",
      "modify-flow",
    )

    const updatedServiceName = `${serviceName}-upd-${Date.now()}`
    const updatedDescription = `updated description ${Date.now()}`
    const updatedPrompt = `You are an updated assistant ${Date.now()}`

    await page.goto(`https://saas.servicegen.local/dashboard/services/modify/${serviceId}`, {
      waitUntil: "domcontentloaded",
      timeout: 180_000,
    })

    await expect(page.getByRole("heading", { name: "Modify service" })).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(() => page.url(), { timeout: 120_000, intervals: [500, 1000, 2000] })
      .toMatch(
        new RegExp(
          `(/dashboard/services/modify/${serviceId}$|/dashboard/services/new\\?mode=modify&service_id=${serviceId}$)`,
        ),
      )

    const serviceNameInput = inputByLabel(page, "Service Name")
    const descriptionTextarea = textareaByLabel(page, "Description")

    await expect(serviceNameInput).toBeVisible({ timeout: 60_000 })
    await expect(descriptionTextarea).toBeVisible({ timeout: 60_000 })

    await expect(serviceNameInput).toHaveValue(serviceName, { timeout: 60_000 })

    await serviceNameInput.fill(updatedServiceName)
    await descriptionTextarea.fill(updatedDescription)

    await page.getByRole("button", { name: /^Next$/ }).click()

    await expect(page.getByText(/^Bot Configuration$/)).toBeVisible({ timeout: 60_000 })

    const promptTextarea = textareaByLabel(page, "System Prompt")
    await expect(promptTextarea).toBeVisible({ timeout: 60_000 })
    await promptTextarea.fill(updatedPrompt)

    await page.getByRole("button", { name: /^Next$/ }).click()

    await expect(page.getByText(/^Data Sources/i)).toBeVisible({ timeout: 60_000 })

    await expect
      .poll(async () => {
        const details = await serviceDetails(page, serviceId)
        return {
          service_name: (details as any).service_name,
          description: (details as any).description,
          prompt: (details as any).prompt,
        }
      }, { timeout: 90_000, intervals: [500, 1000, 2000] })
      .toEqual({
        service_name: updatedServiceName,
        description: updatedDescription,
        prompt: updatedPrompt,
      })
  })
})
