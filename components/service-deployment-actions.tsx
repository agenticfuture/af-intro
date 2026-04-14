"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"

export function ServiceDeploymentActions({
  serviceId,
  serviceStatus,
  deploymentStatus,
  publishedVersionsCount,
}: {
  serviceId: string
  serviceStatus: string
  deploymentStatus: string
  publishedVersionsCount: number
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const normalizedService = (serviceStatus || "").toLowerCase()
  const normalizedDeployment = (deploymentStatus || "draft").toLowerCase()
  const showPublishToggle = normalizedService === "active"

  const runPublishToggle = async () => {
    try {
      setBusy(true)
      const next = normalizedDeployment === "published" ? "unpublished" : "published"
      const res = await fetch(`/api/service/v1/services/${serviceId}/deployment/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deployment_status: next }),
      })
      if (!res.ok) throw new Error(`Request failed (${res.status})`)
      router.refresh()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const runRollback = async () => {
    try {
      setBusy(true)
      const versionsRes = await fetch(`/api/service/v1/services/${serviceId}/rollback/versions`, { cache: "no-store" })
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
      const rollbackRes = await fetch(`/api/service/v1/services/${serviceId}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version_id: selected.version_id }),
      })
      if (!rollbackRes.ok) throw new Error(`Request failed (${rollbackRes.status})`)
      router.refresh()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {showPublishToggle && (
        <Button size="sm" variant="outline" disabled={busy} onClick={runPublishToggle}>
          {normalizedDeployment === "published" ? "Unpublish" : "Publish"}
        </Button>
      )}
      {publishedVersionsCount > 0 && (
        <Button size="sm" variant="outline" disabled={busy} onClick={runRollback}>
          Rollback
        </Button>
      )}
    </div>
  )
}
