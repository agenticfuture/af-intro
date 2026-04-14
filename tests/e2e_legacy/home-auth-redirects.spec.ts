import { expect, test, type Page } from "@playwright/test"

function interceptAuth(page: Page) {
  let lastUrl: URL | null = null
  page.route("https://auth.servicegen.local/**", async (route) => {
    lastUrl = new URL(route.request().url())
    await route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>auth intercepted</body></html>" })
  })
  return () => lastUrl
}

async function enablePkceOnInsecureHttp(page: Page) {
  await page.addInitScript(() => {
    if (!window.crypto) return
    if (!(window.crypto as any).subtle) {
      ;(window.crypto as any).subtle = {}
    }
    const subtle = (window.crypto as any).subtle
    if (!subtle.digest) {
      subtle.digest = async (_alg: string, data: ArrayBuffer | ArrayBufferView) => {
        const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        let acc = 0
        for (const b of bytes) acc = (acc + b) % 256
        const out = new Uint8Array(32)
        out.fill(acc)
        return out.buffer
      }
    }
  })
}

async function gotoStable(page: Page, path: string) {
  let lastError: unknown
  for (let i = 0; i < 3; i++) {
    try {
      await page.goto(path, { waitUntil: "domcontentloaded", timeout: 180_000 })
      await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => {})
      return
    } catch (error) {
      lastError = error
      await page.waitForTimeout(500)
    }
  }
  throw lastError
}

test.describe("home page auth redirects", () => {
  test.setTimeout(180_000)

  test("Sign In builds correct Keycloak auth URL", async ({ page }) => {
    const getLast = interceptAuth(page)
    await enablePkceOnInsecureHttp(page)
    await gotoStable(page, "/")
    const signIn = page.getByRole("button", { name: /^Sign In$/ })
    await expect(signIn).toBeVisible({ timeout: 60_000 })
    await expect(signIn).toBeEnabled({ timeout: 60_000 })
    await signIn.click()

    await expect.poll(() => getLast()?.toString() ?? null, { timeout: 120_000 }).not.toBeNull()
    const url = getLast()!
    expect(url.origin).toBe("https://auth.servicegen.local")
    expect(url.pathname).toBe("/realms/saas-servicegen/protocol/openid-connect/auth")
    expect(url.searchParams.get("client_id")).toBe("saas-servicegen")
    expect(url.searchParams.get("redirect_uri")).toBe("https://saas.servicegen.local/auth/callback")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("scope")).toContain("openid")
    expect(url.searchParams.get("kc_action")).toBeNull()
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
    expect(url.searchParams.get("code_challenge")).toBeTruthy()
    expect(url.searchParams.get("state")).toBeTruthy()
  })

  test("Sign Up builds correct Keycloak registration URL", async ({ page }) => {
    const getLast = interceptAuth(page)
    await enablePkceOnInsecureHttp(page)
    await gotoStable(page, "/")
    const signUp = page.getByRole("button", { name: /^Sign Up$/ })
    await expect(signUp).toBeVisible({ timeout: 60_000 })
    await expect(signUp).toBeEnabled({ timeout: 60_000 })
    await signUp.click()

    await expect.poll(() => getLast()?.toString() ?? null, { timeout: 120_000 }).not.toBeNull()
    const url = getLast()!
    expect(url.origin).toBe("https://auth.servicegen.local")
    expect(url.pathname).toBe("/realms/saas-servicegen/protocol/openid-connect/registrations")
    expect(url.searchParams.get("client_id")).toBe("saas-servicegen")
    expect(url.searchParams.get("redirect_uri")).toBe("https://saas.servicegen.local/auth/callback")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("scope")).toContain("openid")
    expect(url.searchParams.get("code_challenge_method")).toBe("S256")
    expect(url.searchParams.get("code_challenge")).toBeTruthy()
    expect(url.searchParams.get("state")).toBeTruthy()
  })
})
