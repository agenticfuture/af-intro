"use client"

import { useEffect, useMemo, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import {
  type AnalyticsPresetServiceCandidate,
  buildTenantAwareSuggestedPresets,
  clearPinnedAnalyticsServiceId,
  loadPinnedAnalyticsServiceId,
  loadSavedAnalyticsPresets,
  persistPinnedAnalyticsServiceId,
  persistSavedAnalyticsPreset,
  removeSavedAnalyticsPreset,
  type SavedAnalyticsPreset,
} from "@/components/dashboard/analytics-saved-presets"
import { ROUTES } from "@/shared/routes"

type SessionContext = {
  authenticated: boolean
  tenant_id: string | null
  org_id: string | null
}

type AnalyticsActivity = {
  scope: {
    tenant_id: string | null
    org_id: string | null
    service_id?: string | null
  }
  filters: {
    category?: string | null
    on_date?: string | null
    only_failures: boolean
    limit: number
  }
  items: Array<{
    activity_id: string
    service_id: string | null
    service_name: string | null
    category: string
    status: string
    severity: string
    summary: string
    detail: string | null
    created_at: string | null
  }>
}

function formatTimestamp(value: string | null): string {
  if (!value) return "No activity yet"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Invalid timestamp"
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date)
}

function getServiceIdFromPresetPath(path: string): string | null {
  const [, rawQuery] = path.split("?", 2)
  if (!rawQuery) return null
  return new URLSearchParams(rawQuery).get("service_id")
}

export function AnalyticsActivityView() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [payload, setPayload] = useState<AnalyticsActivity | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shareState, setShareState] = useState<string>("")
  const [savedPresets, setSavedPresets] = useState<SavedAnalyticsPreset[]>([])
  const [pinnedServiceId, setPinnedServiceId] = useState<string | null>(null)
  const [presetName, setPresetName] = useState("")
  const [presetState, setPresetState] = useState("")
  const [loading, setLoading] = useState(true)

  const requestQuery = useMemo(() => {
    const query = new URLSearchParams()
    const serviceId = searchParams.get("service_id")
    const category = searchParams.get("activity")
    const onDate = searchParams.get("on_date")
    const onlyFailures = searchParams.get("only_failures")
    const limit = searchParams.get("limit") || "50"
    if (serviceId) query.set("service_id", serviceId)
    if (category && category !== "all") query.set("category", category)
    if (onDate) query.set("on_date", onDate)
    if (onlyFailures === "1" || onlyFailures === "true") query.set("only_failures", "true")
    query.set("limit", limit)
    return query
  }, [searchParams])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      try {
        const sessionResponse = await fetch("/api/session-context", { cache: "no-store" })
        if (!sessionResponse.ok) throw new Error("Failed to resolve session context")
        const session = (await sessionResponse.json()) as SessionContext
        if (!session.authenticated || !session.tenant_id) throw new Error("Authenticated tenant scope is required")

        const query = new URLSearchParams(requestQuery)
        query.set("tenant_id", session.tenant_id)
        if (session.org_id) query.set("org_id", session.org_id)

        const response = await fetch(`${ROUTES.ANALYTICS_ACTIVITY}?${query.toString()}`, { cache: "no-store" })
        if (!response.ok) throw new Error(await response.text())
        const json = (await response.json()) as AnalyticsActivity
        if (!cancelled) setPayload(json)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load activity")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [requestQuery])

  useEffect(() => {
    setSavedPresets(loadSavedAnalyticsPresets())
    setPinnedServiceId(loadPinnedAnalyticsServiceId())
  }, [])

  const backUrl = useMemo(() => {
    const query = searchParams.toString()
    return query ? `${ROUTES.DASHBOARD_ANALYTICS}?${query}` : ROUTES.DASHBOARD_ANALYTICS
  }, [searchParams])
  const currentViewPath = useMemo(() => {
    const query = searchParams.toString()
    return query ? `${pathname}?${query}` : pathname
  }, [pathname, searchParams])
  const serviceOptions = useMemo<AnalyticsPresetServiceCandidate[]>(() => {
    const seen = new Map<string, AnalyticsPresetServiceCandidate>()
    for (const item of payload?.items ?? []) {
      if (!item.service_id || !item.service_name) continue
      const current = seen.get(item.service_id) ?? {
        id: item.service_id,
        name: item.service_name,
        failedJobs: 0,
        conversations: 0,
        messages: 0,
        lastActivityAt: item.created_at,
      }
      if (item.category === "job" && item.severity === "error") {
        current.failedJobs = (current.failedJobs ?? 0) + 1
      }
      if (item.category === "conversation") {
        current.conversations = (current.conversations ?? 0) + 1
      }
      current.lastActivityAt = current.lastActivityAt && item.created_at
        ? current.lastActivityAt > item.created_at
          ? current.lastActivityAt
          : item.created_at
        : current.lastActivityAt ?? item.created_at
      seen.set(item.service_id, current)
    }
    return Array.from(seen.values())
  }, [payload])
  const suggestedPresets = useMemo(
    () => buildTenantAwareSuggestedPresets(serviceOptions, pinnedServiceId),
    [pinnedServiceId, serviceOptions],
  )
  const pinnedServiceName = useMemo(
    () => serviceOptions.find((item) => item.id === pinnedServiceId)?.name ?? null,
    [pinnedServiceId, serviceOptions],
  )

  function updateQuery(nextValues: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(nextValues)) {
      if (value === null || value === "") next.delete(key)
      else next.set(key, value)
    }
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  async function copyShareLink() {
    try {
      if (typeof window === "undefined" || !window.navigator?.clipboard) {
        throw new Error("Clipboard unavailable")
      }
      await window.navigator.clipboard.writeText(window.location.href)
      setShareState("Share link copied")
      window.setTimeout(() => setShareState(""), 2000)
    } catch {
      setShareState("Unable to copy link")
      window.setTimeout(() => setShareState(""), 2500)
    }
  }

  function saveCurrentPreset() {
    const name = presetName.trim()
    if (!name) {
      setPresetState("Enter a preset name first")
      window.setTimeout(() => setPresetState(""), 2000)
      return
    }
    setSavedPresets(persistSavedAnalyticsPreset(name, currentViewPath))
    setPresetName("")
    setPresetState("Saved current activity view")
    window.setTimeout(() => setPresetState(""), 2000)
  }

  function deletePreset(id: string) {
    setSavedPresets(removeSavedAnalyticsPreset(id))
    setPresetState("Removed saved preset")
    window.setTimeout(() => setPresetState(""), 2000)
  }

  function pinServiceAsDefault(serviceId: string) {
    const next = persistPinnedAnalyticsServiceId(serviceId)
    setPinnedServiceId(next)
    setPresetState("Pinned service for analytics shortcuts")
    window.setTimeout(() => setPresetState(""), 2000)
  }

  function clearPinnedService() {
    clearPinnedAnalyticsServiceId()
    setPinnedServiceId(null)
    setPresetState("Cleared pinned analytics service")
    window.setTimeout(() => setPresetState(""), 2000)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Activity Detail</h1>
          <p className="text-sm text-muted-foreground">A deeper view of filtered deployment, job, and conversation events.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => void copyShareLink()}>
            Copy Share Link
          </Button>
          <Button asChild variant="outline">
            <a href={backUrl}>Back To Analytics</a>
          </Button>
        </div>
      </div>
      {shareState ? <div className="text-sm text-muted-foreground">{shareState}</div> : null}

      <Card>
        <CardHeader>
          <CardTitle>Saved Views</CardTitle>
          <CardDescription>Keep reusable investigation views without leaving the analytics workspace.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <div className="text-sm font-medium">Suggested Views</div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>Pinned default:</span>
              <Badge variant="outline">{pinnedServiceName ?? "Auto"}</Badge>
              {pinnedServiceId ? (
                <Button onClick={clearPinnedService} size="sm" type="button" variant="ghost">
                  Clear Pin
                </Button>
              ) : null}
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              {suggestedPresets.map((preset) => {
                const presetServiceId = getServiceIdFromPresetPath(preset.path)
                const isPinnedPreset = Boolean(pinnedServiceId && presetServiceId === pinnedServiceId)
                return (
                  <a
                    key={preset.id}
                    className="rounded-lg border p-3 transition-colors hover:bg-muted/40"
                    href={preset.path}
                    title={preset.description}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="font-medium">{preset.name}</div>
                        {isPinnedPreset ? <Badge variant="default">Pinned Default</Badge> : null}
                      </div>
                      <Button size="sm" tabIndex={-1} type="button" variant="secondary">
                        Open
                      </Button>
                    </div>
                    <div className="mt-2 text-sm text-muted-foreground">{preset.description}</div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {preset.tags.map((tag) => (
                        <Badge key={tag} variant="outline">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </a>
                )
              })}
            </div>
          </div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <input
              className="h-10 rounded-md border bg-transparent px-3 text-sm outline-none"
              onChange={(event) => setPresetName(event.target.value)}
              placeholder="Name this activity view"
              value={presetName}
            />
            <Button onClick={saveCurrentPreset} type="button" variant="outline">
              Save Current View
            </Button>
            {presetState ? <span className="text-sm text-muted-foreground">{presetState}</span> : null}
          </div>
          {savedPresets.length ? (
            <div className="flex flex-wrap gap-2">
              {savedPresets.map((preset) => (
                <div key={preset.id} className="flex items-center gap-2 rounded-md border px-3 py-2">
                  <button
                    className="text-sm font-medium hover:underline"
                    onClick={() => router.push(preset.path)}
                    type="button"
                  >
                    {preset.name}
                  </button>
                  <span className="text-xs text-muted-foreground">{formatTimestamp(preset.createdAt)}</span>
                  <Button onClick={() => deletePreset(preset.id)} size="sm" type="button" variant="ghost">
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No saved analytics views yet.
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Current Filters</CardTitle>
          <CardDescription>The view below follows the query state shared from analytics.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                updateQuery({
                  activity: "job",
                  only_failures: "1",
                })
              }
            >
              Failed Jobs
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                updateQuery({
                  activity: "deployment",
                  only_failures: null,
                })
              }
            >
              Deployments
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                updateQuery({
                  activity: "conversation",
                  only_failures: null,
                })
              }
            >
              Conversations
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                updateQuery({
                  activity: null,
                  only_failures: null,
                  on_date: null,
                  trend: null,
                })
              }
            >
              Reset Activity Filters
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Depth</span>
            <select
              className="rounded-md border bg-transparent px-3 py-2 outline-none"
              value={searchParams.get("limit") || "50"}
              onChange={(event) => updateQuery({ limit: event.target.value })}
            >
              <option value="25">25 rows</option>
              <option value="50">50 rows</option>
              <option value="100">100 rows</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
          <Badge variant="outline">Category: {payload?.filters.category || "all"}</Badge>
          <Badge variant="outline">On Date: {payload?.filters.on_date || "all days"}</Badge>
          <Badge variant="outline">Failures Only: {payload?.filters.only_failures ? "yes" : "no"}</Badge>
          <Badge variant="outline">Limit: {payload?.filters.limit ?? 50}</Badge>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle>Activity unavailable</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-destructive">{error}</CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Activity Feed</CardTitle>
          <CardDescription>{loading ? "Loading activity..." : `${payload?.items.length ?? 0} matching events`}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {payload?.items.length ? (
            payload.items.map((item) => (
              <div key={item.activity_id} className="rounded-lg border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="font-medium">{item.summary}</div>
                      <Badge variant={item.severity === "error" ? "destructive" : item.severity === "warning" ? "secondary" : "outline"}>
                        {item.status.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      <span>{(item.service_name || "Tenant scope").trim()} · {item.category.replace(/_/g, " ")}</span>
                      {item.service_id && pinnedServiceId === item.service_id ? <Badge variant="default">Pinned</Badge> : null}
                    </div>
                    {item.detail ? <div className="text-muted-foreground">{item.detail}</div> : null}
                    {item.service_id ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button asChild size="sm" variant="outline">
                          <a href={ROUTES.DASHBOARD_SERVICE_DETAILS(item.service_id)}>Open Service</a>
                        </Button>
                        <Button onClick={() => item.service_id && pinServiceAsDefault(item.service_id)} size="sm" type="button" variant="outline">
                          Pin As Default
                        </Button>
                        {item.category !== "job" ? (
                          <Button asChild size="sm" variant="outline">
                            <a href={ROUTES.DASHBOARD_SERVICE_PLAYGROUND(item.service_id)}>Open Playground</a>
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  <div className="text-right text-xs text-muted-foreground">{formatTimestamp(item.created_at)}</div>
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-dashed p-4 text-muted-foreground">
              {loading ? "Loading activity feed..." : "No matching activity items for the current filters."}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
