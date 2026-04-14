"use client"

import { useEffect } from "react"
import { Loader2 } from "lucide-react"
import { buildAuthUrl } from "@/lib/auth"

export default function LoginPage() {
    useEffect(() => {
        let cancelled = false
        const redirectToKeycloak = async () => {
            try {
                const authUrl = await buildAuthUrl(false)
                if (!cancelled) window.location.replace(authUrl)
            } catch {
                if (!cancelled) window.location.replace("/")
            }
        }
        void redirectToKeycloak()
        return () => {
            cancelled = true
        }
    }, [])

    return (
        <div className="min-h-screen bg-[#020203] text-white flex items-center justify-center p-6">
            <div className="flex items-center gap-3 text-white/80">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-sm">Redirecting to secure sign in...</span>
            </div>
        </div>
    )
}
