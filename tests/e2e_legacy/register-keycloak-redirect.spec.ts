import { expect, test } from "@playwright/test"

test.describe("register -> keycloak redirect contract", () => {
  test("/register redirects to the expected Keycloak registration URL", async ({ page }) => {
    test.setTimeout(240_000)
    await page.goto("https://saas.servicegen.local/register", { waitUntil: "domcontentloaded", timeout: 180_000 })
    await page.waitForURL(/https:\/\/auth\.servicegen\.local\/realms\/saas-servicegen\/.*/, {
      timeout: 180_000,
      waitUntil: "domcontentloaded",
    })

    const url = new URL(page.url())
    expect(url.origin).toBe("https://auth.servicegen.local")
    expect(url.pathname).toBe("/realms/saas-servicegen/protocol/openid-connect/registrations")
    expect(url.searchParams.get("client_id")).toBe("saas-servicegen")
    expect(url.searchParams.get("redirect_uri")).toBe("https://saas.servicegen.local/auth/callback")
    expect(url.searchParams.get("response_type")).toBe("code")
    expect(url.searchParams.get("scope")).toContain("openid")
    expect(url.searchParams.get("state")).toBeTruthy()
  })

  test("Keycloak registration page renders ServiceGen org and consent fields", async ({ page }) => {
    test.setTimeout(240_000)
    const authUrl = new URL("https://auth.servicegen.local/realms/saas-servicegen/protocol/openid-connect/registrations")
    authUrl.searchParams.set("client_id", "saas-servicegen")
    authUrl.searchParams.set("redirect_uri", "https://saas.servicegen.local/auth/callback")
    authUrl.searchParams.set("response_type", "code")
    authUrl.searchParams.set("scope", "openid")

    await page.goto(authUrl.toString(), { waitUntil: "domcontentloaded", timeout: 180_000 })

    await expect(page.locator('#sg_org_name, #sg-org-name, input[name="sg_org_name"]').first()).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('#termsAccepted, input[name="termsAccepted"], #sg_consent_legal, #sg-consent-legal, input[name="sg_consent_legal"]').first()).toBeVisible({ timeout: 60_000 })
    await expect(page.getByRole("link", { name: /Terms of Service/i })).toHaveAttribute("href", /\/terms$/)
    await expect(page.getByRole("link", { name: /Privacy Policy/i })).toHaveAttribute("href", /\/privacy$/)
    await expect(page.getByText("ServiceGen")).toBeVisible()
  })
})
