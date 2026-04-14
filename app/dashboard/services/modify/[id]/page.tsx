"use client"

import { useEffect, useMemo, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

export default function ModifyServicePage() {
  const router = useRouter()
  const params = useParams<{ id: string | string[] }>()
  const serviceId = useMemo(
    () => (Array.isArray(params?.id) ? params.id[0] : params?.id),
    [params?.id],
  )

  const [message, setMessage] = useState("Preparing modification flow...")

  useEffect(() => {
    if (!serviceId) {
      setMessage("Missing service id")
      return
    }

    if (typeof window !== "undefined") {
      window.sessionStorage.setItem("sg_service_id", String(serviceId))
    }

    router.replace(`/dashboard/services/new?mode=modify&service_id=${encodeURIComponent(serviceId)}`)
  }, [router, serviceId])

  return (
    <div className="container py-10 max-w-4xl">
      <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{message}</span>
      </div>
    </div>
  )
}
