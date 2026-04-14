import assert from "node:assert/strict"
import {
  buildIframeEmbedSnippet,
  buildReactEmbedSnippet,
  buildWidgetEmbedSnippet,
} from "../lib/embed/runtime-snippets"

const params = {
  serviceId: "8663c370-da42-4c75-9a49-3b44de4b3489",
  tenantId: "3cd153b2-1bbf-478a-9019-cb3de47a2966",
  orgId: "01cc21bb-db5c-46c8-970d-9e4ba8fe2fc0",
  scopeToken: "sgt.mock.token",
  botBaseUrl: "https://bot.servicegen.local",
  apiBaseUrl: "https://api.servicegen.local",
  context: "public" as const,
}

const widget = buildWidgetEmbedSnippet(params)
const iframe = buildIframeEmbedSnippet(params)
const react = buildReactEmbedSnippet(params)

for (const snippet of [widget, iframe, react]) {
  assert.ok(snippet.includes("sg_scope_token"), "missing sg_scope_token")
  assert.ok(
    snippet.includes("/api/service/v1/embed/availability"),
    "missing availability check"
  )
  assert.ok(snippet.includes("attachShadow"), "missing host-style isolation")
  assert.ok(snippet.includes("window.setInterval(syncVisibility"), "missing runtime availability recheck")
  assert.ok(snippet.includes('wrap.classList.add("sg-hidden")'), "missing hide-widget path")
  assert.ok(snippet.includes('frame.removeAttribute("src")'), "missing iframe unload path")
}

assert.ok(widget.includes('"mode":"floating"'), "widget mode must be floating")
assert.ok(iframe.includes('"mode":"inline"'), "iframe mode must be inline")
assert.ok(react.includes("useEffect"), "react snippet must expose runtime wrapper")

console.log("embed-runtime-contract: ok")
