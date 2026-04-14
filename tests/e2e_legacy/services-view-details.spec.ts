import { test, expect } from "@playwright/test"
import { configureServicesListSuite, getOrCreateServiceArtifact, openServicesAndFindService } from "./helpers/services-list-common"

configureServicesListSuite()

test("services action: View Details", async ({ page }) => {
  const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
    page,
    "services_list_action_view_details_v2",
    "scope-check-view",
  )

  await openServicesAndFindService(page, serviceName)
  await page.locator(`a[href='/dashboard/services/${serviceId}']`).first().click({ noWaitAfter: true, timeout: 30_000 })
  await page.waitForURL(new RegExp(`/dashboard/services/${serviceId}$`), { timeout: 120_000 })
  await expect(page.getByRole("heading", { name: serviceName, exact: true })).toBeVisible({ timeout: 60_000 })
})

