import { waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { buildWidgetEmbedSnippet } from "@/lib/embed/runtime-snippets"

function extractScriptBody(snippet: string): string {
  const match = snippet.match(/<script>\s*([\s\S]*?)\s*<\/script>/i)
  if (!match?.[1]) {
    throw new Error("Snippet does not contain inline script")
  }
  return match[1]
}

function patchShadowRootForTest() {
  const original = Element.prototype.attachShadow
  vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function () {
    return this as unknown as ShadowRoot
  })
  return () => {
    Element.prototype.attachShadow = original
  }
}

describe("embed runtime snippets", () => {
  let restoreShadow: (() => void) | null = null
  let intervalCallback: (() => void | Promise<void>) | null = null

  beforeEach(() => {
    document.body.innerHTML = ""
    vi.restoreAllMocks()
    vi.stubGlobal("fetch", vi.fn())
    intervalCallback = null
    vi.spyOn(window, "setInterval").mockImplementation((fn) => {
      intervalCallback = fn as () => void | Promise<void>
      return 1 as unknown as ReturnType<typeof setInterval>
    })
    restoreShadow = patchShadowRootForTest()
  })

  afterEach(() => {
    restoreShadow?.()
    restoreShadow = null
  })

  it("mounts iframe when public availability allows widget", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          allowed: true,
          reason: "public_allowed",
          hide_widget: false,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    )

    const snippet = buildWidgetEmbedSnippet({
      serviceId: "8ec3ebbc-5046-4fad-8370-f8fac5014f8d",
      tenantId: "3cd153b2-1bbf-478a-9019-cb3de47a2966",
      orgId: "01cc21bb-db5c-46c8-970d-9e4ba8fe2fc0",
      scopeToken: "sgt.real.token",
      botBaseUrl: "https://bot.servicegen.local",
      apiBaseUrl: "https://api.servicegen.local",
      context: "public",
    })

    const scriptBody = extractScriptBody(snippet)
    // Execute the exact generated runtime body.
    // eslint-disable-next-line no-new-func
    const run = new Function(scriptBody)
    run()

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining("https://api.servicegen.local/api/service/v1/embed/availability"),
        { cache: "no-store" },
      )
      const iframe = document.querySelector("iframe")
      expect(iframe?.getAttribute("src")).toContain("https://bot.servicegen.local/embed?")
      expect(iframe?.getAttribute("src")).toContain("service_id=8ec3ebbc-5046-4fad-8370-f8fac5014f8d")
      expect(iframe?.getAttribute("src")).toContain("tenant_id=3cd153b2-1bbf-478a-9019-cb3de47a2966")
      expect(iframe?.getAttribute("src")).toContain("org_id=01cc21bb-db5c-46c8-970d-9e4ba8fe2fc0")
      expect(iframe?.getAttribute("src")).toContain("sg_scope_token=sgt.real.token")
    })
  })

  it("keeps widget hidden when public availability denies access", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          allowed: false,
          reason: "billing_required",
          hide_widget: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    )

    const snippet = buildWidgetEmbedSnippet({
      serviceId: "8ec3ebbc-5046-4fad-8370-f8fac5014f8d",
      tenantId: "3cd153b2-1bbf-478a-9019-cb3de47a2966",
      orgId: "01cc21bb-db5c-46c8-970d-9e4ba8fe2fc0",
      scopeToken: "sgt.real.token",
      botBaseUrl: "https://bot.servicegen.local",
      apiBaseUrl: "https://api.servicegen.local",
      context: "public",
    })

    const scriptBody = extractScriptBody(snippet)
    // eslint-disable-next-line no-new-func
    const run = new Function(scriptBody)
    run()

    await waitFor(() => {
      const iframe = document.querySelector("iframe")
      const hiddenWrap = document.querySelector(".sg-hidden")
      expect(iframe?.getAttribute("src")).toBeNull()
      expect(hiddenWrap).toBeTruthy()
    })
  })

  it("auto-hides an already mounted widget when availability flips on recheck", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            allowed: true,
            reason: "public_allowed",
            hide_widget: false,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            allowed: false,
            reason: "billing_required",
            hide_widget: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      )

    const snippet = buildWidgetEmbedSnippet({
      serviceId: "8ec3ebbc-5046-4fad-8370-f8fac5014f8d",
      tenantId: "3cd153b2-1bbf-478a-9019-cb3de47a2966",
      orgId: "01cc21bb-db5c-46c8-970d-9e4ba8fe2fc0",
      scopeToken: "sgt.real.token",
      botBaseUrl: "https://bot.servicegen.local",
      apiBaseUrl: "https://api.servicegen.local",
      context: "public",
    })

    const scriptBody = extractScriptBody(snippet)
    // eslint-disable-next-line no-new-func
    const run = new Function(scriptBody)
    run()

    await waitFor(() => {
      const iframe = document.querySelector("iframe")
      expect(iframe?.getAttribute("src")).toContain("https://bot.servicegen.local/embed?")
    })

    expect(intervalCallback).toBeTruthy()
    await intervalCallback?.()

    await waitFor(() => {
      const iframe = document.querySelector("iframe")
      const hiddenWrap = document.querySelector(".sg-hidden")
      expect(iframe?.getAttribute("src")).toBeNull()
      expect(hiddenWrap).toBeTruthy()
    })
  })
})
