import path from "node:path"
import { expect, test } from "@playwright/test"

const TENANT_REGISTRATION_COOKIE = "tenant_registration_id"
const AUTH_STATE_PATH = path.resolve(__dirname, ".auth", "servicegen-user.json")
test.use({ storageState: AUTH_STATE_PATH })

async function fillIfVisible(page: import("@playwright/test").Page, selector: string, value: string) {
  const locator = page.locator(selector).first()
  if (await locator.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await locator.fill(value)
  }
}

async function loginExistingUser(page: import("@playwright/test").Page) {
  await page.goto("https://saas.servicegen.local/dashboard", {
    waitUntil: "domcontentloaded",
    timeout: 180_000,
  })
  if (page.url().startsWith("https://saas.servicegen.local/dashboard")) {
    return
  }
  const email = process.env.E2E_LOGIN_EMAIL || "test@servicegen.com"
  const password = process.env.E2E_LOGIN_PASSWORD || "test1234"

  await page.goto("https://saas.servicegen.local/login", {
    waitUntil: "domcontentloaded",
    timeout: 180_000,
  })
  await fillIfVisible(page, 'input[name="email"], #email', email)
  const loginKickoff = page.getByRole("button", { name: /sign in with email/i }).first()
  await expect(loginKickoff).toBeVisible({ timeout: 30_000 })
  await loginKickoff.click({ timeout: 30_000 })
  await page.waitForURL(/https:\/\/auth\.servicegen\.local\/realms\/saas-servicegen\/protocol\/openid-connect\/auth/, {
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

test.describe("tenant onboarding", () => {
  test.setTimeout(180_000)

  test("create organization requires legal consent checkbox", async ({ page, context }) => {
    await loginExistingUser(page)
    await page.goto("https://saas.servicegen.local/onboarding/create", { waitUntil: "domcontentloaded" })

    await expect(page.getByLabel("Organization Name")).toBeVisible()

    const orgName = `No Consent Tenant ${Date.now()}`
    await page.getByLabel("Organization Name").fill(orgName)
    await page.getByRole("button", { name: /create organization/i }).click()

    await page.waitForTimeout(1500)
    await expect(page).toHaveURL(/\/onboarding\/create$/)
    await expect(
      page.getByText(/you must accept the terms of service and privacy policy to continue/i),
    ).toBeVisible()

    const cookies = await context.cookies()
    const registrationCookie = cookies.find((cookie) => cookie.name === TENANT_REGISTRATION_COOKIE)
    expect(registrationCookie).toBeFalsy()
  })

  test("create organization redirects to verify page and stores registration cookie", async ({ page, context, request }) => {
    const sessionContextResponse = await request.get("https://saas.servicegen.local/api/session-context")
    expect(sessionContextResponse.ok()).toBeTruthy()
    const sessionContext = (await sessionContextResponse.json()) as { tenant_id?: string | null; org_id?: string | null }
    if (sessionContext.tenant_id && sessionContext.org_id) {
      test.skip(true, "User already provisioned in tenant/org; onboarding-create verification path is not applicable.")
    }

    await loginExistingUser(page)
    await page.goto("https://saas.servicegen.local/onboarding/create", { waitUntil: "domcontentloaded" })

    await expect(page.getByLabel("Organization Name")).toBeVisible()

    const orgName = `E2E Tenant ${Date.now()}`
    await page.getByLabel("Organization Name").fill(orgName)
    await page.getByRole("checkbox", { name: /i agree to the terms of service/i }).click()
    await page.getByRole("button", { name: /create organization/i }).click()

    await page.waitForURL(/\/onboarding\/verify$/, { waitUntil: "domcontentloaded" })
    await expect(page.getByText(/Verify your e-mail/i)).toBeVisible()

    const cookies = await context.cookies()
    const registrationCookie = cookies.find((cookie) => cookie.name === TENANT_REGISTRATION_COOKIE)
    expect(registrationCookie).toBeTruthy()
    expect(registrationCookie?.value).toBeTruthy()

    const apiBase = process.env.PLAYWRIGHT_API_BASE_URL || "https://api.servicegen.local"
    const statusResp = await request.get(
      `${apiBase}/api/tenant/v1/registrations/${registrationCookie!.value}`,
      {
        headers: { "x-correlation-id": crypto.randomUUID() },
      }
    )
    expect(statusResp.ok()).toBeTruthy()
    const status = await statusResp.json()
    expect(status.registration_id).toBe(registrationCookie!.value)
    expect(["pending", "active"]).toContain(status.status)
  })
})
