import path from "node:path"

import { expect, test, type Locator, type Page } from "@playwright/test"

import { ARTIFACT_TTL_3_DAYS_MS, getFreshArtifact, setArtifact } from "./artifacts"
import { runE2EPreflight } from "./preflight"
import { createScopedService, serviceDetails } from "./service"
import { withStepTimeout } from "./watchdog"

export const AUTH_STATE_PATH = path.resolve(__dirname, "..", ".auth", "servicegen-user.json")

let preflightDone = false

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`
}

async function serviceStillAccessible(page: Page, serviceId: string): Promise<boolean> {
  const response = await page.request
    .get(`https://saas.servicegen.local/api/service/v1/services/${serviceId}`, { timeout: 20_000 })
    .catch(() => null)
  return Boolean(response?.ok())
}

export async function getOrCreateServiceArtifact(page: Page, key: string, namePrefix: string) {
  return withStepTimeout(`getOrCreateServiceArtifact:${key}`, 120_000, async () => {
    const cached = await getFreshArtifact<{ service_id: string; service_name: string }>(key, ARTIFACT_TTL_3_DAYS_MS)
    if (cached && (await serviceStillAccessible(page, cached.service_id))) {
      return cached
    }

    const serviceName = `${namePrefix}-${uniqueSuffix()}`
    const serviceId = await createScopedService(page, serviceName)
    const artifact = { service_id: serviceId, service_name: serviceName }
    await setArtifact(key, artifact)
    return artifact
  })
}

export async function openServicesAndFindService(page: Page, serviceName: string) {
  return withStepTimeout(`openServicesAndFindService:${serviceName}`, 120_000, async () => {
    let lastError: unknown = null
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        await page.goto("https://saas.servicegen.local/dashboard/services", {
          waitUntil: "domcontentloaded",
          timeout: 120_000,
        })
        await page.getByPlaceholder("Search services...").fill(serviceName)
        const nameNode = page.getByText(serviceName, { exact: true }).first()
        await expect(nameNode).toBeVisible({ timeout: 20_000 })
        const card = nameNode.locator("xpath=ancestor::*[.//button[@aria-label='Service status actions']][1]")
        await expect(card).toBeVisible({ timeout: 20_000 })
        return card
      } catch (error) {
        lastError = error
        await page.waitForTimeout(2_000 * (attempt + 1))
      }
    }
    throw lastError
  })
}

export async function openStatusMenu(card: Locator) {
  const button = card.getByRole("button", { name: "Service status actions" })
  await expect(button).toBeVisible({ timeout: 30_000 })
  await button.scrollIntoViewIfNeeded()

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await button.click({ timeout: 15_000 })
      return
    } catch {
      await button.focus()
      await button.press("Enter").catch(() => {})
    }
  }

  await button.click({ timeout: 15_000, force: true })
}

export async function clickStatusMenuItem(page: Page, name: RegExp, reopenMenu?: () => Promise<void>) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const item = page.getByRole("menuitem", { name }).first()
    await expect(item).toBeVisible({ timeout: 15_000 })
    try {
      await item.click({ timeout: 10_000 })
      return
    } catch {
      if (reopenMenu) {
        await reopenMenu()
      } else {
        await item.click({ timeout: 10_000, force: true })
        return
      }
    }
  }
  throw new Error(`Could not click status menu item: ${name}`)
}

export async function ensureDashboardSession(page: Page) {
  await withStepTimeout("ensureDashboardSession", 240_000, async () => {
    if (!preflightDone) {
      await runE2EPreflight(page)
      preflightDone = true
    }

    let lastError: unknown = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await page.goto("https://saas.servicegen.local/dashboard", {
          waitUntil: "domcontentloaded",
          timeout: 90_000,
        })
        lastError = null
        break
      } catch (error) {
        lastError = error
        await page.waitForTimeout(2_000 * (attempt + 1))
      }
    }
    if (lastError) {
      throw lastError
    }
    await expect(page).toHaveURL(/https:\/\/saas\.servicegen\.local\/dashboard/, { timeout: 60_000 })
  })
}

export function configureServicesListSuite() {
  test.use({ storageState: AUTH_STATE_PATH })
  test.setTimeout(180_000)
  test.beforeEach(async ({ page }) => {
    page.on("dialog", async (dialog) => {
      await dialog.accept().catch(() => {})
    })
    await ensureDashboardSession(page)
  })
}

export async function expectServiceStatus(page: Page, serviceId: string, re: RegExp) {
  await expect
    .poll(
      async () => {
        const details = await serviceDetails(page, serviceId)
        return `${details.service_status || details.status}|${details.deployment_status || ""}`
      },
      { timeout: 60_000, intervals: [500, 1000, 2000] },
    )
    .toMatch(re)
}
