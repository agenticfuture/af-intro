"use client"

import { useEffect, useMemo, useState } from "react"
import { Code2, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getServiceGenApiBaseUrl, getServiceGenBotBaseUrl } from "@/lib/servicegen-config"
import { buildIframeEmbedSnippet, buildReactEmbedSnippet, buildWidgetEmbedSnippet } from "@/lib/embed/runtime-snippets"
import { ROUTES } from "@/shared/routes"

interface ChatbotEmbedProps {
    serviceId: string
    tenantId?: string
    orgId?: string
    mode?: "iframe" | "script"
    context?: "playground" | "public"
}

export function ChatbotEmbed({
    serviceId,
    tenantId,
    orgId,
    mode = "iframe",
    context = "playground",
}: ChatbotEmbedProps) {
    const [widgetLoaded, setWidgetLoaded] = useState(false)
    const [scopeToken, setScopeToken] = useState<string>("")

    const isScopeReady = Boolean(serviceId && tenantId && orgId)

    const accessScope = context === "playground" ? "playground" : "public_embed"

    useEffect(() => {
        let cancelled = false
        ; (async () => {
            if (!isScopeReady) {
                setScopeToken("")
                return
            }
            const qp = new URLSearchParams({
                service_id: serviceId,
                tenant_id: tenantId!,
                org_id: orgId!,
                access_scope: accessScope,
            })
            const res = await fetch(`/api/embed/scope-token?${qp.toString()}`, {
                method: "GET",
                cache: "no-store",
            })
            if (!res.ok) {
                if (!cancelled) setScopeToken("")
                return
            }
            const payload = (await res.json()) as { token?: string }
            if (!cancelled) {
                setScopeToken(typeof payload.token === "string" ? payload.token : "")
            }
        })()
        return () => {
            cancelled = true
        }
    }, [serviceId, tenantId, orgId, accessScope, isScopeReady])

    const contextQuery = useMemo(() => {
        const qp = new URLSearchParams({
            embed: "1",
            context,
            service_id: serviceId,
            tenant_id: tenantId || "",
            org_id: orgId || "",
        })
        if (scopeToken) {
            qp.set("sg_scope_token", scopeToken)
        }
        return qp
    }, [context, serviceId, tenantId, orgId, scopeToken])

    const availabilityQuery = useMemo(() => {
        const qp = new URLSearchParams({
            tenant_id: tenantId || "",
            service_id: serviceId,
            ...(orgId ? { org_id: orgId } : {}),
            access_scope: accessScope,
        })
        return qp
    }, [tenantId, orgId, serviceId, accessScope])

    const chatbotUrl = `${getServiceGenBotBaseUrl()}${ROUTES.BOT_CHAT_PAGE}?${contextQuery.toString()}`
    const availabilityUrl = `${getServiceGenApiBaseUrl()}${ROUTES.SERVICE_EMBED_AVAILABILITY}?${availabilityQuery.toString()}`
    const embedParams = useMemo(
        () => ({
            serviceId,
            tenantId: tenantId || "",
            orgId: orgId || "",
            scopeToken,
            botBaseUrl: getServiceGenBotBaseUrl(),
            apiBaseUrl: getServiceGenApiBaseUrl(),
            context,
        }),
        [serviceId, tenantId, orgId, scopeToken, context]
    )
    const widgetSnippet = useMemo(
        () => (mode === "script" ? buildWidgetEmbedSnippet(embedParams) : ""),
        [embedParams, mode]
    )
    const iframeSnippet = useMemo(
        () => (mode === "script" ? buildIframeEmbedSnippet(embedParams) : ""),
        [embedParams, mode]
    )
    const reactSnippet = useMemo(
        () => (mode === "script" ? buildReactEmbedSnippet(embedParams) : ""),
        [embedParams, mode]
    )

    const checkAvailability = async (): Promise<boolean> => {
        try {
            const res = await fetch(availabilityUrl, { cache: "no-store" })
            if (!res.ok) return false
            const payload = (await res.json()) as { allowed?: boolean; message?: string }
            if (payload.allowed) return true
            if (context === "playground" && payload.message) {
                alert(payload.message)
            }
            return false
        } catch {
            return false
        }
    }

    const loadChatWidget = async () => {
        if (!scopeToken) {
            return
        }
        const allowed = await checkAvailability()
        if (!allowed) {
            return
        }
        const existing = document.getElementById("servicegen-chatbot-widget-frame")
        if (existing) existing.remove()
        const script = document.createElement("script")
        script.id = "servicegen-chatbot-widget-frame"
        script.type = "text/javascript"
        script.text = widgetSnippet.replace("<script>", "").replace("</script>", "")
        document.body.appendChild(script)

        setWidgetLoaded(true)
    }

    const unloadWidget = () => {
        const existing = document.getElementById("servicegen-chatbot-widget-frame")
        if (existing) existing.remove()
        setWidgetLoaded(false)
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    <Code2 className="w-5 h-5" />
                    Load Chatbot
                </CardTitle>
                <CardDescription>
                    {mode === "script"
                        ? "Load as floating iframe widget from bot.servicegen.local/embed"
                        : "Embedded iframe from bot.servicegen.local/embed"}
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
                {mode === "script" ? (
                    <>
                        {!widgetLoaded ? (
                            <Button onClick={loadChatWidget} className="w-full gap-2" disabled={!scopeToken}>
                                <ExternalLink className="w-4 h-4" />
                                Load Chatbot Widget
                            </Button>
                        ) : (
                            <Button onClick={unloadWidget} variant="outline" className="w-full">
                                Unload Chatbot
                            </Button>
                        )}

                        <div className="pt-4 border-t">
                            <p className="text-sm font-medium mb-2">Embed Code:</p>
                            <pre className="p-3 bg-muted rounded-md text-xs overflow-x-auto">
                                <code>{widgetSnippet}</code>
                            </pre>
                        </div>
                    </>
                ) : (
                    <div className="bg-muted rounded-lg overflow-hidden" style={{ height: "600px" }}>
                        <iframe
                            src={chatbotUrl}
                            className="w-full h-full border-0"
                            title="Chatbot Preview"
                            sandbox="allow-scripts allow-same-origin allow-forms"
                            allow="microphone; camera"
                        />
                    </div>
                )}
                {mode === "script" ? (
                    <div className="pt-4 border-t space-y-3">
                        <p className="text-sm font-medium">Equivalent snippets</p>
                        <pre className="p-3 bg-muted rounded-md text-xs overflow-x-auto"><code>{iframeSnippet}</code></pre>
                        <pre className="p-3 bg-muted rounded-md text-xs overflow-x-auto"><code>{reactSnippet}</code></pre>
                    </div>
                ) : (
                    <>
                        {/*
                        Keep snippet rendering disabled in iframe mode. The playground route only needs
                        the live iframe surface; generating the code samples here adds avoidable client
                        work on the slow path.
                        */}
                    </>
                )}
            </CardContent>
        </Card>
    )
}
