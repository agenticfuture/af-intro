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

test("services status: Archive -> backend archived/draft", async ({ page }) => {
  const { service_id: serviceId, service_name: serviceName } = await getOrCreateServiceArtifact(
    page,
    "services_list_status_archive_v2",
    "scope-check-archive",
  )

  const card = await openServicesAndFindService(page, serviceName)
  await openStatusMenu(card)
  await clickStatusMenuItem(page, /^Archive$/, async () => openStatusMenu(card))
  await expectServiceStatus(page, serviceId, /^archived\|draft$/)
})

