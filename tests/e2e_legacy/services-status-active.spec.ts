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

test("services status: Active -> backend active/deployment valid-state", async ({ page }) => {
  const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
    page,
    "services_list_status_active_v2",
    "scope-check-active",
  )

  const card = await openServicesAndFindService(page, serviceName)
  await openStatusMenu(card)
  await clickStatusMenuItem(page, /^Active$/, async () => openStatusMenu(card))
  await expectServiceStatus(page, serviceId, /^active\|(sandboxed|published|unpublished|draft|deploying|failed|rolled_back)$/)
})

