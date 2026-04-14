import { expect, type Page } from "@playwright/test"

async function getScope(page: Page): Promise<{ tenant_id?: string; org_id?: string }> {
  const cookies = await page.context().cookies("https://saas.servicegen.local")
  const tenantCookie = cookies.find((cookie) => cookie.name === "sg_tenant_id")?.value
  const orgCookie = cookies.find((cookie) => cookie.name === "sg_org_id")?.value
  if (tenantCookie || orgCookie) {
    return {
      tenant_id: tenantCookie || undefined,
      org_id: orgCookie || undefined,
    }
  }

  const response = await page.request.get("https://saas.servicegen.local/api/session-context", { timeout: 30_000 })
  expect(response.ok()).toBeTruthy()
  const payload = (await response.json()) as { tenant_id?: string | null; org_id?: string | null }
  return {
    tenant_id: payload.tenant_id || undefined,
    org_id: payload.org_id || undefined,
  }
}

function withScope(baseUrl: string, scope: { tenant_id?: string; org_id?: string }): string {
  const url = new URL(baseUrl)
  if (scope.tenant_id) url.searchParams.set("tenant_id", scope.tenant_id)
  if (scope.org_id) url.searchParams.set("org_id", scope.org_id)
  return url.toString()
}

export async function createScopedService(page: Page, name: string): Promise<string> {
  const scope = await getScope(page)
  const createPayload = { name, description: "service list actions e2e", department: "IT" }
  let createService: Awaited<ReturnType<Page["request"]["post"]>> | null = null
  let createServiceError: unknown = null
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      createService = await page.request.post(withScope("https://saas.servicegen.local/api/service/services", scope), {
        data: createPayload,
        timeout: 60_000,
      })
      createServiceError = null
    } catch (error) {
      createServiceError = error
      createService = null
    }
    if (createService?.ok()) break
    if (createService && createService.status() < 500) break
    await page.waitForTimeout(1200 * attempt)
  }
  if (!createService?.ok()) {
    const body = createService ? await createService.text() : String(createServiceError || "unknown request failure")
    throw new Error(`create service failed: ${createService?.status() ?? "no-status"} ${body}`)
  }
  const createdService = (await createService.json()) as { service_id: string }

  const createBotPayload = {
    name: `Bot-${name}`,
    persona: { prompt: "You are a test assistant.", description: "status test bot" },
    language: "en",
  }
  let createBot: Awaited<ReturnType<Page["request"]["post"]>> | null = null
  let createBotError: unknown = null
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      createBot = await page.request.post(
        withScope(`https://saas.servicegen.local/api/service/services/${createdService.service_id}/chatbot`, scope),
        {
          data: createBotPayload,
          timeout: 60_000,
        },
      )
      createBotError = null
    } catch (error) {
      createBotError = error
      createBot = null
    }
    if (createBot?.ok()) break
    if (createBot && createBot.status() < 500) break
    await page.waitForTimeout(1200 * attempt)
  }
  if (!createBot?.ok()) {
    const body = createBot ? await createBot.text() : String(createBotError || "unknown request failure")
    throw new Error(`create bot failed: ${createBot?.status() ?? "no-status"} ${body}`)
  }
  await createBot.json()

  return createdService.service_id
}

export async function serviceDetails(page: Page, serviceId: string) {
  const scope = await getScope(page)
  const response = await page.request.get(withScope(`https://saas.servicegen.local/api/service/v1/services/${serviceId}`, scope), {
    timeout: 30_000,
  })
  expect(response.ok()).toBeTruthy()
  return (await response.json()) as {
    id: string
    status: string
    service_status?: string
    deployment_status?: string | null
  }
}
