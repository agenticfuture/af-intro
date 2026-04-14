import { test } from "@playwright/test"
import {
  clickStatusMenuItem,
  configureServicesListSuite,
  expectServiceStatus,
  getOrCreateServiceArtifact,
  openServicesAndFindService,
  openStatusMenu,
} from "./helpers/services-list-common"

configureServicesListSuite()

test("services status: Inactive -> backend inactive/non-published", async ({ page }) => {
  const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
    page,
    "services_list_status_inactive_v2",
    "scope-check-inactive",
  )

  const card = await openServicesAndFindService(page, serviceName)
  await openStatusMenu(card)
  await clickStatusMenuItem(page, /^Inactive$/, async () => openStatusMenu(card))
  await expectServiceStatus(page, serviceId, /^inactive\|(sandboxed|draft|unpublished|deploying|failed|rolled_back)$/)
})

