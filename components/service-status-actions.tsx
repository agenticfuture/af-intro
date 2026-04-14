"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { MoreVertical } from "lucide-react"

import { ROUTES } from "@/shared/routes"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

async function postAction(path: string, body?: Record<string, unknown>) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  })
  if (!res.ok) throw new Error(`Request failed (${res.status})`)
  return res.json()
}

export function ServiceStatusActions({ serviceId }: { serviceId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState<"active" | "inactive" | "archive" | null>(null)

  const run = async (action: "active" | "inactive" | "archive") => {
    setBusy(action)
    try {
      if (action === "active") {
        await postAction(ROUTES.SERVICE_STATUS(serviceId), { service_status: "active" })
      }
      if (action === "inactive") {
        await postAction(ROUTES.SERVICE_STATUS(serviceId), { service_status: "inactive" })
      }
      if (action === "archive") {
        await postAction(ROUTES.SERVICE_STATUS(serviceId), { service_status: "archived" })
      }
      router.refresh()
    } catch (err) {
      alert((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" variant="outline" disabled={!!busy} aria-label="Service status actions">
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => run("active")}>
          {busy === "active" ? "Working..." : "Active"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run("inactive")}>
          {busy === "inactive" ? "Working..." : "Inactive"}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => run("archive")}>
          {busy === "archive" ? "Working..." : "Archive"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
