"use client"

import Link from "next/link"
import { Suspense, useMemo } from "react"
import { useSearchParams } from "next/navigation"

function resolveMessage(code: string): string {
  switch (code) {
    case "missing_code":
      return "Authentication response is missing the authorization code."
    case "tenant_login_user_not_found":
      return "Your account is not provisioned yet for tenant access."
    case "tenant_login_user_inactive":
      return "Your account is inactive and cannot access the dashboard."
    case "consent_required":
      return "Registration consent is required before account provisioning can continue."
    case "invalid_org_name":
      return "Organization name is missing or invalid."
    case "auth_failed":
      return "Authentication failed."
    case "server_error":
      return "Authentication service encountered an internal error."
    default:
      return "Authentication could not be completed."
  }
}

function AuthErrorContent() {
  const params = useSearchParams()
  const backendMessage = params.get("message")
  const error = (params.get("error") || "auth_failed").toLowerCase()
  const message = useMemo(() => {
    const raw = backendMessage?.trim()
    if (!raw) return resolveMessage(error)
    if (raw.startsWith("{") && raw.endsWith("}")) {
      try {
        const parsed = JSON.parse(raw) as { error?: string; error_description?: string }
        const description = (parsed.error_description || "").trim()
        if (description) return description
      } catch {
        // fall through
      }
    }
    return raw
  }, [backendMessage, error])

  return (
    <div className="min-h-screen bg-[#020203] text-white flex items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-2xl border border-red-500/30 bg-red-500/10 p-8 space-y-4">
        <h1 className="text-2xl font-semibold">Authentication Error</h1>
        <p className="text-sm text-red-100">{message}</p>
        <div className="flex items-center gap-3 pt-2">
          <Link href="/login?force_login=1" className="px-4 py-2 rounded-md bg-white text-black text-sm font-medium">
            Go to Login
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function AuthErrorPage() {
  return (
    <Suspense fallback={null}>
      <AuthErrorContent />
    </Suspense>
  )
}
