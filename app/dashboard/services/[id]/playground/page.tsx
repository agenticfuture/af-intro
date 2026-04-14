"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Maximize2, Minimize2, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ChatbotEmbed } from "@/components/chatbot-embed"
import { ROUTES } from "@/shared/routes"

type ServiceContext = {
    id: string
    tenant_id?: string
    org_id?: string
    deployment_status?: string | null
}

function isScopedContextReady(ctx: ServiceContext | null): ctx is ServiceContext & {
    tenant_id: string
    org_id: string
} {
    return Boolean(ctx?.tenant_id && ctx?.org_id)
}

export default function PlaygroundPage() {
    const params = useParams()
    const router = useRouter()
    const serviceId = params.id as string
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [serviceCtx, setServiceCtx] = useState<ServiceContext | null>(null)
    const isContextReady = isScopedContextReady(serviceCtx)

    const handleReload = () => {
        window.location.reload()
    }

    useEffect(() => {
        let cancelled = false
        const loadContext = async () => {
            try {
                const res = await fetch(ROUTES.SERVICE_DETAILS(serviceId), { cache: "no-store" })
                if (res.status === 403 || res.status === 404) {
                    router.replace("/dashboard/services")
                    return
                }
                const data = res.ok ? await res.json() : { id: serviceId }
                const deploymentStatus = String(data?.deployment_status || "").toLowerCase()
                const canUsePlayground = ["sandboxed", "published", "unpublished", "rolled_back"].includes(deploymentStatus)
                if (!canUsePlayground) {
                    router.replace(`/dashboard/services/${serviceId}?playground_blocked=1`)
                    return
                }
                if (!cancelled) {
                    if (data?.tenant_id && data?.org_id) {
                        setServiceCtx(data)
                        return
                    }
                    const sessionRes = await fetch("/api/session-context", { cache: "no-store" })
                    if (sessionRes.ok) {
                        const session = await sessionRes.json()
                        if (!session?.tenant_id || !session?.org_id) {
                            router.replace("/dashboard/services")
                            return
                        }
                        setServiceCtx({
                            ...data,
                            tenant_id: data?.tenant_id || session?.tenant_id,
                            org_id: data?.org_id || session?.org_id,
                        })
                        return
                    }
                    setServiceCtx(data)
                }
            } catch (err) {
                console.error("Failed to load service context for playground", err)
            }
        }
        loadContext()
        return () => {
            cancelled = true
        }
    }, [serviceId])

    return (
        <div className={isFullscreen ? "fixed inset-0 bg-background z-50 p-6" : "space-y-6"}>
            {/* Header */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                    {!isFullscreen && (
                        <Link href={`/dashboard/services/${serviceId}`}>
                            <Button variant="ghost" size="icon">
                                <ArrowLeft className="w-4 h-4" />
                            </Button>
                        </Link>
                    )}
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">Playground</h1>
                        <p className="text-muted-foreground mt-1">
                            Test and interact with your chatbot in real-time
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" onClick={handleReload} title="Reload chatbot">
                        <RefreshCw className="w-4 h-4" />
                    </Button>
                    <Button
                        variant="outline"
                        size="icon"
                        onClick={() => setIsFullscreen(!isFullscreen)}
                        title={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                    >
                        {isFullscreen ? (
                            <Minimize2 className="w-4 h-4" />
                        ) : (
                            <Maximize2 className="w-4 h-4" />
                        )}
                    </Button>
                </div>
            </div>

            <div className="space-y-4">
                <div className="rounded-xl border bg-card p-4">
                    <div className="mb-2">
                        <h2 className="text-lg font-semibold">Live Chatbot</h2>
                        <p className="text-sm text-muted-foreground">
                            Embedded via iframe from bot.servicegen.local/embed
                        </p>
                    </div>
                    <ScopedEmbedPanel ready={isContextReady}>
                        <ChatbotEmbed
                            serviceId={serviceId}
                            tenantId={serviceCtx?.tenant_id}
                            orgId={serviceCtx?.org_id}
                            mode="iframe"
                            context="playground"
                        />
                    </ScopedEmbedPanel>
                </div>

                {!isFullscreen && (
                    <div className="rounded-xl border bg-card p-4">
                        <h3 className="mb-3 text-base font-semibold">Testing Tips</h3>
                        <TestingTips serviceId={serviceId} />
                    </div>
                )}
            </div>

            {/*
            Keep the richer iframe/script tabbed playground structure available for future restore.
            The current route stays intentionally narrow so the bot iframe can load within a realistic
            dev-runtime budget.
            */}
        </div>
    )
}

function ScopedEmbedPanel({
    ready,
    children,
}: {
    ready: boolean
    children: React.ReactNode
}) {
    if (ready) {
        return <>{children}</>
    }

    return (
        <div className="flex h-[600px] items-center justify-center rounded-lg border border-dashed border-border bg-muted/30">
            <div className="space-y-2 text-center">
                <p className="text-sm font-medium text-foreground">Preparing chatbot scope</p>
                <p className="text-sm text-muted-foreground">
                    Loading tenant, organization, and embed access context.
                </p>
            </div>
        </div>
    )
}

function TestingTips({ serviceId }: { serviceId: string }) {
    return (
        <>
            <div>
                <h4 className="font-medium mb-2">Test Scenarios</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Ask common customer questions</span>
                    </li>
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Test complex multi-turn conversations</span>
                    </li>
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Try edge cases and unexpected inputs</span>
                    </li>
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Verify knowledge base integration</span>
                    </li>
                </ul>
            </div>

            <div>
                <h4 className="font-medium mb-2">Monitor</h4>
                <ul className="space-y-2 text-sm text-muted-foreground">
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Response accuracy and relevance</span>
                    </li>
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Response time and latency</span>
                    </li>
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Conversation flow quality</span>
                    </li>
                    <li className="flex items-start">
                        <span className="mr-2">•</span>
                        <span>Error handling behavior</span>
                    </li>
                </ul>
            </div>

            <div className="pt-4 border-t">
                <Button variant="outline" className="w-full" asChild>
                    <Link href={`/dashboard/services/${serviceId}/success`}>
                        View All Embed Options
                    </Link>
                </Button>
            </div>
        </>
    )
}
