"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Plus, TrendingUp, Users, Zap, Sparkles, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ROUTES } from "@/shared/routes"

type ServiceItem = {
  id: string
  service_name: string
  description?: string
  department?: string
  channels?: Array<{ type: string }>
  status?: string
}

export default function DashboardHomePage() {
  const [services, setServices] = useState<ServiceItem[]>([])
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

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        if (!serviceScope) return
        const hasScope = Boolean(serviceScope.tenant_id || serviceScope.org_id)
        if (!hasScope) {
          if (!cancelled) setServices([])
          return
        }
        const url = new URL(ROUTES.SERVICE_LIST, window.location.origin)
        if (serviceScope.tenant_id) url.searchParams.set("tenant_id", serviceScope.tenant_id)
        if (serviceScope.org_id) url.searchParams.set("org_id", serviceScope.org_id)
        const res = await fetch(url.toString(), { cache: "no-store" })
        if (!res.ok) return
        const data = (await res.json()) as ServiceItem[]
        if (!cancelled) setServices(data)
      } catch (err) {
        console.error("Failed to load dashboard services", err)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [serviceScope])

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Welcome back!
          </h1>
          <p className="text-muted-foreground mt-1">
            Here&apos;s an overview of your AI services
          </p>
        </div>
        <Link href="/dashboard/services/new">
          <Button className="gap-2">
            <Plus className="w-4 h-4" />
            Create Service
          </Button>
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Services</CardTitle>
            <Sparkles className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{services.length}</div>
            <p className="text-xs text-muted-foreground">Active deployments</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Interactions</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">0</div>
            <p className="text-xs text-muted-foreground">0% from last month</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Response Time</CardTitle>
            <Zap className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">0</div>
            <p className="text-xs text-muted-foreground">0 from last week</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Satisfaction Rate</CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">0</div>
            <p className="text-xs text-muted-foreground">0 from last month</p>
          </CardContent>
        </Card>
      </div>

      {/* Recent Services */}
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-2xl font-semibold">Your Services</h2>
          <Link href="/dashboard/services">
            <Button variant="ghost">View All</Button>
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {services.map((service) => (
            <Card key={service.id} className="hover:shadow-lg transition-shadow">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <CardTitle className="line-clamp-1">{service.service_name}</CardTitle>
                    <CardDescription className="line-clamp-2 mt-1">
                      {service.description || "No description"}
                    </CardDescription>
                  </div>
                  <Badge className="ml-2 bg-green-500/10 text-green-500">
                    {service.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>{service.department || "General"}</span>
                  <span>{service.channels?.length || 0} channels</span>
                </div>

                <div className="flex gap-2">
                  <Link href={`/dashboard/services/${service.id}`} className="flex-1">
                    <Button variant="outline" className="w-full">
                      Details
                    </Button>
                  </Link>
                  <Link href={`/dashboard/services/${service.id}/playground`}>
                    <Button className="gap-2">
                      <Play className="w-4 h-4" />
                      Play
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
          <CardDescription>Common tasks to get you started</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <Link href="/dashboard/services/new">
            <Button variant="outline" className="w-full justify-start gap-2">
              <Plus className="h-4 w-4" />
              Create New Service
            </Button>
          </Link>
          <Link href="/dashboard/users">
            <Button variant="outline" className="w-full justify-start gap-2">
              <Users className="h-4 w-4" />
              Manage Users
            </Button>
          </Link>
          <Link href="/dashboard/organization/general">
            <Button variant="outline" className="w-full justify-start gap-2">
              <Sparkles className="h-4 w-4" />
              Organization Settings
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
