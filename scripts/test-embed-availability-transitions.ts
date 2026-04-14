import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

type Scope = {
  service_id: string;
  tenant_id: string;
  org_id: string;
};

type AvailabilityPayload = {
  allowed: boolean;
  reason: string;
  hide_widget: boolean;
  service_status: string;
  deployment_status: string;
  billing_status: string;
  access_scope: string;
};

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  assert.ok(secret, "Missing SESSION_SECRET");
  return secret;
}

function base64Url(input: string): string {
  return Buffer.from(input).toString("base64url");
}

function buildToken(scope: Scope): string {
  const header = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64Url(
    JSON.stringify({
      sub: "test-user",
      email: "test@servicegen.local",
      roles: ["tenant_admin"],
      tenant_id: scope.tenant_id,
      org_id: scope.org_id,
      exp: 4102444800,
    }),
  );
  const body = `${header}.${payload}`;
  const signature = createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

function authHeaders(scope: Scope): HeadersInit {
  return {
    Authorization: `Bearer ${buildToken(scope)}`,
    "Content-Type": "application/json",
    "x-tenant-id": scope.tenant_id,
    "x-org-id": scope.org_id,
  };
}

function readScopedTestContext(): Scope {
  throw new Error("not used");
}

async function readScopedArtifact(): Promise<Scope> {
  const artifactPath = path.resolve(
    process.cwd(),
    "tests/e2e_legacy/.artifacts/create_service_iframe_chat_scope_v1.json",
  );
  const raw = await fs.readFile(artifactPath, "utf8");
  const parsed = JSON.parse(raw) as {
    data?: { service_id?: string; tenant_id?: string; org_id?: string };
  };
  assert.ok(parsed.data?.service_id, "scoped artifact missing service_id");
  assert.ok(parsed.data?.tenant_id, "scoped artifact missing tenant_id");
  assert.ok(parsed.data?.org_id, "scoped artifact missing org_id");
  return {
    service_id: parsed.data.service_id,
    tenant_id: parsed.data.tenant_id,
    org_id: parsed.data.org_id,
  };
}

async function postJson<T>(
  url: string,
  payload: Record<string, unknown>,
  headers: HeadersInit,
  options?: { allowConflict?: boolean },
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (options?.allowConflict && response.status === 409) {
    return text ? (JSON.parse(text) as T) : ({} as T);
  }
  assert.equal(response.ok, true, `POST ${url} failed: ${response.status} ${text}`);
  return text ? (JSON.parse(text) as T) : ({} as T);
}

async function getJson<T>(url: string, headers?: HeadersInit): Promise<T> {
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  assert.equal(response.ok, true, `GET ${url} failed: ${response.status} ${text}`);
  return JSON.parse(text) as T;
}

async function getAvailability(
  baseUrl: string,
  scope: Scope,
  serviceId: string,
  accessScope: "public_embed" | "playground",
): Promise<AvailabilityPayload> {
  const url = new URL(`${baseUrl}/api/service/v1/embed/availability`);
  url.searchParams.set("tenant_id", scope.tenant_id);
  url.searchParams.set("org_id", scope.org_id);
  url.searchParams.set("service_id", serviceId);
  url.searchParams.set("access_scope", accessScope);

  const response = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await response.json()) as AvailabilityPayload;
  assert.equal(response.status, 200, `GET ${url} failed`);
  return body;
}

async function main() {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
  const keepPublicAllowed = process.env.KEEP_PUBLIC_ALLOWED === "1";

  const scope = await readScopedArtifact();
  const apiBaseUrl = "https://api.servicegen.local";
  const headers = authHeaders(scope);
  const serviceUrl = `${apiBaseUrl}/api/service/v1/services/${scope.service_id}`;

  const current = await getJson<{ service_status?: string; deployment_status?: string }>(
    serviceUrl,
    headers,
  );

  console.log("[embed-availability] step=set_active");
  if ((current.service_status || "").toLowerCase() !== "active") {
    await postJson(
      `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/status`,
      { service_status: "active" },
      headers,
      { allowConflict: true },
    );
  }

  const currentDeployment = (current.deployment_status || "").toLowerCase();
  if (currentDeployment === "published") {
    console.log("[embed-availability] step=normalize_published_to_unpublished");
    await postJson(
      `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/deployment/status`,
      { deployment_status: "unpublished" },
      headers,
    );
  }

  console.log("[embed-availability] step=set_sandboxed");
  if (currentDeployment !== "sandboxed") {
    await postJson(
      `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/deployment/status`,
      { deployment_status: "sandboxed" },
      headers,
    );
  }
  console.log("[embed-availability] step=set_unpaid");
  await postJson(
    `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/billing`,
    { billing_status: "unpaid" },
    headers,
  );

  console.log("[embed-availability] step=check_sandboxed_public");
  const sandboxedPublic = await getAvailability(apiBaseUrl, scope, scope.service_id, "public_embed");
  assert.equal(sandboxedPublic.allowed, false);
  assert.equal(sandboxedPublic.reason, "not_published");
  assert.equal(sandboxedPublic.hide_widget, true);
  assert.equal(sandboxedPublic.deployment_status, "sandboxed");

  console.log("[embed-availability] step=check_sandboxed_playground");
  const sandboxedPlayground = await getAvailability(apiBaseUrl, scope, scope.service_id, "playground");
  assert.equal(sandboxedPlayground.allowed, true);
  assert.equal(sandboxedPlayground.reason, "playground_allowed");
  assert.equal(sandboxedPlayground.deployment_status, "sandboxed");

  console.log("[embed-availability] step=set_published");
  await postJson(
    `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/deployment/status`,
    { deployment_status: "published" },
    headers,
  );

  console.log("[embed-availability] step=check_published_unpaid");
  const publishedUnpaid = await getAvailability(apiBaseUrl, scope, scope.service_id, "public_embed");
  assert.equal(publishedUnpaid.allowed, false);
  assert.equal(publishedUnpaid.reason, "billing_required");
  assert.equal(publishedUnpaid.hide_widget, true);
  assert.equal(publishedUnpaid.deployment_status, "published");
  assert.equal(publishedUnpaid.billing_status, "unpaid");

  console.log("[embed-availability] step=set_paid");
  await postJson(
    `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/billing`,
    { billing_status: "paid" },
    headers,
  );

  console.log("[embed-availability] step=check_published_paid");
  const publishedPaid = await getAvailability(apiBaseUrl, scope, scope.service_id, "public_embed");
  assert.equal(publishedPaid.allowed, true);
  assert.equal(publishedPaid.reason, "public_allowed");
  assert.equal(publishedPaid.hide_widget, false);
  assert.equal(publishedPaid.deployment_status, "published");
  assert.equal(publishedPaid.billing_status, "paid");

  console.log("[embed-availability] step=revoke_paid");
  let revokedPublic: AvailabilityPayload | null = null;
  if (!keepPublicAllowed) {
    await postJson(
      `${apiBaseUrl}/api/service/v1/services/${scope.service_id}/billing`,
      { billing_status: "unpaid" },
      headers,
    );

    console.log("[embed-availability] step=check_revoked_public");
    revokedPublic = await getAvailability(apiBaseUrl, scope, scope.service_id, "public_embed");
    assert.equal(revokedPublic.allowed, false);
    assert.equal(revokedPublic.reason, "billing_required");
    assert.equal(revokedPublic.hide_widget, true);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        service_id: scope.service_id,
        checks: {
          sandboxed_public: sandboxedPublic,
          sandboxed_playground: sandboxedPlayground,
          published_unpaid: publishedUnpaid,
          published_paid: publishedPaid,
          revoked_public: revokedPublic,
        },
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
