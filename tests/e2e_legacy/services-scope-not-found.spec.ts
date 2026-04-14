import { test, expect } from "@playwright/test"
import { configureServicesListSuite } from "./helpers/services-list-common"

configureServicesListSuite()

test("services scope check: invalid service id treated as not found", async ({ page }) => {
  await page.goto("https://saas.servicegen.local/dashboard/services/9b198179-eb87-4848-b50c-ca7d1edb9681/playground", {
    waitUntil: "domcontentloaded",
    timeout: 120_000,
  })
  await expect(page).toHaveURL(/\/dashboard\/services$/, { timeout: 120_000 })
  await expect(page.getByRole("heading", { name: "Services", exact: true })).toBeVisible({ timeout: 60_000 })
})

