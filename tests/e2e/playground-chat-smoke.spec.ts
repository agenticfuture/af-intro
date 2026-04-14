import path from "node:path"

import { expect, test } from "@playwright/test"

import { ARTIFACT_TTL_3_DAYS_MS, getFreshArtifact } from "../e2e_legacy/helpers/artifacts"

const AUTH_STATE_PATH = path.resolve(__dirname, "..", "e2e_legacy", ".auth", "servicegen-user.json")

type ScopedArtifact = {
  service_id: string
  tenant_id: string
  org_id: string
}

test.use({ storageState: AUTH_STATE_PATH })

async function loadScopedServiceArtifact(): Promise<ScopedArtifact> {
  const artifact = await getFreshArtifact<ScopedArtifact>("create_service_iframe_chat_scope_v1", ARTIFACT_TTL_3_DAYS_MS)
  if (!artifact?.service_id) {
    throw new Error("Missing scoped service artifact for playground smoke test")
  }
  return artifact
}

test.describe("playground chat smoke", () => {
  test.setTimeout(420_000)

  test("playground iframe renders bot and returns one assistant reply", async ({ page }) => {
    const scoped = await loadScopedServiceArtifact()
    const userText = `Playground smoke ${Date.now()}`
    const playgroundUrl = `https://saas.servicegen.local/dashboard/services/${scoped.service_id}/playground`

    console.log("[playground-smoke] step=goto_playground")
    await page.goto(playgroundUrl, {
      waitUntil: "domcontentloaded",
      timeout: 300_000,
    })

    console.log("[playground-smoke] step=wait_heading")
    await expect(page.getByRole("heading", { name: "Playground" })).toBeVisible({ timeout: 60_000 })

    const embeddedIframe = page.locator('iframe[title="Chatbot Preview"]').first()
    console.log("[playground-smoke] step=wait_iframe")
    await expect(embeddedIframe).toBeVisible({ timeout: 90_000 })
    await expect(embeddedIframe).toHaveAttribute("src", new RegExp(`service_id=${scoped.service_id}`), {
      timeout: 30_000,
    })

    const frame = page.frameLocator('iframe[title="Chatbot Preview"]')
    const input = frame.getByTestId("multimodal-input")
    console.log("[playground-smoke] step=wait_input")
    await expect(input).toBeVisible({ timeout: 180_000 })
    await input.click()
    await input.fill("")
    await input.type(userText, { delay: 10 })
    await expect(input).toHaveValue(userText, { timeout: 30_000 })

    const sendButton = frame.getByTestId("send-button")
    await expect(sendButton).toBeEnabled({ timeout: 30_000 })
    const chatRequestPromise = page.waitForRequest(
      (req) => req.url().includes("/api/chat") && req.method() === "POST",
      { timeout: 30_000 },
    )
    console.log("[playground-smoke] step=send")
    await sendButton.click()
    await chatRequestPromise

    const userMessage = frame.getByTestId("message-user").last()
    console.log("[playground-smoke] step=wait_user_message")
    await expect(userMessage).toBeVisible({ timeout: 60_000 })
    await expect(userMessage).toContainText(userText, { timeout: 30_000 })

    const assistantMessage = frame.getByTestId("message-assistant").last()
    console.log("[playground-smoke] step=wait_assistant_message")
    await expect(assistantMessage).toBeVisible({ timeout: 60_000 })
    await expect(assistantMessage).not.toContainText(/^$/, { timeout: 30_000 })
  })
})
