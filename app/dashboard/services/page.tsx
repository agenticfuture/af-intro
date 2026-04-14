"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Search, Plus, Grid, List, Play, Pencil, MoreVertical } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ROUTES } from "@/shared/routes"

type ServiceItem = {
  id: string
  service_name: string
  description?: string | null
  department?: string | null
  channels?: Array<{ type: string }>
  data_sources?: Array<{ type: string }>
  status?: string
  service_status?: string
  deployment_status?: string | null
  published_versions_count?: number
}

export default function ServicesPage() {
  const [searchQuery, setSearchQuery] = useState("")
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [services, setServices] = useState<ServiceItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [serviceScope, setServiceScope] = useState<{ tenant_id?: string | null; org_id?: string | null } | null>(null)

  useEffect(() => {
    let cancelled = false
    const loadScope = async () => {
      try {
        const res = await fetch("/api/session-context", { cache: "no-store" })
        if (!res.ok) return
        const data = (await res.json()) as { tenant_id?: string | null; org_id?: string | null }
        if (!cancelled) setServiceScope(data)
      } catch (err) {
        console.error("Failed to load session context", err)
      }
    }
    loadScope()
    return () => {
      cancelled = true
    }
  }, [])

  const load = useCallback(async () => {
    try {
      setIsLoading(true)
      if (!serviceScope) {
        setServices([])
        return
      }
      if (!(serviceScope.tenant_id || serviceScope.org_id)) {
        setServices([])
        return
      }
      const url = new URL(ROUTES.SERVICE_LIST, window.location.origin)
      if (serviceScope.tenant_id) url.searchParams.set("tenant_id", serviceScope.tenant_id)
      if (serviceScope.org_id) url.searchParams.set("org_id", serviceScope.org_id)
      const res = await fetch(url.toString(), { cache: "no-store" })
      if (!res.ok) throw new Error("Failed to fetch services")
      const data = (await res.json()) as ServiceItem[]
      setServices(data)
    } catch (err) {
      console.error("Failed to load services", err)
      setServices([])
    } finally {
      setIsLoading(false)
    }
  }, [serviceScope])

  useEffect(() => {
    load()
  }, [load])

  const filteredServices = services.filter(service =>
    service.service_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (service.description || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
    (service.department || "").toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Services</h1>
          <p className="text-muted-foreground mt-1">
            Manage and monitor your AI services
          </p>
        </div>
        <Link href="/dashboard/services/new">
          <Button className="gap-2">
            <Plus className="w-4 h-4" />
            Create Service
          </Button>
        </Link>
      </div>

      {/* Search and Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search services..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex gap-2">
              <Button
                variant={viewMode === "grid" ? "default" : "outline"}
                size="icon"
                onClick={() => setViewMode("grid")}
              >
                <Grid className="w-4 h-4" />
              </Button>
              <Button
                variant={viewMode === "list" ? "default" : "outline"}
                size="icon"
                onClick={() => setViewMode("list")}
              >
                <List className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Services Grid/List */}
      {isLoading ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="text-center space-y-2">
              <h3 className="text-lg font-semibold">Loading services...</h3>
            </div>
          </CardContent>
        </Card>
      ) : filteredServices.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="text-center space-y-2">
              <h3 className="text-lg font-semibold">No services found</h3>
              <p className="text-sm text-muted-foreground">
                Try adjusting your search or create a new service
              </p>
            </div>
          </CardContent>
        </Card>
      ) : viewMode === "grid" ? (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredServices.map((service) => (
            <ServiceCard key={service.id} service={service} onChange={load} />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredServices.map((service) => (
            <ServiceListItem key={service.id} service={service} onChange={load} />
          ))}
        </div>
      )}
    </div>
  )
}

function ServiceActions({ service, onChange }: { service: ServiceItem; onChange: () => void }) {
  const [busy, setBusy] = useState(false)

  const runStatus = async (status: "active" | "inactive" | "archived") => {
    try {
      setBusy(true)
      const res = await fetch(ROUTES.SERVICE_STATUS(service.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ service_status: status }),
      })
      if (!res.ok) throw new Error(`Request failed (${res.status})`)
      onChange()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const runPublishToggle = async () => {
    try {
      setBusy(true)
      const isPublished = (service.deployment_status || "").toLowerCase() === "published"
      const next = isPublished ? "unpublished" : "published"
      const res = await fetch(ROUTES.SERVICE_DEPLOYMENT_STATUS(service.id), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deployment_status: next }),
      })
      if (!res.ok) throw new Error(`Request failed (${res.status})`)
      onChange()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const runRollback = async () => {
    try {
      setBusy(true)
      const versionsRes = await fetch(`/api/service/v1/services/${service.id}/rollback/versions`, { cache: "no-store" })
      if (!versionsRes.ok) throw new Error(`Request failed (${versionsRes.status})`)
      const payload = await versionsRes.json() as { versions?: Array<{ version_id: string; version?: string; published_at?: string }> }
      const versions = Array.isArray(payload.versions) ? payload.versions : []
      if (versions.length === 0) {
        alert("No rollback versions available")
        return
      }
      const listing = versions
        .map((v, index) => `${index + 1}) ${v.version || "v?"} - ${v.published_at || "unknown date"}`)
        .join("\n")
      const selectedRaw = window.prompt(`Select rollback version number:\n${listing}`, "1")
      if (!selectedRaw) return
      const selectedIndex = Number(selectedRaw) - 1
      if (Number.isNaN(selectedIndex) || selectedIndex < 0 || selectedIndex >= versions.length) {
        alert("Invalid selection")
        return
      }
      const selected = versions[selectedIndex]
      if (!window.confirm(`Apply rollback to version ${selected.version || selected.version_id}?`)) return
      const rollbackRes = await fetch(`/api/service/v1/services/${service.id}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version_id: selected.version_id }),
      })
      if (!rollbackRes.ok) throw new Error(`Request failed (${rollbackRes.status})`)
      onChange()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const serviceStatus = (service.service_status || service.status || "draft").toLowerCase()
  const deploymentStatus = (service.deployment_status || "draft").toLowerCase()
  const showPublishToggle = serviceStatus === "active"

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={ROUTES.DASHBOARD_SERVICE_DETAILS(service.id)}>
        <Button variant="outline" size="sm">View Details</Button>
      </Link>
      <Link href={ROUTES.DASHBOARD_SERVICE_PLAYGROUND(service.id)}>
        <Button size="sm" className="gap-2">
          <Play className="w-4 h-4" />
          Playground
        </Button>
      </Link>
      <Link href={ROUTES.DASHBOARD_SERVICE_MODIFY(service.id)}>
        <Button size="sm" variant="outline" className="gap-1">
          <Pencil className="h-3.5 w-3.5" />
          Modify
        </Button>
      </Link>
      <Badge variant="outline">deployment: {deploymentStatus}</Badge>
      {showPublishToggle && (
        <Button size="sm" variant="outline" disabled={busy} onClick={runPublishToggle}>
          {deploymentStatus === "published" ? "Unpublish" : "Publish"}
        </Button>
      )}
      {(service.published_versions_count || 0) > 0 && (
        <Button size="sm" variant="outline" disabled={busy} onClick={runRollback}>
          Rollback
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="outline" className="h-8 w-8" disabled={busy} aria-label="Service status actions">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => runStatus("active")}>Active</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => runStatus("inactive")}>Inactive</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => runStatus("archived")}>Archive</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function ServiceCard({ service, onChange }: { service: ServiceItem; onChange: () => void }) {
  const status = (service.service_status || service.status || "draft").toLowerCase()
  return (
    <Card className="hover:shadow-lg transition-shadow">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <CardTitle className="line-clamp-1">{service.service_name}</CardTitle>
            <CardDescription className="line-clamp-2 mt-1">
              {service.description || "No description"}
            </CardDescription>
          </div>
          <Badge variant="secondary" className="ml-2">
            {status}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{service.department || "General"}</span>
          <span>{service.channels?.length || 0} channels</span>
        </div>

        <ServiceActions service={service} onChange={onChange} />
      </CardContent>
    </Card>
  )
}

function ServiceListItem({ service, onChange }: { service: ServiceItem; onChange: () => void }) {
  const status = (service.service_status || service.status || "draft").toLowerCase()
  return (
    <Card>
      <CardContent className="p-6">
        <div className="flex items-center gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h3 className="font-semibold text-lg">{service.service_name}</h3>
              <Badge variant="secondary">{status}</Badge>
            </div>
            <p className="text-sm text-muted-foreground mb-2">
              {service.description || "No description"}
            </p>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <span>{service.department || "General"}</span>
              <span>•</span>
              <span>{service.channels?.length || 0} channels</span>
              <span>•</span>
              <span>{service.data_sources?.length || 0} data sources</span>
            </div>
          </div>

          <div className="flex gap-2" />
        </div>
        <div className="mt-4"><ServiceActions service={service} onChange={onChange} /></div>
      </CardContent>
    </Card>
  )
}
