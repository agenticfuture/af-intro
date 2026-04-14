import path from "node:path"
import { expect, test } from "@playwright/test"

const AUTH_STATE_PATH = path.resolve(__dirname, ".auth", "servicegen-user.json")
test.use({ storageState: AUTH_STATE_PATH })

async function fillIfVisible(page: import("@playwright/test").Page, selector: string, value: string) {
  const locator = page.locator(selector).first()
  if (await locator.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await locator.fill(value)
  }
}

async function loginAndLandOnDashboard(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("https://saas.servicegen.local/login", {
    waitUntil: "domcontentloaded",
    timeout: 180_000,
  })

  if (!page.url().includes("auth.servicegen.local")) {
    await fillIfVisible(page, 'input[name="email"], #email', email)
    const loginKickoff = page.getByRole("button", { name: /sign in with email/i }).first()
    if (await loginKickoff.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await loginKickoff.click({ timeout: 30_000 })
    }
  }

  await page.waitForURL(/https:\/\/auth\.servicegen\.local\/realms\/saas-servicegen\/.*/, {
    timeout: 180_000,
    waitUntil: "domcontentloaded",
  })

  await fillIfVisible(page, 'input[name="username"], #username', email)
  await fillIfVisible(page, 'input[name="password"], #password', password)

  const submit = page
    .locator('input[name="login"], button[name="login"], button[type="submit"], input[type="submit"]')
    .first()
  await expect(submit).toBeVisible({ timeout: 60_000 })
  await submit.click({ noWaitAfter: true, timeout: 60_000 })

  await page.waitForURL(/https:\/\/saas\.servicegen\.local\/dashboard/, {
    timeout: 240_000,
    waitUntil: "domcontentloaded",
  })
}

test.describe("logout flow", () => {
  test.setTimeout(600_000)

  test("logout clears session and blocks protected dashboard access", async ({ page }) => {
    await page.goto("https://saas.servicegen.local/dashboard", {
      waitUntil: "domcontentloaded",
      timeout: 180_000,
    })
    await expect(page).toHaveURL(/https:\/\/saas\.servicegen\.local\/dashboard/, { timeout: 120_000 })

    const userMenuButton = page.locator('header button:has(div.rounded-full)').first()
    await expect(userMenuButton).toBeVisible({ timeout: 30_000 })
    await userMenuButton.click()

    const logoutItem = page.getByRole("menuitem", { name: /logout/i })
    if (await logoutItem.isVisible({ timeout: 10_000 }).catch(() => false)) {
      await logoutItem.click()
    } else {
      const csrf = await page.evaluate(() => {
        const entry = document.cookie
          .split(";")
          .map((part) => part.trim())
          .find((part) => part.startsWith("sg_logout_csrf="))
        if (!entry) return ""
        return decodeURIComponent(entry.split("=")[1] || "")
      })
      await page.goto(`https://saas.servicegen.local/auth/logout?csrf=${encodeURIComponent(csrf)}`, {
        waitUntil: "domcontentloaded",
        timeout: 120_000,
      })
    }

    await page.waitForURL(/https:\/\/saas\.servicegen\.local\/$/, {
      timeout: 120_000,
      waitUntil: "domcontentloaded",
    })

    const sessionContext = await page.request.get("https://saas.servicegen.local/api/session-context")
    expect(sessionContext.ok()).toBeTruthy()
    const sessionBody = (await sessionContext.json()) as { authenticated: boolean }
    expect(sessionBody.authenticated).toBeFalsy()

    const protectedResp = await page.request.get("https://saas.servicegen.local/dashboard", {
      maxRedirects: 0,
      failOnStatusCode: false,
    })
    expect([301, 302, 303, 307, 308]).toContain(protectedResp.status())
  })
})
