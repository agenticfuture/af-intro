import { expect, type Page } from "@playwright/test"

async function fillIfVisible(page: Page, selector: string, value: string) {
  const locator = page.locator(selector).first()
  if (await locator.isVisible({ timeout: 15_000 }).catch(() => false)) {
    await locator.scrollIntoViewIfNeeded().catch(() => {})
    await locator.click({ timeout: 10_000 }).catch(() => {})
    await expect(locator).toBeEditable({ timeout: 30_000 })
    await locator.fill("")
    await locator.type(value, { delay: 20 })
  }
}

async function gotoWithAbortRetry(page: Page, url: string, attempts = 3) {
  let lastError: unknown = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 180_000,
      })
      return
    } catch (error) {
      lastError = error
      const message = String(error)
      const isAbort = message.includes("net::ERR_ABORTED")
      const isRedirectInterrupt = message.includes("interrupted by another navigation")
      if (isRedirectInterrupt) {
        const current = page.url()
        if (
          current.startsWith("https://auth.servicegen.local/") ||
          current.startsWith("https://saas.servicegen.local/dashboard")
        ) {
          return
        }
      }
      if ((!isAbort && !isRedirectInterrupt) || i === attempts - 1) {
        throw error
      }
      await page.waitForTimeout(800 * (i + 1))
    }
  }
  throw lastError
}

export async function loginExistingUser(page: Page) {
  const email = process.env.E2E_LOGIN_EMAIL || "test@servicegen.com"
  const password = process.env.E2E_LOGIN_PASSWORD || "test1234"

  await page.context().clearCookies()
  // Clear any stale IdP session to avoid "already authenticated as different user".
  await gotoWithAbortRetry(
    page,
    "https://auth.servicegen.local/realms/saas-servicegen/protocol/openid-connect/logout?client_id=saas-servicegen&post_logout_redirect_uri=https%3A%2F%2Fsaas.servicegen.local%2F"
  )
  await gotoWithAbortRetry(page, "https://saas.servicegen.local/")
  // Use a deterministic IdP entry URL for setup auth to avoid flaky UI redirects in CI.
  await gotoWithAbortRetry(
    page,
    "https://auth.servicegen.local/realms/saas-servicegen/protocol/openid-connect/auth?client_id=saas-servicegen&redirect_uri=https%3A%2F%2Fsaas.servicegen.local%2Fauth%2Fcallback&response_type=code&scope=openid"
  )
  await page.waitForURL(/https:\/\/auth\.servicegen\.local\/realms\/saas-servicegen\/protocol\/openid-connect\/auth/, {
    timeout: 120_000,
    waitUntil: "domcontentloaded",
  })

  if (page.url().startsWith("https://saas.servicegen.local/dashboard")) {
    return
  }

  if (page.url().startsWith("https://saas.servicegen.local/auth/error")) {
    throw new Error(`Auth error page reached before login form: ${page.url()}`)
  }

  if (page.url().startsWith("https://saas.servicegen.local/login")) {
    await page.waitForURL(/https:\/\/auth\.servicegen\.local\/realms\/saas-servicegen\/protocol\/openid-connect\/auth/, {
      timeout: 120_000,
      waitUntil: "domcontentloaded",
    })
  }

  // Some Keycloak states render only "Back to Application" with no login form.
  const backToApp = page
    .locator('a:has-text("Back to Application"), a:has-text("Back to application"), a:has-text("Back to Login")')
    .first()
  if (await backToApp.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await backToApp.click({ timeout: 15_000 })
    await page.waitForTimeout(1_000)
    if (page.url().startsWith("https://saas.servicegen.local/dashboard")) {
      return
    }
  }

  const emailInput = page.getByLabel("Email").first()
  await expect(emailInput).toBeVisible({ timeout: 60_000 })
  await emailInput.fill("")
  await emailInput.type(email, { delay: 20 })

  const passwordInput = page.getByLabel("Password").first()
  await expect(passwordInput).toBeVisible({ timeout: 60_000 })
  await passwordInput.fill("")
  await passwordInput.type(password, { delay: 20 })

  const submit = page
    .locator('button:has-text("Sign In"), input[name="login"], #kc-login, button[type="submit"], input[type="submit"]')
    .first()
  await expect(submit).toBeVisible({ timeout: 60_000 })
  await submit.click({ noWaitAfter: true, timeout: 60_000 })
  // Keycloak callback can trigger redirect races; force-resolve final app session state.
  await page.waitForTimeout(1_500)
  await gotoWithAbortRetry(page, "https://saas.servicegen.local/dashboard")
  try {
    await expect(page).toHaveURL(/https:\/\/saas\.servicegen\.local\/dashboard/, { timeout: 60_000 })
    return
  } catch {
    const keycloakError = await page
      .locator('.kc-feedback-text, .alert-error, .pf-v5-c-alert__title')
      .first()
      .textContent()
      .catch(() => null)
    throw new Error(
      `Login did not reach dashboard. Current URL: ${page.url()}${
        keycloakError ? ` | Keycloak error: ${keycloakError.trim()}` : ""
      }`
    )
  }
}
