import { expect, test } from "@playwright/test"

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`
}

async function fillIfVisible(page: import("@playwright/test").Page, selector: string, value: string) {
  const locator = page.locator(selector).first()
  if (await locator.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await locator.fill(value)
  }
}

test.describe("full signup to db save", () => {
  test.setTimeout(480_000)

  test("user signs up from /register -> Keycloak -> SaaS callback -> dashboard with scoped session", async ({
    page,
    context,
  }) => {
    const suffix = uniqueSuffix()
    const email = `e2e-full-${suffix}@servicegen.local`
    const password = `ValidPass123!${suffix.slice(-2)}`
    const firstName = "Eve"
    const lastName = "Tester"
    const orgName = `Full E2E Org ${suffix}`

    await page.goto("https://saas.servicegen.local/register", {
      waitUntil: "domcontentloaded",
      timeout: 180_000,
    })

    await page.waitForURL(/https:\/\/auth\.servicegen\.local\/realms\/saas-servicegen\/.*/, {
      timeout: 180_000,
      waitUntil: "domcontentloaded",
    })

    await fillIfVisible(page, 'input[name="firstName"], #firstName', firstName)
    await fillIfVisible(page, 'input[name="lastName"], #lastName', lastName)
    await fillIfVisible(page, 'input[name="email"], #email', email)
    await fillIfVisible(page, 'input[name="username"], #username', email)
    await fillIfVisible(page, 'input[name="password"], #password', password)
    await fillIfVisible(page, 'input[name="password-confirm"], #password-confirm', password)
    await fillIfVisible(page, 'input[name="sg_org_name"], #sg-org-name', orgName)

    const consent = page.locator('input[name="termsAccepted"], #termsAccepted, input[name="sg_consent_legal"], #sg-consent-legal').first()
    if (await consent.isVisible({ timeout: 15_000 }).catch(() => false)) {
      await consent.check()
    }

    const submit = page.locator(
      'input[name="register"], button[name="register"], button[type="submit"], input[type="submit"]',
    ).first()
    await expect(submit).toBeVisible({ timeout: 60_000 })
    await submit.click({ noWaitAfter: true, timeout: 60_000 })

    await page.waitForURL(/https:\/\/saas\.servicegen\.local\/.*/, {
      timeout: 240_000,
      waitUntil: "domcontentloaded",
    })

    await expect(page).toHaveURL(/\/dashboard/)

    const cookies = await context.cookies("https://saas.servicegen.local")
    const registrationCookie = cookies.find((c) => c.name === "tenant_registration_id")
    expect(registrationCookie?.value).toBeTruthy()

    const sessionContextResponse = await page.request.get("https://saas.servicegen.local/api/session-context")
    expect(sessionContextResponse.ok()).toBeTruthy()
    const sessionContext = await sessionContextResponse.json()

    expect(sessionContext.authenticated).toBeTruthy()

    const statusResponse = await page.request.get(
      `https://api.servicegen.local/api/tenant/v1/registrations/${registrationCookie!.value}`,
      { headers: { "x-correlation-id": crypto.randomUUID() } },
    )
    expect(statusResponse.ok()).toBeTruthy()
    const status = await statusResponse.json()
    expect(status.registration_id).toBe(registrationCookie!.value)
    expect(["pending", "active"]).toContain(status.status)
  })
})
