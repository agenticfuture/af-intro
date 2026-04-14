import { test, expect } from "@playwright/test"
import { configureServicesListSuite, getOrCreateServiceArtifact, openServicesAndFindService } from "./helpers/services-list-common"

configureServicesListSuite()

test("services action: Modify", async ({ page }) => {
  const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
    page,
    "services_list_action_modify_v2",
    "scope-check-modify",
  )

  await openServicesAndFindService(page, serviceName)
  await page
    .locator(`a[href='/dashboard/services/modify/${serviceId}']`)
    .first()
    .click({ noWaitAfter: true, timeout: 30_000 })

  await page.waitForURL(new RegExp(`(/dashboard/services/modify/${serviceId}$|/dashboard/services/new\\?mode=modify&service_id=${serviceId}$)`), {
    timeout: 120_000,
  })
  await expect(page.getByRole("heading", { name: "Modify service" })).toBeVisible({ timeout: 60_000 })
})

