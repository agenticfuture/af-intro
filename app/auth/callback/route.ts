import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  buildBackendAuthCallbackUrl,
  buildTenantRegisterUrl,
  buildTenantRegistrationStatusUrl,
} from "@/lib/routes/servicegen-api";
import { saasRouteRegistry } from "@/lib/routes/path-registry";
import { LEGAL_DOCS } from "@/lib/legal";

const ORG_NAME_RE = /^[A-Za-z0-9&'.,()\- ]{2,120}$/;
const SESSION_COOKIE_NAMES = [process.env.SESSION_COOKIE_NAME || "session", "session_token", "sg_session"];
const AUTH_TEMP_COOKIE_NAMES = [
  "pkce_verifier",
  "sg_auth_flow",
  "sg_pending_org_name",
  "sg_pending_legal_consent",
  "sg_pending_terms_version",
  "sg_pending_privacy_version",
  "sg_logout_csrf",
  "sg_org_id",
  "sg_tenant_id",
  "tenant_registration_id",
];

function getPublicOrigin(request: Request): string {
  const configured =
    process.env.NEXTAUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_SAAS_BASE_URL;

  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to forwarded headers / request URL.
    }
  }

  const proto =
    request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;

  return `${proto}://${host}`;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const publicOrigin = getPublicOrigin(request);
  const { searchParams } = requestUrl;
  const code = searchParams.get("code");
  const state = (searchParams.get("state") || "").trim();
  const sharedCookieDomain = resolveSharedCookieDomain(publicOrigin);
  const cookieStore = await cookies();

  const scopedStateCookieName = buildScopedStateCookieName(state);
  const scopedPkceCookieName = buildScopedPkceCookieName(state);

  if (!code || !state) {
    return buildAuthErrorRedirect({
      requestUrl,
      publicOrigin,
      sharedCookieDomain,
      error: !code ? "missing_code" : "missing_state",
      extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
    });
  }

  const hasValidStateCookie = cookieStore.get(scopedStateCookieName)?.value === "1";
  if (!hasValidStateCookie) {
    return buildAuthErrorRedirect({
      requestUrl,
      publicOrigin,
      sharedCookieDomain,
      error: "invalid_state",
      message: "Authentication session is stale. Please retry sign in.",
      extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
    });
  }

  const codeVerifier = cookieStore.get(scopedPkceCookieName)?.value || "";
  if (!codeVerifier) {
    return buildAuthErrorRedirect({
      requestUrl,
      publicOrigin,
      sharedCookieDomain,
      error: "missing_pkce_verifier",
      message: "Authentication session expired. Please start sign in again.",
      extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
    });
  }

  const authFlow = cookieStore.get("sg_auth_flow")?.value || "";
  const pendingOrgNameRaw = cookieStore.get("sg_pending_org_name")?.value || "";
  const pendingConsentAccepted = cookieStore.get("sg_pending_legal_consent")?.value === "1";
  const pendingTermsVersion = cookieStore.get("sg_pending_terms_version")?.value || LEGAL_DOCS.terms.version;
  const pendingPrivacyVersion = cookieStore.get("sg_pending_privacy_version")?.value || LEGAL_DOCS.privacy.version;

  const allowUnprovisioned = authFlow === "register" || Boolean(pendingOrgNameRaw) || pendingConsentAccepted;

  try {
    const backendAuthCallbackUrl = buildBackendAuthCallbackUrl();
    console.log("Auth callback backend URL:", backendAuthCallbackUrl);
    const redirectUri = `${publicOrigin}${saasRouteRegistry.auth.callbackPage()}`;
    const backendRes = await fetch(backendAuthCallbackUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `pkce_verifier=${codeVerifier}`,
      },
      body: JSON.stringify({
        code,
        redirect_uri: redirectUri,
        allow_unprovisioned: allowUnprovisioned,
      }),
      credentials: "include",
      redirect: "manual",
    });

    if (!(backendRes.ok || [301, 302, 303, 307, 308].includes(backendRes.status))) {
      const backendError = await parseBackendError(backendRes);
      const userMessage = backendError?.message || "Authentication could not be completed. Please sign in again.";
      console.error("Backend auth failed:", await backendRes.text());
      return buildAuthErrorRedirect({
        requestUrl,
        publicOrigin,
        sharedCookieDomain,
        error: "auth_failed",
        message: userMessage,
        extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
      });
    }

    const sessionCookie = backendRes.headers.get("set-cookie");
    const response = NextResponse.redirect(new URL(saasRouteRegistry.pages.dashboard(), publicOrigin));

    const decodedPendingOrgName = safeDecodeURIComponent(pendingOrgNameRaw).trim();
    const sessionCookieCandidates = [process.env.SESSION_COOKIE_NAME, "session_token", "sg_session", "session"].filter(
      (value): value is string => Boolean(value),
    );
    const sessionCookiePair = extractFirstCookieFromSetCookie(sessionCookie, sessionCookieCandidates);
    const sessionCookieName = sessionCookiePair?.name || sessionCookieCandidates[0] || "session";
    const tokenFromSetCookie = sessionCookiePair?.value || null;

    if (tokenFromSetCookie) {
      response.cookies.set(sessionCookieName, tokenFromSetCookie, {
        httpOnly: true,
        sameSite: "lax",
        secure: requestUrl.protocol === "https:",
        ...(sharedCookieDomain ? { domain: sharedCookieDomain } : {}),
        path: "/",
        maxAge: 86400,
      });

      // Avoid duplicate host/domain variants causing CSRF token mismatches on logout.
      response.cookies.delete("sg_logout_csrf");
      if (sharedCookieDomain) {
        response.cookies.set("sg_logout_csrf", "", {
          httpOnly: false,
          sameSite: "lax",
          secure: requestUrl.protocol === "https:",
          domain: sharedCookieDomain,
          path: "/",
          maxAge: 0,
        });
      }
      response.cookies.set("sg_logout_csrf", crypto.randomUUID(), {
        httpOnly: false,
        sameSite: "lax",
        secure: requestUrl.protocol === "https:",
        path: "/",
        maxAge: 86400,
      });
    }

    response.cookies.delete("pkce_verifier");
    response.cookies.delete(scopedPkceCookieName);
    response.cookies.delete(scopedStateCookieName);
    response.cookies.delete("sg_auth_flow");

    const tokenPayload = tokenFromSetCookie ? tryDecodeJwtPayload(tokenFromSetCookie) : null;
    const payloadEmail = typeof tokenPayload?.email === "string" ? tokenPayload.email : "";
    const payloadOrgName =
      (typeof tokenPayload?.sg_org_name === "string" ? tokenPayload.sg_org_name : "") ||
      (typeof tokenPayload?.organization_name === "string" ? tokenPayload.organization_name : "");
    const payloadConsentAccepted =
      tokenPayload?.sg_consent_legal === true ||
      tokenPayload?.sg_consent_legal === "1" ||
      tokenPayload?.sg_consent_legal === "true" ||
      tokenPayload?.sg_consent_accepted === true ||
      tokenPayload?.sg_consent_accepted === "1" ||
      tokenPayload?.sg_consent_accepted === "true";

    const effectivePendingOrgName = normalizeOrgName(decodedPendingOrgName || payloadOrgName.trim());
    const effectiveConsentAccepted = pendingConsentAccepted || payloadConsentAccepted;
    const payloadOrgId = typeof tokenPayload?.org_id === "string" ? tokenPayload.org_id : "";
    const payloadTenantId = typeof tokenPayload?.tenant_id === "string" ? tokenPayload.tenant_id : "";

    console.log("auth_callback_scope_probe", {
      hasPendingOrg: Boolean(decodedPendingOrgName),
      hasPayloadOrg: Boolean(payloadOrgName),
      pendingConsentAccepted,
      payloadConsentAccepted,
      hasEmail: Boolean(payloadEmail),
      hasOrg: Boolean(payloadOrgId),
      hasTenant: Boolean(payloadTenantId),
    });

    let scopedOrgId = payloadOrgId;
    let scopedTenantId = payloadTenantId;
    let registrationId: string | null = null;

    if (!scopedOrgId && !scopedTenantId) {
      if (!effectiveConsentAccepted) {
        return buildAuthErrorRedirect({
          requestUrl,
          publicOrigin,
          sharedCookieDomain,
          error: "consent_required",
          message: "Registration consent is required before account provisioning can continue.",
          extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
        });
      }
      if (!effectivePendingOrgName || !isValidOrgName(effectivePendingOrgName)) {
        return buildAuthErrorRedirect({
          requestUrl,
          publicOrigin,
          sharedCookieDomain,
          error: "invalid_org_name",
          message: "Organization name is missing or invalid.",
          extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
        });
      }
    }

    if (!scopedOrgId && !scopedTenantId && effectivePendingOrgName && payloadEmail && effectiveConsentAccepted) {
      try {
        const registerResponse = await fetch(buildTenantRegisterUrl(), {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-correlation-id": crypto.randomUUID(),
            "idempotency-key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            organization_name: effectivePendingOrgName,
            admin_email: payloadEmail,
            captcha_token: "saas-keycloak-registration",
            consent: {
              terms_version: pendingTermsVersion,
              privacy_version: pendingPrivacyVersion,
              accepted: true,
            },
          }),
          cache: "no-store",
        });

        if (registerResponse.ok) {
          const created = (await registerResponse.json()) as {
            registration_id: string;
            tenant_id?: string | null;
            org_id?: string | null;
          };
          registrationId = created.registration_id || null;
          scopedTenantId = created.tenant_id || scopedTenantId;
          scopedOrgId = created.org_id || scopedOrgId;

          if ((!scopedTenantId || !scopedOrgId) && created.registration_id) {
            const statusResponse = await fetch(buildTenantRegistrationStatusUrl(created.registration_id), {
              headers: { "x-correlation-id": crypto.randomUUID() },
              cache: "no-store",
            });
            if (statusResponse.ok) {
              const statusBody = (await statusResponse.json()) as {
                tenant_id?: string | null;
                org_id?: string | null;
              };
              scopedTenantId = statusBody.tenant_id || scopedTenantId;
              scopedOrgId = statusBody.org_id || scopedOrgId;
            }
          }
        }
      } catch (registerError) {
        console.error("tenant auto-registration from callback failed", registerError);
      }
    }

    if (scopedTenantId) {
      response.cookies.set("sg_tenant_id", scopedTenantId, {
        httpOnly: false,
        sameSite: "lax",
        secure: true,
        ...(sharedCookieDomain ? { domain: sharedCookieDomain } : {}),
        path: "/",
      });
    }

    if (scopedOrgId) {
      response.cookies.set("sg_org_id", scopedOrgId, {
        httpOnly: false,
        sameSite: "lax",
        secure: true,
        ...(sharedCookieDomain ? { domain: sharedCookieDomain } : {}),
        path: "/",
      });
    }

    if (registrationId) {
      response.cookies.set("tenant_registration_id", registrationId, {
        httpOnly: false,
        sameSite: "lax",
        secure: true,
        ...(sharedCookieDomain ? { domain: sharedCookieDomain } : {}),
        path: "/",
      });
    }

    response.cookies.delete("sg_pending_org_name");
    response.cookies.delete("sg_pending_legal_consent");
    response.cookies.delete("sg_pending_terms_version");
    response.cookies.delete("sg_pending_privacy_version");

    return response;
  } catch (error) {
    console.error("Auth callback error:", error);
    return buildAuthErrorRedirect({
      requestUrl,
      publicOrigin,
      sharedCookieDomain,
      error: "server_error",
      extraCookieNamesToClear: [scopedStateCookieName, scopedPkceCookieName],
    });
  }
}

function sanitizeStateForCookie(state: string): string {
  return state.replace(/[^A-Za-z0-9_-]/g, "");
}

function buildScopedPkceCookieName(state: string): string {
  return `pkce_verifier_${sanitizeStateForCookie(state)}`;
}

function buildScopedStateCookieName(state: string): string {
  return `sg_oauth_state_${sanitizeStateForCookie(state)}`;
}

function normalizeOrgName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function isValidOrgName(value: string): boolean {
  if (!ORG_NAME_RE.test(value)) return false;
  return /[A-Za-z]/.test(value);
}

async function parseBackendError(
  response: Response,
): Promise<{ errorCode: string | null; nextAction: string | null; message: string | null }> {
  try {
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return { errorCode: null, nextAction: null, message: null };
    const body = (await response.clone().json()) as {
      detail?: { error_code?: string; next_action?: string; message?: string } | string;
    };
    if (typeof body?.detail === "string") {
      return {
        errorCode: null,
        nextAction: null,
        message: sanitizeUserFacingMessage(body.detail),
      };
    }
    return {
      errorCode: body?.detail?.error_code || null,
      nextAction: (body?.detail as { next_action?: string } | undefined)?.next_action || null,
      message: sanitizeUserFacingMessage((body?.detail as { message?: string } | undefined)?.message),
    };
  } catch {
    return { errorCode: null, nextAction: null, message: null };
  }
}

function sanitizeUserFacingMessage(message: string | null | undefined): string | null {
  if (!message) return null;

  let normalized = message.trim();
  if (normalized.startsWith("{") && normalized.endsWith("}")) {
    try {
      const parsed = JSON.parse(normalized) as { error?: string; error_description?: string };
      const errorDescription = (parsed.error_description || "").trim();
      if (errorDescription) {
        normalized = errorDescription;
      }
    } catch {
      // keep original
    }
  }

  return normalized
    .replace(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}/g, "[redacted]")
    .replace(/(token|secret|password|authorization)\s*[:=]\s*[^,\s]+/gi, "$1=[redacted]")
    .slice(0, 220);
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function resolveSharedCookieDomain(origin: string): string | null {
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    if (hostname.endsWith(".servicegen.local")) return ".servicegen.local";
  } catch {
    // Ignore parsing issues and fall back to host-only cookies.
  }
  return null;
}

function expireCookie(
  response: NextResponse,
  requestUrl: URL,
  sharedCookieDomain: string | null,
  name: string,
) {
  response.cookies.delete(name);
  if (sharedCookieDomain) {
    response.cookies.set(name, "", {
      path: "/",
      sameSite: "lax",
      secure: requestUrl.protocol === "https:",
      domain: sharedCookieDomain,
      maxAge: 0,
    });
  }
}

function buildAuthErrorRedirect(params: {
  requestUrl: URL;
  publicOrigin: string;
  sharedCookieDomain: string | null;
  error: string;
  message?: string;
  extraCookieNamesToClear?: string[];
}): NextResponse {
  const target = new URL(saasRouteRegistry.pages.authError(), params.publicOrigin);
  target.searchParams.set("error", params.error);
  if (params.message?.trim()) {
    target.searchParams.set("message", params.message.trim());
  }

  const response = NextResponse.redirect(target);
  const cookieNames = [
    ...SESSION_COOKIE_NAMES,
    ...AUTH_TEMP_COOKIE_NAMES,
    ...(params.extraCookieNamesToClear || []),
  ];

  for (const name of cookieNames) {
    if (!name) continue;
    expireCookie(response, params.requestUrl, params.sharedCookieDomain, name);
  }

  return response;
}

function extractCookieValueFromSetCookie(setCookieHeader: string | null, cookieName: string): string | null {
  if (!setCookieHeader) return null;
  const parts = setCookieHeader.split(/,\s*(?=[^;]+=[^;]+)/g);
  for (const cookiePart of parts) {
    const candidate = cookiePart.trim();
    if (candidate.startsWith(`${cookieName}=`)) {
      return candidate.slice(cookieName.length + 1).split(";")[0] || null;
    }
  }
  return null;
}

function extractFirstCookieFromSetCookie(
  setCookieHeader: string | null,
  cookieNames: string[],
): { name: string; value: string } | null {
  if (!setCookieHeader) return null;
  for (const cookieName of cookieNames) {
    const value = extractCookieValueFromSetCookie(setCookieHeader, cookieName);
    if (value) return { name: cookieName, value };
  }
  return null;
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4 || 4)) % 4);
  return Buffer.from(padded, "base64").toString("utf8");
}

function tryDecodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    return JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    return null;
  }
}
