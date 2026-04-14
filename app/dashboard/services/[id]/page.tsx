import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeft, Pencil, Play } from "lucide-react"
import { cookies, headers } from "next/headers"

import { auth } from "@/lib/auth"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ServiceStatusActions } from "@/components/service-status-actions"
import { ServiceDeploymentActions } from "@/components/service-deployment-actions"
import { buildIframeEmbedSnippet, buildReactEmbedSnippet, buildWidgetEmbedSnippet } from "@/lib/embed/runtime-snippets"
import { getServiceGenApiBaseUrl, getServiceGenBotBaseUrl } from "@/lib/servicegen-config"
import { signScopeToken } from "@/lib/embed/scope-token"
import { ROUTES } from "@/shared/routes"

async function getService(serviceId: string) {
    try {
        const requestHeaders = await headers()
        const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host")
        if (!host) return null
        const proto = requestHeaders.get("x-forwarded-proto") || "https"
        const cookieHeader = (await cookies()).toString()
        const response = await fetch(`${proto}://${host}${ROUTES.SERVICE_DETAILS(serviceId)}`, {
            cache: "no-store",
            headers: {
                cookie: cookieHeader,
            },
        })
        if (!response.ok) return null
        return await response.json()
    } catch {
        console.error("Failed to fetch service from configured API base URL")
        return null
    }
}

export default async function ServiceDetails({
    params,
    searchParams,
}: {
    params: Promise<{ id: string }>
    searchParams?: Promise<{ playground_blocked?: string }>
}) {
    const session = await auth()
    const { id: serviceId } = await params

    if (!session?.user) {
        redirect("/login")
    }

    const service = await getService(serviceId)
    const query = (await searchParams) || {}

    if (!service) {
        redirect(ROUTES.DASHBOARD_SERVICES)
    }

    const tenantId = service.tenant_id || session.user.tenant_id || ""
    const orgId = service.org_id || session.user.org_id || ""
    let publicScopeToken = ""
    if (tenantId && orgId && service.id) {
        try {
            publicScopeToken = signScopeToken(
                {
                    tenant_id: String(tenantId),
                    org_id: String(orgId),
                    service_id: String(service.id),
                    access_scope: "public_embed",
                },
                Number.parseInt(process.env.SERVICEGEN_EMBED_PUBLIC_TTL_SECONDS || "", 10) || 60 * 60 * 24 * 7
            )
        } catch {
            publicScopeToken = ""
        }
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center gap-4">
                <Link href={ROUTES.DASHBOARD_SERVICES}>
                    <Button variant="ghost" size="icon">
                        <ArrowLeft className="h-4 w-4" />
                    </Button>
                </Link>
                <div className="flex-1">
                    <div className="flex items-center gap-2">
                        <h1 className="text-3xl font-bold tracking-tight">{service.service_name}</h1>
                        <Badge variant="secondary">{String(service.service_status || service.status || "draft").toLowerCase()}</Badge>
                        <Badge variant="outline">deployment: {String(service.deployment_status || "draft").toLowerCase()}</Badge>
                    </div>
                    <p className="text-muted-foreground mt-1">{service.department}</p>
                </div>
                <Link href={ROUTES.DASHBOARD_SERVICE_PLAYGROUND(serviceId)}>
                    <Button className="gap-2">
                        <Play className="h-4 w-4" />
                        Playground
                    </Button>
                </Link>
                <Link href={ROUTES.DASHBOARD_SERVICE_MODIFY(serviceId)}>
                    <Button variant="outline" size="icon">
                        <Pencil className="h-4 w-4" />
                    </Button>
                </Link>
            </div>

            {/* Service Details */}
            {query.playground_blocked === "1" && (
                <Card className="border-amber-500/40">
                    <CardContent className="py-4 text-sm text-amber-700">
                        Playground is unavailable for this service until deployment reaches sandboxed, published, unpublished, or rolled_back state.
                    </CardContent>
                </Card>
            )}
            <div className="grid gap-6 md:grid-cols-2">
                <Card>
                    <CardHeader>
                        <CardTitle>About This Service</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div>
                            <h4 className="text-sm font-medium text-muted-foreground mb-1">Description</h4>
                            <p className="text-sm">{service.description || "No description provided"}</p>
                        </div>
                        <div>
                            <h4 className="text-sm font-medium text-muted-foreground mb-1">Bot Name</h4>
                            <p className="text-sm font-medium">{service.bot_name}</p>
                        </div>
                        <div>
                            <h4 className="text-sm font-medium text-muted-foreground mb-1">System Prompt</h4>
                            <p className="text-sm text-muted-foreground line-clamp-3 italic">
                                {service.prompt || "No system prompt configured"}
                            </p>
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Configuration</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div>
                            <h4 className="text-sm font-medium text-muted-foreground mb-2">Channels</h4>
                            <div className="flex flex-wrap gap-2">
                                {service.channels?.map((channel: any, idx: number) => (
                                    <Badge key={idx} variant="outline">{channel.type}</Badge>
                                )) || <p className="text-sm text-muted-foreground">No channels configured</p>}
                            </div>
                        </div>
                        <div>
                            <h4 className="text-sm font-medium text-muted-foreground mb-2">Data Sources</h4>
                            <div className="flex flex-wrap gap-2">
                                {service.data_sources?.map((source: any, idx: number) => (
                                    <Badge key={idx} variant="outline">{source.type}</Badge>
                                )) || <p className="text-sm text-muted-foreground">No data sources configured</p>}
                            </div>
                        </div>
                        <div>
                            <h4 className="text-sm font-medium text-muted-foreground mb-2">Assigned Agents</h4>
                            <p className="text-sm">{service.agent_ids?.length || 0} agents</p>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Embed Code */}
            <Card>
                <CardHeader>
                    <CardTitle>Embed Code</CardTitle>
                    <CardDescription>Copy/paste self-contained embed code (billing-aware, signed scope).</CardDescription>
                </CardHeader>
                <CardContent>
                    {(() => {
                        const params = {
                            serviceId: String(service.id),
                            tenantId: String(tenantId),
                            orgId: String(orgId),
                            scopeToken: publicScopeToken,
                            botBaseUrl: getServiceGenBotBaseUrl(),
                            apiBaseUrl: getServiceGenApiBaseUrl(),
                            context: "public" as const,
                        }
                        const widget = buildWidgetEmbedSnippet(params)
                        const iframe = buildIframeEmbedSnippet(params)
                        const react = buildReactEmbedSnippet(params)
                        return (
                            <div className="space-y-4">
                                <div>
                                    <p className="text-xs font-semibold mb-2">Widget</p>
                                    <pre className="bg-muted p-4 rounded-lg overflow-x-auto text-xs"><code>{widget}</code></pre>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold mb-2">Inline Iframe Mode</p>
                                    <pre className="bg-muted p-4 rounded-lg overflow-x-auto text-xs"><code>{iframe}</code></pre>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold mb-2">React Wrapper</p>
                                    <pre className="bg-muted p-4 rounded-lg overflow-x-auto text-xs"><code>{react}</code></pre>
                                </div>
                            </div>
                        )
                    })()}
                </CardContent>
            </Card>

            <Card>
                <CardHeader>
                    <CardTitle>Lifecycle Actions</CardTitle>
                    <CardDescription>Manage service publication status.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                    <ServiceStatusActions serviceId={serviceId} />
                    <ServiceDeploymentActions
                        serviceId={serviceId}
                        serviceStatus={String(service.service_status || service.status || "draft").toLowerCase()}
                        deploymentStatus={String(service.deployment_status || "draft").toLowerCase()}
                        publishedVersionsCount={Number(service.published_versions_count || 0)}
                    />
                </CardContent>
            </Card>
        </div>
    )
}
