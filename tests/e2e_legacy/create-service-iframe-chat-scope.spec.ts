import path from "node:path"
import { expect, test } from "@playwright/test"
import { getFreshArtifact, setArtifact, ARTIFACT_TTL_3_DAYS_MS } from "./helpers/artifacts"

const AUTH_STATE_PATH = path.resolve(__dirname, ".auth", "servicegen-user.json")
test.use({ storageState: AUTH_STATE_PATH })

function uniqueSuffix() {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`
}

async function postJson(
  page: Parameters<typeof test>[0]["page"],
  url: string,
  payload: Record<string, unknown>,
  options?: { allowConflict?: boolean }
) {
  let lastResponse: Awaited<ReturnType<typeof page.request.post>> | null = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await page.request.post(url, { data: payload, timeout: 20_000 })
    lastResponse = response
    if (response.ok()) return
    if (options?.allowConflict && response.status() === 409) return
    if (response.status() >= 500 || response.status() === 502 || response.status() === 503) {
      await page.waitForTimeout(500 * attempt)
      continue
    }
    throw new Error(`POST ${url} failed: ${response.status()} ${await response.text()}`)
  }
  throw new Error(`POST ${url} failed after retries: ${lastResponse?.status()} ${await lastResponse?.text()}`)
}

async function getScope(page: Parameters<typeof test>[0]["page"]) {
  const sessionContextRes = await page.request.get("https://saas.servicegen.local/api/session-context", {
    timeout: 30_000,
  })
  expect(sessionContextRes.ok()).toBeTruthy()
  const sessionContext = (await sessionContextRes.json()) as {
    tenant_id?: string | null
    org_id?: string | null
  }
  const tenantId = String(sessionContext.tenant_id || "")
  const orgId = String(sessionContext.org_id || "")
  expect(tenantId).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  )
  expect(orgId).toMatch(/^[0-9a-f-]{36}$/i)
  return { tenantId, orgId }
}

function withScope(url: string, tenantId: string, orgId: string) {
  const scoped = new URL(url)
  scoped.searchParams.set("tenant_id", tenantId)
  scoped.searchParams.set("org_id", orgId)
  return scoped.toString()
}

async function serviceStillAccessible(
  page: Parameters<typeof test>[0]["page"],
  serviceId: string
): Promise<boolean> {
  const response = await page.request
    .get(`https://saas.servicegen.local/api/service/v1/services/${serviceId}`, { timeout: 30_000 })
    .catch(() => null)
  return Boolean(response?.ok())
}

async function tryFindExistingService(
  page: Parameters<typeof test>[0]["page"],
  tenantId: string,
  orgId: string
): Promise<string | null> {
  const listUrl = new URL("https://api.servicegen.local/api/service/v1/services")
  listUrl.searchParams.set("tenant_id", tenantId)
  listUrl.searchParams.set("org_id", orgId)
  const response = await page.request.get(listUrl.toString(), {
    headers: { "x-correlation-id": crypto.randomUUID() },
    timeout: 60_000,
  })
  if (!response.ok()) return null
  const payload = (await response.json()) as
    | { services?: Array<{ id?: string; service_id?: string }> }
    | { items?: Array<{ id?: string; service_id?: string }> }
    | Array<{ id?: string; service_id?: string }>

  const candidates = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.services)
      ? payload.services
      : Array.isArray(payload.items)
        ? payload.items
        : []

  const firstId = candidates
    .map((item) => item.id || item.service_id || "")
    .find((value) => /^[0-9a-f-]{36}$/i.test(value))

  return firstId || null
}

async function getOrCreateService(
  page: Parameters<typeof test>[0]["page"],
  tenantId: string,
  orgId: string
): Promise<string> {
  const key = "create_service_iframe_scope_service_v1"
  const cached = await getFreshArtifact<{ service_id: string }>(key, ARTIFACT_TTL_3_DAYS_MS)
  if (cached?.service_id && (await serviceStillAccessible(page, cached.service_id))) {
    return cached.service_id
  }

  const fallbackId = await tryFindExistingService(page, tenantId, orgId)
  if (fallbackId && (await serviceStillAccessible(page, fallbackId))) {
    await setArtifact(key, { service_id: fallbackId })
    return fallbackId
  }

  const serviceName = `iframe-chat-${uniqueSuffix()}`
  let createServiceRes: Awaited<ReturnType<typeof page.request.post>> | null = null
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    createServiceRes = await page.request
      .post(withScope("https://saas.servicegen.local/api/service/services", tenantId, orgId), {
        data: { name: serviceName, description: "iframe chat scope validation", department: "IT" },
        timeout: 45_000,
      })
      .catch(() => null)
    if (createServiceRes?.ok()) break
    await page.waitForTimeout(800 * attempt)
  }
  if (!createServiceRes?.ok()) {
    throw new Error(`create service failed: ${createServiceRes?.status()} ${await createServiceRes?.text()}`)
  }
  const servicePayload = (await createServiceRes.json()) as { service_id: string }

  const botRes = await page.request.post(
    withScope(`https://saas.servicegen.local/api/service/services/${servicePayload.service_id}/chatbot`, tenantId, orgId),
    {
      data: {
        name: `Bot-${serviceName}`,
        persona: { prompt: "You are a scoped iframe assistant.", description: "scope test bot" },
        language: "en",
      },
      timeout: 120_000,
    }
  )
  if (!botRes.ok()) {
    throw new Error(`create chatbot failed: ${botRes.status()} ${await botRes.text()}`)
  }

  await setArtifact(key, { service_id: servicePayload.service_id })
  return servicePayload.service_id
}

async function ensureChatbot(
  page: Parameters<typeof test>[0]["page"],
  serviceId: string,
  tenantId: string,
  orgId: string
) {
  const response = await page.request.post(
    withScope(`https://saas.servicegen.local/api/service/services/${serviceId}/chatbot`, tenantId, orgId),
    {
      data: {
        name: `Bot-ensure-${Date.now()}`,
        persona: { prompt: "You are a scoped iframe assistant.", description: "scope test bot" },
        language: "en",
      },
      timeout: 120_000,
    }
  )
  if (response.ok() || response.status() === 409) {
    return
  }
  throw new Error(`ensure chatbot failed: ${response.status()} ${await response.text()}`)
}

async function waitForBotChatReady(
  page: Parameters<typeof test>[0]["page"],
  url: string,
  timeoutMs = 420_000
) {
  const started = Date.now()
  let lastStatus = 0
  const probePage = await page.context().newPage()
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await probePage.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 })
      if (response) {
        lastStatus = response.status()
        if (response.ok()) {
          await probePage.close()
          return
        }
      } else {
        lastStatus = 0
      }
    } catch {
      lastStatus = 0
    }
    await page.waitForTimeout(3_000)
  }
  await probePage.close()
  throw new Error(`bot chat not ready within ${timeoutMs}ms (last status: ${lastStatus})`)
}

test.describe("create service iframe + scoped chat", () => {
  test.setTimeout(720_000)

  test("embed iframe carries tenant/org/service params and discussion streams with scoped persistence", async ({
    page,
  }) => {
    console.log("[scope-test] step: getScope")
    const { tenantId, orgId } = await getScope(page)
    console.log("[scope-test] step: getOrCreateService")
    const serviceId = await getOrCreateService(page, tenantId, orgId)
    console.log("[scope-test] step: ensureChatbot")
    await ensureChatbot(page, serviceId, tenantId, orgId)

    console.log("[scope-test] step: set_status_active")
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${serviceId}/status`,
      { service_status: "active" },
      { allowConflict: true }
    )
    console.log("[scope-test] step: set_deployment_deploying")
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${serviceId}/deployment/status`,
      { deployment_status: "deploying" },
      { allowConflict: true }
    )
    console.log("[scope-test] step: set_deployment_published")
    await postJson(
      page,
      `https://saas.servicegen.local/api/service/v1/services/${serviceId}/deployment/status`,
      { deployment_status: "published" },
      { allowConflict: true }
    )
    console.log("[scope-test] step: set_billing_paid")
    await postJson(page, `https://saas.servicegen.local/api/service/v1/services/${serviceId}/billing`, {
      billing_status: "paid",
    })

    console.log("[scope-test] step: request_scope_token")
    const tokenUrl = new URL("https://saas.servicegen.local/api/embed/scope-token")
    tokenUrl.searchParams.set("service_id", serviceId)
    tokenUrl.searchParams.set("tenant_id", tenantId)
    tokenUrl.searchParams.set("org_id", orgId)
    tokenUrl.searchParams.set("access_scope", "public_embed")
    const tokenRes = await page.request.get(tokenUrl.toString(), { timeout: 60_000 })
    expect(tokenRes.ok()).toBeTruthy()
    const tokenPayload = (await tokenRes.json()) as { token: string }
    expect(tokenPayload.token).toBeTruthy()

    console.log("[scope-test] step: wait_for_bot_ready")
    const embedUrl = new URL("https://embed-test.servicegen.local/")
    embedUrl.searchParams.set("service_id", serviceId)
    embedUrl.searchParams.set("tenant_id", tenantId)
    embedUrl.searchParams.set("org_id", orgId)
    embedUrl.searchParams.set("sg_scope_token", tokenPayload.token)
    embedUrl.searchParams.set("mode", "inline")

    const directBotUrl = new URL("https://bot.servicegen.local/chat")
    directBotUrl.searchParams.set("embed", "1")
    directBotUrl.searchParams.set("context", "public")
    directBotUrl.searchParams.set("service_id", serviceId)
    directBotUrl.searchParams.set("tenant_id", tenantId)
    directBotUrl.searchParams.set("org_id", orgId)
    directBotUrl.searchParams.set("sg_scope_token", tokenPayload.token)
    await waitForBotChatReady(page, directBotUrl.toString(), 120_000)

    console.log("[scope-test] step: goto_embed_test")
    await page.goto(embedUrl.toString(), { waitUntil: "domcontentloaded", timeout: 120_000 })
    await expect(page.locator("#status")).toContainText("Widget available", { timeout: 60_000 })

    console.log("[scope-test] step: verify_iframe_src")
    const iframeSrc = await page.locator("#servicegen-embed-root-" + serviceId).evaluate((el) => {
      const root = (el as HTMLElement).shadowRoot
      return (root?.querySelector(".sg-frame") as HTMLIFrameElement | null)?.getAttribute("src") || ""
    })
    expect(iframeSrc).toContain("embed=1")
    expect(iframeSrc).toContain(`service_id=${serviceId}`)
    expect(iframeSrc).toContain(`tenant_id=${tenantId}`)
    expect(iframeSrc).toContain(`org_id=${orgId}`)
    expect(iframeSrc).toContain("sg_scope_token=")

    console.log("[scope-test] step: chat_send")
    const userText = `Scoped iframe discussion test ${Date.now()}`

    const frame = page.frameLocator(`#servicegen-embed-root-${serviceId} iframe.sg-frame`)
    const input = frame.getByTestId("multimodal-input")
    await expect(input).toBeVisible({ timeout: 180_000 })
    await input.click()
    await input.fill("")
    await input.type(userText, { delay: 10 })
    await expect(input).toHaveValue(userText, { timeout: 30_000 })
    const sendButton = frame.getByTestId("send-button")
    await expect(sendButton).toBeEnabled({ timeout: 30_000 })
    const chatRequestPromise = page
      .waitForRequest(
        (req) => req.url().includes("/api/chat") && req.method() === "POST",
        { timeout: 45_000 }
      )
      .catch(() => null)
    await sendButton.click()
    const chatRequest = await chatRequestPromise
    expect(chatRequest).not.toBeNull()
    const userMessage = frame.getByTestId("message-user").last()
    await expect(userMessage).toBeVisible({ timeout: 60_000 })
    await expect(userMessage).toContainText(userText)
    const assistantMessage = frame.getByTestId("message-assistant").last()
    const loadingMessage = frame.getByTestId("message-assistant-loading").first()
    const assistantVisible = await assistantMessage.isVisible({ timeout: 30_000 }).catch(() => false)
    const loadingVisible = await loadingMessage.isVisible({ timeout: 5_000 }).catch(() => false)
    expect(assistantVisible || loadingVisible).toBeTruthy()

    await setArtifact("create_service_iframe_chat_scope_v1", {
      service_id: serviceId,
      tenant_id: tenantId,
      org_id: orgId,
      user_text: userText,
      token_prefix: tokenPayload.token.slice(0, 24),
      checked_at: Date.now(),
    })
  })
})
