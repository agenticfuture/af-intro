"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"

import { initiateRegistration } from "@/lib/keycloak-client"

export default function RegisterPage() {
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      try {
        const response = await fetch("/api/session-context", { cache: "no-store" })
        if (response.ok) {
          const payload = (await response.json()) as { authenticated?: boolean }
          if (payload.authenticated) {
            if (!cancelled) router.replace("/dashboard")
            return
          }
        }
      } catch {
        // fall through to registration redirect
      }
      if (!cancelled) void initiateRegistration()
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [router])

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <Loader2 className="h-6 w-6 animate-spin mx-auto" />
        <p className="text-sm text-muted-foreground">Redirecting to ServiceGen registration…</p>
      </div>
    </div>
  )
}
