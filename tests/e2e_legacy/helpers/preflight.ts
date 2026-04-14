import { expect, type Page } from "@playwright/test"

async function pingWithRetry(page: Page, url: string, timeout = 60_000, attempts = 3) {
  let lastError: unknown = null
  for (let i = 0; i < attempts; i += 1) {
    try {
      const response = await page.request.get(url, { timeout })
      return response.status()
    } catch (error) {
      lastError = error
      if (i < attempts - 1) {
        await page.waitForTimeout(2_000 * (i + 1))
      }
    }
  }
  throw lastError
}

export async function runE2EPreflight(page: Page) {
  // Keep preflight strict and quick to fail fast before costly tests.
  const saasRoot = await pingWithRetry(page, "https://saas.servicegen.local/")
  expect(saasRoot).toBe(200)

  const apiHealth = await pingWithRetry(page, "https://api.servicegen.local/health", 30_000, 2)
  expect([200, 404]).toContain(apiHealth)

  const isSessionValid = async () => {
    const sessionRes = await page.request.get("https://saas.servicegen.local/api/session-context", {
      timeout: 60_000,
    })
    if (!sessionRes.ok()) return false
    const session = (await sessionRes.json()) as {
      authenticated?: boolean
      tenant_id?: string | null
      org_id?: string | null
    }
    return Boolean(session.authenticated && session.tenant_id && session.org_id)
  }

  if (await isSessionValid()) {
    return
  }

  const bootstrapSecret = process.env.E2E_AUTH_BOOTSTRAP_SECRET || ""
  if (!bootstrapSecret) {
    throw new Error("Missing E2E_AUTH_BOOTSTRAP_SECRET for deterministic test auth bootstrap.")
  }

  const bootstrapRes = await page.request.post("https://saas.servicegen.local/api/test/auth-bootstrap", {
    headers: { "x-test-auth-secret": bootstrapSecret, "content-type": "application/json" },
    data: {
      email: process.env.E2E_LOGIN_EMAIL || "test@servicegen.com",
      subject: process.env.E2E_LOGIN_SUBJECT || undefined,
    },
    timeout: 30_000,
  })
  expect(bootstrapRes.ok()).toBeTruthy()
  expect(await isSessionValid()).toBeTruthy()
}
