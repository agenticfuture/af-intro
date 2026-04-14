"use server"

import { redirect } from "next/navigation"
import { cookies } from "next/headers"

import { onboardingClient } from "@/lib/auth0"
import {
  TENANT_REGISTRATION_COOKIE,
  getTenantRegistrationStatus,
  resendTenantVerification,
} from "@/lib/tenant-registration-client"

export async function resendVerificationEmail() {
  const session = await onboardingClient.getSession()

  if (!session) {
    return redirect("/onboarding/signup")
  }

  const cookieStore = await cookies()
  const registrationId = cookieStore.get(TENANT_REGISTRATION_COOKIE)?.value
  if (!registrationId) {
    return {
      error: "No tenant registration is in progress. Please restart onboarding.",
    }
  }

  try {
    const status = await getTenantRegistrationStatus(registrationId)
    if (status.status === "active") {
      return {}
    }

    await resendTenantVerification({
      registration_id: registrationId,
      admin_email: session.user.email,
    })

    return {}
  } catch (error) {
    console.error("failed to resend verification e-mail", error)
    return {
      error: "Failed to resend verification e-mail.",
    }
  }
}
