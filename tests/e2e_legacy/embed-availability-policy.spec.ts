import path from "node:path"

import { expect, test, type Page } from "@playwright/test"

import { createScopedService } from "./helpers/service"
import { loginExistingUser } from "./helpers/auth"

const AUTH_STATE_PATH = path.resolve(__dirname, ".auth", "servicegen-user.json")

test.use({ storageState: AUTH_STATE_PATH })

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`
}

async function getScope(page: Page): Promise<{ tenant_id: string; org_id?: string }> {
  const response = await page.request.get(
    "https://saas.servicegen.local/api/session-context",
    { timeout: 30_000 }
  )
  expect(response.ok()).toBeTruthy()
  const payload = (await response.json()) as {
    tenant_id?: string | null
    org_id?: string | null
  }
  if (!payload.tenant_id) {
    throw new Error("session-context missing tenant_id")
  }
  return {
    tenant_id: payload.tenant_id,
    org_id: payload.org_id || undefined,
  }
}

async function ensureAuthenticatedScope(page: Page) {
  const response = await page.request.get(
    "https://saas.servicegen.local/api/session-context",
    { timeout: 20_000 }
  )
  if (response.ok()) {
    const payload = (await response.json()) as { tenant_id?: string | null }
    if (payload.tenant_id) {
      return
    }
  }

  await loginExistingUser(page)
}

async function createFreshService(page: Page) {
  const serviceId = await createScopedService(page, `embed-policy-${uniqueSuffix()}`)
  return { service_id: serviceId }
}

async function postJson(
  page: Page,
  url: string,
  payload: Record<string, unknown>,
  options?: { allowNoopConflict?: boolean }
) {
  let lastError: unknown = null
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await page.request.post(url, {
        data: payload,
        timeout: 120_000,
      })
      if (!response.ok()) {
        const body = await response.text()
        if (options?.allowNoopConflict && response.status() === 409) {
          return response
        }
        throw new Error(`POST ${url} failed: ${response.status()} ${body}`)
      }
      return response
    } catch (error) {
      lastError = error
      if (attempt < 3) {
        await page.waitForTimeout(800 * attempt)
        continue
      }
      throw error
    }
  }
  throw lastError
}

test.describe("embed availability policy", () => {
  test.setTimeout(300_000)

  test.beforeEach(async ({ page }) => {
    await ensureAuthenticatedScope(page)
  })

  test("public embed blocked when unpaid, playground still available in sandbox", async ({
    page,
  }) => {
    const { service_id } = await createFreshService(page)
    const scope = await getScope(page)

    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/status`,
      { service_status: "active" },
      { allowNoopConflict: true }
    )
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/deployment/status`,
      { deployment_status: "sandboxed" }
    )
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/billing`,
      { billing_status: "unpaid" }
    )

    const publicSandboxed = await page.request.get(
      `https://saas.servicegen.local/api/service/v1/embed/availability?tenant_id=${scope.tenant_id}&service_id=${service_id}${scope.org_id ? `&org_id=${scope.org_id}` : ""}&access_scope=public_embed`,
      { timeout: 30_000 }
    )
    expect(publicSandboxed.ok()).toBeTruthy()
    const publicSandboxedPayload = (await publicSandboxed.json()) as {
      allowed: boolean
      hide_widget: boolean
      deployment_status: string
    }
    expect(publicSandboxedPayload.allowed).toBeFalsy()
    expect(publicSandboxedPayload.hide_widget).toBeTruthy()
    expect(publicSandboxedPayload.deployment_status).toBe("sandboxed")

    const playgroundSandboxed = await page.request.get(
      `https://saas.servicegen.local/api/service/v1/embed/availability?tenant_id=${scope.tenant_id}&service_id=${service_id}${scope.org_id ? `&org_id=${scope.org_id}` : ""}&access_scope=playground`,
      { timeout: 30_000 }
    )
    expect(playgroundSandboxed.ok()).toBeTruthy()
    const playgroundSandboxedPayload = (await playgroundSandboxed.json()) as {
      allowed: boolean
    }
    expect(playgroundSandboxedPayload.allowed).toBeTruthy()
  })

  test("public embed allowed only when published and paid", async ({ page }) => {
    const { service_id } = await createFreshService(page)
    const scope = await getScope(page)

    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/status`,
      { service_status: "active" },
      { allowNoopConflict: true }
    )
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/deployment/status`,
      { deployment_status: "deploying" },
      { allowNoopConflict: true }
    )
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/deployment/status`,
      { deployment_status: "published" }
    )
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/billing`,
      { billing_status: "unpaid" }
    )

    const unpaid = await page.request.get(
      `https://saas.servicegen.local/api/service/v1/embed/availability?tenant_id=${scope.tenant_id}&service_id=${service_id}${scope.org_id ? `&org_id=${scope.org_id}` : ""}&access_scope=public_embed`,
      { timeout: 30_000 }
    )
    expect(unpaid.ok()).toBeTruthy()
    const unpaidPayload = (await unpaid.json()) as {
      allowed: boolean
      reason: string
      hide_widget: boolean
      deployment_status: string
    }
    expect(unpaidPayload.allowed).toBeFalsy()
    expect(unpaidPayload.reason).toBe("billing_required")
    expect(unpaidPayload.hide_widget).toBeTruthy()
    expect(unpaidPayload.deployment_status).toBe("published")

    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${service_id}/billing`,
      { billing_status: "paid" }
    )

    const paid = await page.request.get(
      `https://saas.servicegen.local/api/service/v1/embed/availability?tenant_id=${scope.tenant_id}&service_id=${service_id}${scope.org_id ? `&org_id=${scope.org_id}` : ""}&access_scope=public_embed`,
      { timeout: 30_000 }
    )
    expect(paid.ok()).toBeTruthy()
    const paidPayload = (await paid.json()) as {
      allowed: boolean
      reason: string
      hide_widget: boolean
    }
    expect(paidPayload.allowed).toBeTruthy()
    expect(paidPayload.reason).toBe("public_allowed")
    expect(paidPayload.hide_widget).toBeFalsy()
  })
})
