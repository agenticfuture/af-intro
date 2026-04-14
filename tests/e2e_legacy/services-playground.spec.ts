import { test, expect } from "@playwright/test"
import { configureServicesListSuite, getOrCreateServiceArtifact, openServicesAndFindService } from "./helpers/services-list-common"

configureServicesListSuite()

test("services action: Playground", async ({ page }) => {
  const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
    page,
    "services_list_action_playground_v2",
    "scope-check-play",
  )

  await openServicesAndFindService(page, serviceName)
  await page
    .locator(`a[href='/dashboard/services/${serviceId}/playground']`)
    .first()
    .click({ noWaitAfter: true, timeout: 30_000 })
  await page.waitForURL(new RegExp(`/dashboard/services/${serviceId}/playground$`), { timeout: 120_000 })
  await expect(page.getByRole("heading", { name: "Playground" })).toBeVisible({ timeout: 60_000 })
})

