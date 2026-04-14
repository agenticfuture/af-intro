import { expect, test } from "@playwright/test"

test.describe("security headers", () => {
  test("SaaS responses deny iframe embedding", async ({ request }) => {
    const resp = await request.get("/")
    expect(resp.ok()).toBeTruthy()

    const xfo = resp.headers()["x-frame-options"]
    const csp = resp.headers()["content-security-policy"] || ""

    expect(xfo).toBe("DENY")
    expect(csp).toContain("frame-ancestors 'none'")
  })
})

