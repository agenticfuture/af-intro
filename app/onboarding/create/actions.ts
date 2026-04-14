"use server"

import { redirect } from "next/navigation"
import { cookies } from "next/headers"

import { onboardingClient } from "@/lib/auth0"
import { LEGAL_DOCS } from "@/lib/legal"
import { TENANT_REGISTRATION_COOKIE, registerTenant } from "@/lib/tenant-registration-client"

export async function createOrganization(formData: FormData) {
  const session = await onboardingClient.getSession()

  if (!session) {
    return redirect("/onboarding/signup")
  }

  const organizationName = formData.get("organization_name")
  const consentAccepted = formData.get("consent_accepted")
  const termsVersion = formData.get("terms_version")
  const privacyVersion = formData.get("privacy_version")

  const cookieStore = await cookies()
  const pendingOrgNameRaw = cookieStore.get("sg_pending_org_name")?.value
  let pendingOrgName = ""
  try {
    pendingOrgName = pendingOrgNameRaw ? decodeURIComponent(pendingOrgNameRaw).trim() : ""
  } catch {
    pendingOrgName = (pendingOrgNameRaw || "").trim()
  }
  const normalizedOrgName = typeof organizationName === "string" && organizationName.trim()
    ? organizationName.trim()
    : pendingOrgName

  if (!normalizedOrgName) {
    return {
      error: "Organization name is required.",
    }
  }
  if (normalizedOrgName.length < 2 || normalizedOrgName.length > 120 || !/[A-Za-z]/.test(normalizedOrgName)) {
    return {
      error: "Organization name must be 2-120 characters and include at least one letter.",
    }
  }

  if (consentAccepted !== "on") {
    return {
      error: "You must accept the Terms of Service and Privacy Policy to continue.",
    }
  }

  const normalizedTermsVersion =
    typeof termsVersion === "string" && termsVersion.trim()
      ? termsVersion
      : LEGAL_DOCS.terms.version
  const normalizedPrivacyVersion =
    typeof privacyVersion === "string" && privacyVersion.trim()
      ? privacyVersion
      : LEGAL_DOCS.privacy.version

  try {
    const sessionEmail = session.user.email || "owner@servicegen.local"
    const adminEmail = sessionEmail === "mock@example.com"
      ? `mock+${normalizedOrgName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now()}@example.com`
      : sessionEmail

    const created = await registerTenant({
      organization_name: normalizedOrgName,
      admin_email: adminEmail,
      captcha_token: "saas-onboarding-placeholder",
      consent: {
        terms_version: normalizedTermsVersion,
        privacy_version: normalizedPrivacyVersion,
        accepted: true,
      },
    })

    cookieStore.set(TENANT_REGISTRATION_COOKIE, created.registration_id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 2,
    })
    cookieStore.delete("sg_pending_org_name")
    cookieStore.delete("sg_pending_legal_consent")
    cookieStore.delete("sg_pending_terms_version")
    cookieStore.delete("sg_pending_privacy_version")
  } catch (error) {
    console.error("failed to register tenant organization", error)
    return {
      error: error instanceof Error ? error.message : "Failed to create an organization.",
    }
  }

  redirect("/onboarding/verify")
}
