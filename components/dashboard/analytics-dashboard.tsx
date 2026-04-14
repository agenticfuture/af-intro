"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertCircle, BarChart3, Bot, RefreshCcw, Wrench, type LucideIcon } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  type AnalyticsPresetServiceCandidate,
  buildTenantAwareSuggestedPresets,
  clearPinnedAnalyticsServiceId,
  loadSavedAnalyticsPresets,
  loadPinnedAnalyticsServiceId,
  persistSavedAnalyticsPreset,
  persistPinnedAnalyticsServiceId,
  removeSavedAnalyticsPreset,
  type SavedAnalyticsPreset,
} from "@/components/dashboard/analytics-saved-presets"
import { ROUTES } from "@/shared/routes"

type StatusCount = {
  status: string
  count: number
}

type TimeBucketPoint = {
  bucket: string
  count: number
}

type AnalyticsOverview = {
  scope: {
    tenant_id: string | null
    org_id: string | null
    service_id?: string | null
  }
  summary: {
    total_services: number
    active_services: number
    published_deployments: number
    failed_deployments: number
    total_jobs: number
    failed_jobs: number
    total_conversations: number
    total_messages: number
  }
  breakdowns: {
    service_statuses: StatusCount[]
    deployment_statuses: StatusCount[]
    job_statuses: StatusCount[]
  }
  recent_activity: {
    last_deployment_at: string | null
    last_job_at: string | null
    last_conversation_at: string | null
  }
  sources: {
    core: { available: boolean; reason: string | null }
    chatbot: { available: boolean; reason: string | null }
  }
}

type AnalyticsTimeseries = {
  scope: {
    tenant_id: string | null
    org_id: string | null
    service_id?: string | null
  }
  days: number
  series: {
    conversations: TimeBucketPoint[]
    messages: TimeBucketPoint[]
    jobs: TimeBucketPoint[]
    deployments: TimeBucketPoint[]
  }
  sources: {
    core: { available: boolean; reason: string | null }
    chatbot: { available: boolean; reason: string | null }
  }
}

type AnalyticsServiceList = {
  scope: {
    tenant_id: string | null
    org_id: string | null
    service_id?: string | null
  }
  items: Array<{
    service_id: string
    name: string
    service_status: string
    deployment_status: string | null
    conversations: number
    messages: number
    failed_jobs: number
    last_activity_at: string | null
  }>
  sources: {
    core: { available: boolean; reason: string | null }
    chatbot: { available: boolean; reason: string | null }
  }
}

type AnalyticsSourceList = {
  scope: {
    tenant_id: string | null
    org_id: string | null
    service_id?: string | null
  }
  summary: {
    total_sources: number
    services_with_sources: number
    queued_ingestion_jobs: number
    failed_ingestion_jobs: number
  }
  source_types: StatusCount[]
  ingestion_statuses: StatusCount[]
  items: Array<{
    source_id: string
    service_id: string
    service_name: string
    source_type: string
    value: string
    last_job_status: string | null
    failure_count: number
    last_processed_at: string | null
  }>
  recent_failures: Array<{
    job_id: string
    service_id: string
    service_name: string
    source_type: string
    error: string | null
    created_at: string | null
  }>
  sources: {
    core: { available: boolean; reason: string | null }
    chatbot: { available: boolean; reason: string | null }
  }
}

type AnalyticsActivity = {
  scope: {
    tenant_id: string | null
    org_id: string | null
    service_id?: string | null
  }
  filters: {
    category: string | null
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
  sources: {
    core: { available: boolean; reason: string | null }
    chatbot: { available: boolean; reason: string | null }
  }
}

type SessionContext = {
  authenticated: boolean
  tenant_id: string | null
  org_id: string | null
}

type ExportDataset = "full_bundle" | "overview_summary" | "timeseries" | "services" | "service_health" | "sources" | "recent_failures"
type ActivityCategory = "all" | "deployment" | "job" | "conversation"

type SummaryKey = keyof AnalyticsOverview["summary"]

const KPI_CONFIG: Array<{ key: SummaryKey; label: string; accent: string; icon: LucideIcon }> = [
  { key: "total_services", label: "Total Services", accent: "Platform footprint", icon: Wrench },
  { key: "active_services", label: "Active Services", accent: "Currently running", icon: Wrench },
  { key: "published_deployments", label: "Published Bots", accent: "Live to end users", icon: Bot },
  { key: "failed_deployments", label: "Failed Deployments", accent: "Needs attention", icon: AlertCircle },
  { key: "total_jobs", label: "Jobs Processed", accent: "Ingestion and execution", icon: BarChart3 },
  { key: "failed_jobs", label: "Failed Jobs", accent: "Operational signal", icon: AlertCircle },
  { key: "total_conversations", label: "Conversations", accent: "Chatbot usage", icon: Bot },
  { key: "total_messages", label: "Messages", accent: "Customer interaction volume", icon: Bot },
]

const DAY_OPTIONS = [7, 14, 30, 90] as const
const EXPORT_DATASET_OPTIONS: Array<{ value: ExportDataset; label: string }> = [
  { value: "full_bundle", label: "Full Bundle (JSON)" },
  { value: "overview_summary", label: "Overview Summary" },
  { value: "timeseries", label: "Timeseries" },
  { value: "services", label: "Services" },
  { value: "service_health", label: "Service Health CSV/JSON" },
  { value: "sources", label: "Sources" },
  { value: "recent_failures", label: "Recent Failures CSV/JSON" },
]
const ACTIVITY_CATEGORIES: Array<{ value: ActivityCategory; label: string }> = [
  { value: "all", label: "All activity" },
  { value: "deployment", label: "Deployments" },
  { value: "job", label: "Jobs" },
  { value: "conversation", label: "Conversations" },
]

function normalizeDays(value: string | null): number {
  const parsed = Number(value)
  return DAY_OPTIONS.includes(parsed as (typeof DAY_OPTIONS)[number]) ? parsed : 14
}

function normalizeBoolean(value: string | null): boolean {
  return value === "1" || value === "true"
}

function formatTimestamp(value: string | null): string {
  if (!value) return "No activity yet"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "Invalid timestamp"
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date)
}

function formatBucketLabel(value: string): string {
  const date = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date)
}

function StatusList({ title, description, items }: { title: string; description: string; items: StatusCount[] }) {
  const total = items.reduce((sum, item) => sum + item.count, 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {items.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No data yet.</div>
        ) : (
          items.map((item) => {
            const ratio = total > 0 ? Math.round((item.count / total) * 100) : 0
            return (
              <div key={item.status} className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium capitalize">{item.status.replace(/_/g, " ")}</span>
                  <span className="text-muted-foreground">{item.count} ({ratio}%)</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(ratio, item.count > 0 ? 8 : 0)}%` }} />
                </div>
              </div>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

function TrendChart({
  title,
  description,
  points,
  onSelectPoint,
  selectedBucket,
}: {
  title: string
  description: string
  points: TimeBucketPoint[]
  onSelectPoint?: (bucket: string) => void
  selectedBucket?: string | null
}) {
  const max = points.reduce((current, point) => Math.max(current, point.count), 0)
  const total = points.reduce((sum, point) => sum + point.count, 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-3xl font-semibold tracking-tight">{total}</div>
        {points.length === 0 ? (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No trend data yet.</div>
        ) : (
          <div className="flex h-48 items-end gap-2 rounded-xl border bg-muted/20 p-4">
            {points.map((point) => {
              const height = max > 0 ? Math.max(8, Math.round((point.count / max) * 100)) : 8
              return (
                <button
                  key={point.bucket}
                  className="flex min-w-0 flex-1 flex-col items-center gap-2"
                  onClick={() => onSelectPoint?.(point.bucket)}
                  type="button"
                >
                  <div className="text-[11px] text-muted-foreground">{point.count}</div>
                  <div className="flex w-full flex-1 items-end">
                    <div
                      className={`w-full rounded-t-md ${selectedBucket === point.bucket ? "bg-primary" : "bg-primary/85"}`}
                      style={{ height: `${height}%` }}
                    />
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">{formatBucketLabel(point.bucket)}</div>
                </button>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ServiceStatusBadge({ value }: { value: string }) {
  const variant =
    value === "active" ? "default" : value === "draft" ? "secondary" : value === "archived" ? "destructive" : "outline"
  return <Badge variant={variant}>{value.replace(/_/g, " ")}</Badge>
}

function ActivityActionLinks({ item }: { item: AnalyticsActivity["items"][number] }) {
  if (!item.service_id) return null

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <Button asChild size="sm" variant="outline">
        <a href={ROUTES.DASHBOARD_SERVICE_DETAILS(item.service_id)}>Open Service</a>
      </Button>
      {item.category !== "job" ? (
        <Button asChild size="sm" variant="outline">
          <a href={ROUTES.DASHBOARD_SERVICE_PLAYGROUND(item.service_id)}>Open Playground</a>
        </Button>
      ) : null}
    </div>
  )
}

function buildExportUrl(
  session: SessionContext | null,
  format: "json" | "csv",
  dataset: ExportDataset,
  days: number,
  serviceId: string | null,
  serviceStatus: string | null,
  deploymentStatus: string | null,
  sourceType: string | null,
  ingestionStatus: string | null,
) {
  if (!session?.tenant_id) return null
  const search = new URLSearchParams({
    tenant_id: session.tenant_id,
    format,
    dataset,
    days: String(days),
    limit: "20",
  })
  if (session.org_id) search.set("org_id", session.org_id)
  if (serviceId) search.set("service_id", serviceId)
  if (serviceStatus) search.set("service_status", serviceStatus)
  if (deploymentStatus) search.set("deployment_status", deploymentStatus)
  if (sourceType) search.set("source_type", sourceType)
  if (ingestionStatus) search.set("ingestion_status", ingestionStatus)
  return `${ROUTES.ANALYTICS_EXPORT}?${search.toString()}`
}

function buildActivityViewUrl(
  serviceId: string | null,
  serviceStatus: string | null,
  deploymentStatus: string | null,
  sourceType: string | null,
  ingestionStatus: string | null,
  category: ActivityCategory,
  onlyFailures: boolean,
  trendBucket: string | null,
  trendSeries: string | null,
  days: number,
) {
  const search = new URLSearchParams()
  if (serviceId) search.set("service_id", serviceId)
  if (serviceStatus) search.set("service_status", serviceStatus)
  if (deploymentStatus) search.set("deployment_status", deploymentStatus)
  if (sourceType) search.set("source_type", sourceType)
  if (ingestionStatus) search.set("ingestion_status", ingestionStatus)
  if (category !== "all") search.set("activity", category)
  if (onlyFailures) search.set("only_failures", "1")
  if (trendBucket) search.set("on_date", trendBucket)
  if (trendSeries) search.set("trend", trendSeries)
  if (days !== 14) search.set("days", String(days))
  const query = search.toString()
  return query ? `${ROUTES.DASHBOARD_ANALYTICS_ACTIVITY}?${query}` : ROUTES.DASHBOARD_ANALYTICS_ACTIVITY
}

function getServiceIdFromPresetPath(path: string): string | null {
  const [, rawQuery] = path.split("?", 2)
  if (!rawQuery) return null
  return new URLSearchParams(rawQuery).get("service_id")
}

export function AnalyticsDashboard() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null)
  const [timeseries, setTimeseries] = useState<AnalyticsTimeseries | null>(null)
  const [serviceAnalytics, setServiceAnalytics] = useState<AnalyticsServiceList | null>(null)
  const [sourceAnalytics, setSourceAnalytics] = useState<AnalyticsSourceList | null>(null)
  const [activityAnalytics, setActivityAnalytics] = useState<AnalyticsActivity | null>(null)
  const [sessionContext, setSessionContext] = useState<SessionContext | null>(null)
  const [selectedDays, setSelectedDays] = useState<number>(() => normalizeDays(searchParams.get("days")))
  const [selectedServiceId, setSelectedServiceId] = useState<string>(() => searchParams.get("service_id") ?? "")
  const [selectedServiceStatus, setSelectedServiceStatus] = useState<string>(() => searchParams.get("service_status") ?? "")
  const [selectedDeploymentStatus, setSelectedDeploymentStatus] = useState<string>(() => searchParams.get("deployment_status") ?? "")
  const [selectedSourceType, setSelectedSourceType] = useState<string>(() => searchParams.get("source_type") ?? "")
  const [selectedIngestionStatus, setSelectedIngestionStatus] = useState<string>(() => searchParams.get("ingestion_status") ?? "")
  const [selectedTrendBucket, setSelectedTrendBucket] = useState<string>(() => searchParams.get("on_date") ?? "")
  const [selectedTrendSeries, setSelectedTrendSeries] = useState<string>(() => searchParams.get("trend") ?? "")
  const [selectedExportDataset, setSelectedExportDataset] = useState<ExportDataset>(
    () => (searchParams.get("dataset") as ExportDataset | null) ?? "services",
  )
  const [selectedActivityCategory, setSelectedActivityCategory] = useState<ActivityCategory>(
    () => (searchParams.get("activity") as ActivityCategory | null) ?? "all",
  )
  const [activityFailuresOnly, setActivityFailuresOnly] = useState<boolean>(() => normalizeBoolean(searchParams.get("only_failures")))
  const [savedPresets, setSavedPresets] = useState<SavedAnalyticsPreset[]>([])
  const [pinnedServiceId, setPinnedServiceId] = useState<string | null>(null)
  const [presetName, setPresetName] = useState("")
  const [presetState, setPresetState] = useState("")
  const [shareState, setShareState] = useState<string>("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSelectedDays(normalizeDays(searchParams.get("days")))
    setSelectedServiceId(searchParams.get("service_id") ?? "")
    setSelectedServiceStatus(searchParams.get("service_status") ?? "")
    setSelectedDeploymentStatus(searchParams.get("deployment_status") ?? "")
    setSelectedSourceType(searchParams.get("source_type") ?? "")
    setSelectedIngestionStatus(searchParams.get("ingestion_status") ?? "")
    setSelectedTrendBucket(searchParams.get("on_date") ?? "")
    setSelectedTrendSeries(searchParams.get("trend") ?? "")
    setSelectedExportDataset((searchParams.get("dataset") as ExportDataset | null) ?? "services")
    setSelectedActivityCategory((searchParams.get("activity") as ActivityCategory | null) ?? "all")
    setActivityFailuresOnly(normalizeBoolean(searchParams.get("only_failures")))
  }, [searchParams])

  useEffect(() => {
    setSavedPresets(loadSavedAnalyticsPresets())
    setPinnedServiceId(loadPinnedAnalyticsServiceId())
  }, [])

  useEffect(() => {
    const next = new URLSearchParams()
    if (selectedDays !== 14) next.set("days", String(selectedDays))
    if (selectedServiceId) next.set("service_id", selectedServiceId)
    if (selectedServiceStatus) next.set("service_status", selectedServiceStatus)
    if (selectedDeploymentStatus) next.set("deployment_status", selectedDeploymentStatus)
    if (selectedSourceType) next.set("source_type", selectedSourceType)
    if (selectedIngestionStatus) next.set("ingestion_status", selectedIngestionStatus)
    if (selectedTrendBucket) next.set("on_date", selectedTrendBucket)
    if (selectedTrendSeries) next.set("trend", selectedTrendSeries)
    if (selectedExportDataset !== "services") next.set("dataset", selectedExportDataset)
    if (selectedActivityCategory !== "all") next.set("activity", selectedActivityCategory)
    if (activityFailuresOnly) next.set("only_failures", "1")
    const query = next.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }, [
    activityFailuresOnly,
    pathname,
    router,
    selectedActivityCategory,
    selectedDays,
    selectedDeploymentStatus,
    selectedExportDataset,
    selectedIngestionStatus,
    selectedServiceId,
    selectedServiceStatus,
    selectedSourceType,
    selectedTrendBucket,
    selectedTrendSeries,
  ])

  const loadAnalytics = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const sessionResponse = await fetch("/api/session-context", { cache: "no-store" })
      if (!sessionResponse.ok) throw new Error("Failed to resolve session context")
      const session = (await sessionResponse.json()) as SessionContext
      setSessionContext(session)
      if (!session.authenticated || !session.tenant_id) {
        throw new Error("Authenticated tenant scope is required for analytics")
      }

      const search = new URLSearchParams({ tenant_id: session.tenant_id, days: String(selectedDays) })
      if (session.org_id) search.set("org_id", session.org_id)
      if (selectedServiceId) search.set("service_id", selectedServiceId)
      if (selectedServiceStatus) search.set("service_status", selectedServiceStatus)
      if (selectedDeploymentStatus) search.set("deployment_status", selectedDeploymentStatus)
      if (selectedSourceType) search.set("source_type", selectedSourceType)
      if (selectedIngestionStatus) search.set("ingestion_status", selectedIngestionStatus)
      const activitySearch = new URLSearchParams({ tenant_id: session.tenant_id, limit: "8" })
      if (session.org_id) activitySearch.set("org_id", session.org_id)
      if (selectedServiceId) activitySearch.set("service_id", selectedServiceId)
      if (selectedActivityCategory !== "all") activitySearch.set("category", selectedActivityCategory)
      if (selectedTrendBucket) activitySearch.set("on_date", selectedTrendBucket)
      if (activityFailuresOnly) activitySearch.set("only_failures", "true")

      const [overviewResponse, timeseriesResponse, servicesResponse, sourcesResponse, activityResponse] = await Promise.all([
        fetch(`${ROUTES.ANALYTICS_OVERVIEW}?${search.toString()}`, { cache: "no-store" }),
        fetch(`${ROUTES.ANALYTICS_TIMESERIES}?${search.toString()}`, { cache: "no-store" }),
        fetch(`${ROUTES.ANALYTICS_SERVICES}?${search.toString()}&limit=50`, { cache: "no-store" }),
        fetch(`${ROUTES.ANALYTICS_SOURCES}?${search.toString()}&limit=12`, { cache: "no-store" }),
        fetch(`${ROUTES.ANALYTICS_ACTIVITY}?${activitySearch.toString()}`, { cache: "no-store" }),
      ])

      if (!overviewResponse.ok) {
        const body = await overviewResponse.text()
        throw new Error(body || "Failed to load analytics overview")
      }
      if (!timeseriesResponse.ok) {
        const body = await timeseriesResponse.text()
        throw new Error(body || "Failed to load analytics timeseries")
      }
      if (!servicesResponse.ok) {
        const body = await servicesResponse.text()
        throw new Error(body || "Failed to load service analytics")
      }
      if (!sourcesResponse.ok) {
        const body = await sourcesResponse.text()
        throw new Error(body || "Failed to load source analytics")
      }
      if (!activityResponse.ok) {
        const body = await activityResponse.text()
        throw new Error(body || "Failed to load activity analytics")
      }

      const overviewPayload = (await overviewResponse.json()) as AnalyticsOverview
      const timeseriesPayload = (await timeseriesResponse.json()) as AnalyticsTimeseries
      const servicesPayload = (await servicesResponse.json()) as AnalyticsServiceList
      const sourcesPayload = (await sourcesResponse.json()) as AnalyticsSourceList
      const activityPayload = (await activityResponse.json()) as AnalyticsActivity
      setOverview(overviewPayload)
      setTimeseries(timeseriesPayload)
      setServiceAnalytics(servicesPayload)
      setSourceAnalytics(sourcesPayload)
      setActivityAnalytics(activityPayload)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analytics")
      setOverview(null)
      setTimeseries(null)
      setServiceAnalytics(null)
      setSourceAnalytics(null)
      setActivityAnalytics(null)
    } finally {
      setLoading(false)
    }
  }, [
    activityFailuresOnly,
    selectedActivityCategory,
    selectedDays,
    selectedDeploymentStatus,
    selectedIngestionStatus,
    selectedServiceId,
    selectedServiceStatus,
    selectedSourceType,
    selectedTrendBucket,
  ])

  useEffect(() => {
    void loadAnalytics()
  }, [loadAnalytics])

  const sourceSummary = useMemo(() => {
    if (!overview) return "Waiting for analytics sources"
    if (overview.sources.chatbot.available) return "Core platform and chatbot usage are both included"
    return `Core platform metrics are live. Chatbot usage is pending: ${overview.sources.chatbot.reason ?? "not configured"}`
  }, [overview])

  const jsonExportUrl = useMemo(
    () =>
      buildExportUrl(
        sessionContext,
        "json",
        selectedExportDataset,
        selectedDays,
        selectedServiceId || null,
        selectedServiceStatus || null,
        selectedDeploymentStatus || null,
        selectedSourceType || null,
        selectedIngestionStatus || null,
      ),
    [
      selectedDays,
      selectedDeploymentStatus,
      selectedExportDataset,
      selectedIngestionStatus,
      selectedServiceId,
      selectedServiceStatus,
      selectedSourceType,
      sessionContext,
    ],
  )
  const csvExportUrl = useMemo(
    () =>
      selectedExportDataset === "full_bundle"
        ? null
        : buildExportUrl(
            sessionContext,
            "csv",
            selectedExportDataset,
            selectedDays,
            selectedServiceId || null,
            selectedServiceStatus || null,
            selectedDeploymentStatus || null,
            selectedSourceType || null,
            selectedIngestionStatus || null,
          ),
    [
      selectedDays,
      selectedDeploymentStatus,
      selectedExportDataset,
      selectedIngestionStatus,
      selectedServiceId,
      selectedServiceStatus,
      selectedSourceType,
      sessionContext,
    ],
  )
  const serviceFilterOptions = useMemo(
    () =>
      serviceAnalytics?.items.map((item) => ({
        id: item.service_id,
        name: item.name,
      })) ?? [],
    [serviceAnalytics],
  )
  const presetServiceCandidates = useMemo<AnalyticsPresetServiceCandidate[]>(
    () =>
      serviceAnalytics?.items.map((item) => ({
        id: item.service_id,
        name: item.name,
        failedJobs: item.failed_jobs,
        conversations: item.conversations,
        messages: item.messages,
        serviceStatus: item.service_status,
        deploymentStatus: item.deployment_status,
        lastActivityAt: item.last_activity_at,
      })) ?? [],
    [serviceAnalytics],
  )
  const suggestedPresets = useMemo(
    () => buildTenantAwareSuggestedPresets(presetServiceCandidates, pinnedServiceId),
    [pinnedServiceId, presetServiceCandidates],
  )
  const pinnedServiceName = useMemo(
    () => presetServiceCandidates.find((item) => item.id === pinnedServiceId)?.name ?? null,
    [pinnedServiceId, presetServiceCandidates],
  )
  const serviceStatusOptions = useMemo(
    () => overview?.breakdowns.service_statuses.map((item) => item.status) ?? [],
    [overview],
  )
  const deploymentStatusOptions = useMemo(
    () => overview?.breakdowns.deployment_statuses.map((item) => item.status) ?? [],
    [overview],
  )
  const sourceTypeOptions = useMemo(
    () => sourceAnalytics?.source_types.map((item) => item.status) ?? [],
    [sourceAnalytics],
  )
  const ingestionStatusOptions = useMemo(
    () => sourceAnalytics?.ingestion_statuses.map((item) => item.status) ?? [],
    [sourceAnalytics],
  )
  const activityViewUrl = useMemo(
    () =>
      buildActivityViewUrl(
        selectedServiceId || null,
        selectedServiceStatus || null,
        selectedDeploymentStatus || null,
        selectedSourceType || null,
        selectedIngestionStatus || null,
        selectedActivityCategory,
        activityFailuresOnly,
        selectedTrendBucket || null,
        selectedTrendSeries || null,
        selectedDays,
      ),
    [
      activityFailuresOnly,
      selectedActivityCategory,
      selectedDays,
      selectedDeploymentStatus,
      selectedIngestionStatus,
      selectedServiceId,
      selectedServiceStatus,
      selectedSourceType,
      selectedTrendBucket,
      selectedTrendSeries,
    ],
  )
  const currentViewPath = useMemo(() => {
    const query = searchParams.toString()
    return query ? `${pathname}?${query}` : pathname
  }, [pathname, searchParams])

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
    setPresetState("Saved current analytics view")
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
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Analytics</h1>
          <p className="text-sm text-muted-foreground">{sourceSummary}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Days</span>
            <select
              className="bg-transparent outline-none"
              value={selectedDays}
              onChange={(event) => setSelectedDays(Number(event.target.value))}
            >
              {DAY_OPTIONS.map((days) => (
                <option key={days} value={days}>
                  Last {days}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Service</span>
            <select
              className="max-w-44 bg-transparent outline-none"
              value={selectedServiceId}
              onChange={(event) => setSelectedServiceId(event.target.value)}
            >
              <option value="">All services</option>
              {serviceFilterOptions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {selectedServiceId ? (
            <Button onClick={() => pinServiceAsDefault(selectedServiceId)} type="button" variant="outline">
              Pin Service As Default
            </Button>
          ) : null}
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Svc Status</span>
            <select
              className="max-w-40 bg-transparent outline-none"
              value={selectedServiceStatus}
              onChange={(event) => setSelectedServiceStatus(event.target.value)}
            >
              <option value="">All</option>
              {serviceStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {status.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Deploy</span>
            <select
              className="max-w-40 bg-transparent outline-none"
              value={selectedDeploymentStatus}
              onChange={(event) => setSelectedDeploymentStatus(event.target.value)}
            >
              <option value="">All</option>
              {deploymentStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {status.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Source</span>
            <select
              className="max-w-40 bg-transparent outline-none"
              value={selectedSourceType}
              onChange={(event) => setSelectedSourceType(event.target.value)}
            >
              <option value="">All</option>
              {sourceTypeOptions.map((status) => (
                <option key={status} value={status}>
                  {status.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Ingestion</span>
            <select
              className="max-w-40 bg-transparent outline-none"
              value={selectedIngestionStatus}
              onChange={(event) => setSelectedIngestionStatus(event.target.value)}
            >
              <option value="">All</option>
              {ingestionStatusOptions.map((status) => (
                <option key={status} value={status}>
                  {status.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Export</span>
            <select
              className="max-w-48 bg-transparent outline-none"
              value={selectedExportDataset}
              onChange={(event) => setSelectedExportDataset(event.target.value as ExportDataset)}
            >
              {EXPORT_DATASET_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <span className="text-muted-foreground">Activity</span>
            <select
              className="max-w-40 bg-transparent outline-none"
              value={selectedActivityCategory}
              onChange={(event) => setSelectedActivityCategory(event.target.value as ActivityCategory)}
            >
              {ACTIVITY_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
            <input
              checked={activityFailuresOnly}
              onChange={(event) => setActivityFailuresOnly(event.target.checked)}
              type="checkbox"
            />
            <span className="text-muted-foreground">Failures only</span>
          </label>
          {jsonExportUrl ? (
            <Button asChild variant="outline">
              <a href={jsonExportUrl}>Export JSON</a>
            </Button>
          ) : null}
          {csvExportUrl ? (
            <Button asChild variant="outline">
              <a href={csvExportUrl}>Export CSV</a>
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => void copyShareLink()}>
            Copy Share Link
          </Button>
          <Button variant="outline" onClick={() => void loadAnalytics()} disabled={loading}>
            <RefreshCcw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setSelectedDays(14)
              setSelectedServiceId("")
              setSelectedServiceStatus("")
              setSelectedDeploymentStatus("")
              setSelectedSourceType("")
              setSelectedIngestionStatus("")
              setSelectedTrendBucket("")
              setSelectedTrendSeries("")
              setSelectedExportDataset("services")
              setSelectedActivityCategory("all")
              setActivityFailuresOnly(false)
            }}
            disabled={
              loading &&
              !selectedServiceId &&
              !selectedServiceStatus &&
              !selectedDeploymentStatus &&
              !selectedSourceType &&
              !selectedIngestionStatus &&
              !selectedTrendBucket &&
              selectedDays === 14 &&
              selectedExportDataset === "services" &&
              selectedActivityCategory === "all" &&
              !activityFailuresOnly
            }
          >
            Clear Filters
          </Button>
          {shareState ? <span className="text-sm text-muted-foreground">{shareState}</span> : null}
        </div>
      </div>

      {error ? (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle>Analytics unavailable</CardTitle>
            <CardDescription>We could not load the current analytics metrics.</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-destructive">{error}</CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Saved Views</CardTitle>
          <CardDescription>Bookmark the current analytics state so we can reopen the same filtered view later.</CardDescription>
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
              placeholder="Name this analytics view"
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {KPI_CONFIG.map((item) => {
          const Icon = item.icon
          const value = overview ? overview.summary[item.key] : loading ? "..." : 0
          return (
            <Card key={item.key}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                <div>
                  <CardTitle className="text-sm font-medium text-muted-foreground">{item.label}</CardTitle>
                  <CardDescription>{item.accent}</CardDescription>
                </div>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-semibold tracking-tight">{value}</div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <TrendChart
          title="Conversation Trend"
          description={`Daily chatbot conversation volume across the last ${selectedDays} days.`}
          onSelectPoint={(bucket) => {
            setSelectedTrendSeries("conversations")
            setSelectedTrendBucket((current) => (current === bucket ? "" : bucket))
          }}
          points={timeseries?.series.conversations ?? []}
          selectedBucket={selectedTrendSeries === "conversations" ? selectedTrendBucket : null}
        />
        <TrendChart
          title="Message Trend"
          description="Daily end-user and assistant message volume."
          onSelectPoint={(bucket) => {
            setSelectedTrendSeries("messages")
            setSelectedTrendBucket((current) => (current === bucket ? "" : bucket))
          }}
          points={timeseries?.series.messages ?? []}
          selectedBucket={selectedTrendSeries === "messages" ? selectedTrendBucket : null}
        />
        <TrendChart
          title="Job Trend"
          description="Daily ingestion and execution workload." 
          onSelectPoint={(bucket) => {
            setSelectedTrendSeries("jobs")
            setSelectedTrendBucket((current) => (current === bucket ? "" : bucket))
          }}
          points={timeseries?.series.jobs ?? []}
          selectedBucket={selectedTrendSeries === "jobs" ? selectedTrendBucket : null}
        />
        <TrendChart
          title="Deployment Trend"
          description={`Daily deployment events across tenant services across the last ${selectedDays} days.`}
          onSelectPoint={(bucket) => {
            setSelectedTrendSeries("deployments")
            setSelectedTrendBucket((current) => (current === bucket ? "" : bucket))
          }}
          points={timeseries?.series.deployments ?? []}
          selectedBucket={selectedTrendSeries === "deployments" ? selectedTrendBucket : null}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <StatusList
          title="Service Status"
          description="Tenant-scoped service lifecycle distribution"
          items={overview?.breakdowns.service_statuses ?? []}
        />
        <StatusList
          title="Deployment Status"
          description="Runtime publication and deployment health"
          items={overview?.breakdowns.deployment_statuses ?? []}
        />
        <StatusList
          title="Job Status"
          description="Ingestion and execution workload outcomes"
          items={overview?.breakdowns.job_statuses ?? []}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Service Performance</CardTitle>
            <CardDescription>Live tenant-scoped service activity, health, and deployment posture.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Service</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Deployment</TableHead>
                  <TableHead className="text-right">Conversations</TableHead>
                  <TableHead className="text-right">Messages</TableHead>
                  <TableHead className="text-right">Failed Jobs</TableHead>
                  <TableHead>Last Activity</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {serviceAnalytics?.items.length ? (
                  serviceAnalytics.items.map((item) => (
                    <TableRow key={item.service_id}>
                      <TableCell>
                        <div className="flex items-center gap-2 font-medium">
                          <span>{item.name}</span>
                          {pinnedServiceId === item.service_id ? <Badge variant="default">Pinned</Badge> : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <ServiceStatusBadge value={item.service_status} />
                      </TableCell>
                      <TableCell>
                        {item.deployment_status ? (
                          <ServiceStatusBadge value={item.deployment_status} />
                        ) : (
                          <span className="text-muted-foreground">No deployment</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{item.conversations}</TableCell>
                      <TableCell className="text-right">{item.messages}</TableCell>
                      <TableCell className="text-right">{item.failed_jobs}</TableCell>
                      <TableCell className="text-muted-foreground">{formatTimestamp(item.last_activity_at)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            type="button"
                            variant={pinnedServiceId === item.service_id ? "default" : "outline"}
                            onClick={() => pinServiceAsDefault(item.service_id)}
                          >
                            {pinnedServiceId === item.service_id ? "Pinned" : "Pin Default"}
                          </Button>
                          <Button asChild size="sm" variant="outline">
                            <a href={ROUTES.DASHBOARD_SERVICE_DETAILS(item.service_id)}>Details</a>
                          </Button>
                          <Button asChild size="sm" variant="outline">
                            <a href={ROUTES.DASHBOARD_SERVICE_PLAYGROUND(item.service_id)}>Playground</a>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center text-muted-foreground">
                      No service analytics available yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle>Recent Activity</CardTitle>
                <CardDescription>Latest signals across deployments, jobs, and conversations, with quick drilldown filters.</CardDescription>
              </div>
              <Button asChild size="sm" variant="outline">
                <a href={activityViewUrl}>Open Full Activity View</a>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {selectedTrendBucket ? (
              <div className="flex items-center justify-between rounded-lg border border-dashed p-3">
                <div className="text-muted-foreground">
                  Activity narrowed to {formatBucketLabel(selectedTrendBucket)} from the {selectedTrendSeries} trend.
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedTrendBucket("")
                    setSelectedTrendSeries("")
                  }}
                >
                  Clear Day Filter
                </Button>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {ACTIVITY_CATEGORIES.map((item) => (
                <Button
                  key={item.value}
                  size="sm"
                  variant={selectedActivityCategory === item.value ? "default" : "outline"}
                  onClick={() => setSelectedActivityCategory(item.value)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            {activityAnalytics?.items.length ? (
              activityAnalytics.items.map((item) => (
                <div key={item.activity_id} className="rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <div className="font-medium">{item.summary}</div>
                        <Badge variant={item.severity === "error" ? "destructive" : item.severity === "warning" ? "secondary" : "outline"}>
                          {item.status.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <div className="text-muted-foreground">
                        {(item.service_name || "Tenant scope").trim()} · {item.category.replace(/_/g, " ")}
                      </div>
                      {item.detail ? <div className="text-muted-foreground">{item.detail}</div> : null}
                      <ActivityActionLinks item={item} />
                    </div>
                    <div className="text-right text-xs text-muted-foreground">{formatTimestamp(item.created_at)}</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed p-4 text-muted-foreground">
                No matching activity items yet for the current filters.
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Source Health Summary</CardTitle>
            <CardDescription>Operational view of source inventory and ingestion pipeline posture.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-4">
                <div className="text-muted-foreground">Total Sources</div>
                <div className="mt-2 text-2xl font-semibold">{sourceAnalytics?.summary.total_sources ?? 0}</div>
              </div>
              <div className="rounded-lg border p-4">
                <div className="text-muted-foreground">Services With Sources</div>
                <div className="mt-2 text-2xl font-semibold">{sourceAnalytics?.summary.services_with_sources ?? 0}</div>
              </div>
              <div className="rounded-lg border p-4">
                <div className="text-muted-foreground">Queued Ingestion Jobs</div>
                <div className="mt-2 text-2xl font-semibold">{sourceAnalytics?.summary.queued_ingestion_jobs ?? 0}</div>
              </div>
              <div className="rounded-lg border p-4">
                <div className="text-muted-foreground">Failed Ingestion Jobs</div>
                <div className="mt-2 text-2xl font-semibold">{sourceAnalytics?.summary.failed_ingestion_jobs ?? 0}</div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="font-medium">Recent ingestion failures</div>
              {sourceAnalytics?.recent_failures.length ? (
                sourceAnalytics.recent_failures.map((item) => (
                  <div key={item.job_id} className="rounded-lg border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <a className="font-medium hover:underline" href={ROUTES.DASHBOARD_SERVICE_DETAILS(item.service_id)}>
                          {item.service_name}
                        </a>
                        <div className="text-muted-foreground capitalize">{item.source_type.replace(/_/g, " ")}</div>
                      </div>
                      <Badge variant="destructive">failed</Badge>
                    </div>
                    <div className="mt-2 text-muted-foreground">{item.error || "No error message captured."}</div>
                    <div className="mt-2 text-xs text-muted-foreground">{formatTimestamp(item.created_at)}</div>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-dashed p-4 text-muted-foreground">No recent ingestion failures.</div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <StatusList
          title="Source Type Mix"
          description="Configured source types across tenant services."
          items={sourceAnalytics?.source_types ?? []}
        />
        <StatusList
          title="Ingestion Outcome Mix"
          description="Current ingestion job outcomes for source-processing workloads."
          items={sourceAnalytics?.ingestion_statuses ?? []}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Source Inventory</CardTitle>
          <CardDescription>Which sources exist, where they belong, and whether they have started failing.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Service</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Last Job</TableHead>
                <TableHead className="text-right">Failures</TableHead>
                <TableHead>Last Processed</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sourceAnalytics?.items.length ? (
                sourceAnalytics.items.map((item) => (
                  <TableRow key={`${item.service_id}-${item.source_id}`}>
                    <TableCell className="font-medium">
                      <a className="hover:underline" href={ROUTES.DASHBOARD_SERVICE_DETAILS(item.service_id)}>
                        {item.service_name}
                      </a>
                    </TableCell>
                    <TableCell className="capitalize">{item.source_type.replace(/_/g, " ")}</TableCell>
                    <TableCell className="max-w-[22rem] truncate text-muted-foreground">{item.value || "Stored object source"}</TableCell>
                    <TableCell>
                      {item.last_job_status ? <ServiceStatusBadge value={item.last_job_status} /> : <span className="text-muted-foreground">Not processed</span>}
                    </TableCell>
                    <TableCell className="text-right">{item.failure_count}</TableCell>
                    <TableCell className="text-muted-foreground">{formatTimestamp(item.last_processed_at)}</TableCell>
                    <TableCell className="text-right">
                      <Button asChild size="sm" variant="outline">
                        <a href={ROUTES.DASHBOARD_SERVICE_DETAILS(item.service_id)}>Open Service</a>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground">
                    No source analytics available yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
