"use client"

export type SavedAnalyticsPreset = {
  id: string
  name: string
  path: string
  createdAt: string
}

export type SuggestedAnalyticsPreset = {
  id: string
  name: string
  path: string
  description: string
  tags: string[]
}

const STORAGE_KEY = "servicegen.analytics.saved-presets"
const PINNED_SERVICE_KEY = "servicegen.analytics.pinned-service"
const MAX_PRESETS = 12

export const SUGGESTED_ANALYTICS_PRESETS: SuggestedAnalyticsPreset[] = [
  {
    id: "ops-review",
    name: "Ops Review",
    path: "/dashboard/analytics?days=14&dataset=service_health",
    description: "Service health summary for the last 14 days.",
    tags: ["services", "health", "14d"],
  },
  {
    id: "failed-ingestion",
    name: "Failed Ingestion",
    path: "/dashboard/analytics/activity?activity=job&only_failures=1&limit=50&dataset=recent_failures",
    description: "Job failures and ingestion incidents ready for triage.",
    tags: ["jobs", "failures", "triage"],
  },
  {
    id: "conversation-watch",
    name: "Conversation Watch",
    path: "/dashboard/analytics?days=14&activity=conversation&trend=conversations",
    description: "Conversation volume and recent customer activity.",
    tags: ["chatbot", "conversations", "14d"],
  },
]

export type AnalyticsPresetServiceCandidate = {
  id: string
  name: string
  failedJobs?: number
  conversations?: number
  messages?: number
  serviceStatus?: string | null
  deploymentStatus?: string | null
  lastActivityAt?: string | null
}

function withQuery(path: string, values: Record<string, string | null | undefined>): string {
  const [pathname, rawQuery] = path.split("?", 2)
  const next = new URLSearchParams(rawQuery ?? "")
  for (const [key, value] of Object.entries(values)) {
    if (!value) continue
    next.set(key, value)
  }
  const query = next.toString()
  return query ? `${pathname}?${query}` : pathname
}

export function loadPinnedAnalyticsServiceId(): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(PINNED_SERVICE_KEY)
  } catch {
    return null
  }
}

export function persistPinnedAnalyticsServiceId(serviceId: string): string | null {
  if (typeof window === "undefined") return null
  try {
    window.localStorage.setItem(PINNED_SERVICE_KEY, serviceId)
    return serviceId
  } catch {
    return null
  }
}

export function clearPinnedAnalyticsServiceId(): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(PINNED_SERVICE_KEY)
  } catch {
    return
  }
}

function toTimestamp(value: string | null | undefined): number {
  if (!value) return 0
  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) ? timestamp : 0
}

function byDescendingScore<T>(items: T[], score: (item: T) => number): T[] {
  return [...items].sort((left, right) => score(right) - score(left))
}

function pickPinnedService(
  serviceOptions: AnalyticsPresetServiceCandidate[],
  pinnedServiceId: string | null | undefined,
): AnalyticsPresetServiceCandidate | null {
  if (!pinnedServiceId) return null
  return serviceOptions.find((item) => item.id === pinnedServiceId) ?? null
}

function pickOpsReviewService(serviceOptions: AnalyticsPresetServiceCandidate[]): AnalyticsPresetServiceCandidate | null {
  const ranked = byDescendingScore(
    serviceOptions,
    (item) =>
      (item.serviceStatus === "active" ? 400 : 0) +
      (item.deploymentStatus === "published" ? 250 : 0) +
      (item.messages ?? 0) * 10 +
      (item.conversations ?? 0) * 20 +
      toTimestamp(item.lastActivityAt) / 1_000_000_000_000,
  )
  return ranked[0] ?? null
}

function pickFailedIngestionService(serviceOptions: AnalyticsPresetServiceCandidate[]): AnalyticsPresetServiceCandidate | null {
  const ranked = byDescendingScore(
    serviceOptions,
    (item) => (item.failedJobs ?? 0) * 100 + toTimestamp(item.lastActivityAt) / 1_000_000_000_000,
  )
  return ranked[0] ?? null
}

function pickConversationWatchService(serviceOptions: AnalyticsPresetServiceCandidate[]): AnalyticsPresetServiceCandidate | null {
  const ranked = byDescendingScore(
    serviceOptions,
    (item) =>
      (item.conversations ?? 0) * 100 +
      (item.messages ?? 0) * 10 +
      toTimestamp(item.lastActivityAt) / 1_000_000_000_000,
  )
  return ranked[0] ?? null
}

function decoratePreset(
  preset: SuggestedAnalyticsPreset,
  service: AnalyticsPresetServiceCandidate | null,
  description: string,
): SuggestedAnalyticsPreset {
  if (!service) return preset

  return {
    ...preset,
    path: withQuery(preset.path, { service_id: service.id }),
    description,
    tags: [...preset.tags, service.name],
  }
}

export function buildTenantAwareSuggestedPresets(
  serviceOptions: AnalyticsPresetServiceCandidate[],
  pinnedServiceId?: string | null,
): SuggestedAnalyticsPreset[] {
  if (!serviceOptions.length) return SUGGESTED_ANALYTICS_PRESETS

  const pinnedService = pickPinnedService(serviceOptions, pinnedServiceId)
  const opsReviewService = pinnedService ?? pickOpsReviewService(serviceOptions)
  const failedIngestionService = pinnedService ?? pickFailedIngestionService(serviceOptions)
  const conversationWatchService = pinnedService ?? pickConversationWatchService(serviceOptions)

  return SUGGESTED_ANALYTICS_PRESETS.map((preset) => {
    if (preset.id === "ops-review") {
      return decoratePreset(
        preset,
        opsReviewService,
        `Service health summary for ${opsReviewService?.name ?? "the most relevant service"} across the last 14 days.`,
      )
    }

    if (preset.id === "failed-ingestion") {
      return decoratePreset(
        preset,
        failedIngestionService,
        `Job failures and ingestion incidents for ${failedIngestionService?.name ?? "the highest-risk service"}.`,
      )
    }

    if (preset.id === "conversation-watch") {
      return decoratePreset(
        preset,
        conversationWatchService,
        `Conversation volume and recent customer activity for ${conversationWatchService?.name ?? "the busiest service"}.`,
      )
    }

    return preset
  })
}

function isSavedAnalyticsPreset(value: unknown): value is SavedAnalyticsPreset {
  if (!value || typeof value !== "object") return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.path === "string" &&
    typeof candidate.createdAt === "string"
  )
}

export function loadSavedAnalyticsPresets(): SavedAnalyticsPreset[] {
  if (typeof window === "undefined") return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isSavedAnalyticsPreset)
  } catch {
    return []
  }
}

export function persistSavedAnalyticsPreset(name: string, path: string): SavedAnalyticsPreset[] {
  const presetName = name.trim()
  if (!presetName || typeof window === "undefined") return loadSavedAnalyticsPresets()

  const nextPreset: SavedAnalyticsPreset = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: presetName,
    path,
    createdAt: new Date().toISOString(),
  }

  const existing = loadSavedAnalyticsPresets().filter((item) => item.path !== path || item.name !== presetName)
  const next = [nextPreset, ...existing].slice(0, MAX_PRESETS)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  return next
}

export function removeSavedAnalyticsPreset(id: string): SavedAnalyticsPreset[] {
  if (typeof window === "undefined") return []
  const next = loadSavedAnalyticsPresets().filter((item) => item.id !== id)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  return next
}
