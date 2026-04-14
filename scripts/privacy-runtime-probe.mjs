const base = "http://127.0.0.1:3000";

function cookieHeaderFromResponse(response) {
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers
      .getSetCookie()
      .map((value) => value.split(";", 1)[0])
      .join("; ");
  }

  const raw = response.headers.get("set-cookie") || "";
  return raw
    .split(", ")
    .map((value) => value.split(";", 1)[0])
    .filter(Boolean)
    .join("; ");
}

async function main() {
  const bootstrapRes = await fetch(`${base}/api/test/auth-bootstrap`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-auth-secret": "servicegen-e2e-bootstrap-secret",
    },
    body: JSON.stringify({ email: "test@servicegen.com" }),
  });
  const bootstrapText = await bootstrapRes.text();
  console.log("bootstrap_status", bootstrapRes.status);
  console.log("bootstrap_body", bootstrapText);
  if (!bootstrapRes.ok) {
    process.exit(1);
  }

  const cookies = cookieHeaderFromResponse(bootstrapRes);
  const bootstrap = JSON.parse(bootstrapText);

  const pageRes = await fetch(`${base}/dashboard/privacy`, {
    headers: { cookie: cookies },
  });
  const pageHtml = await pageRes.text();
  console.log("page_status", pageRes.status);
  console.log("page_has_privacy", pageHtml.includes("Privacy Requests"));

  const createRes = await fetch(`${base}/api/privacy/v1/subjects/requests`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: cookies,
    },
    body: JSON.stringify({
      tenant_id: bootstrap.tenant_id,
      org_id: bootstrap.org_id,
      action: "export",
      subject: { email: "privacy-ui-test@servicegen.com" },
      include_core: true,
      include_chatbot: false,
    }),
  });
  const createText = await createRes.text();
  console.log("create_status", createRes.status);
  console.log("create_body", createText);
  if (!createRes.ok) {
    process.exit(1);
  }

  const created = JSON.parse(createText);
  const statusRes = await fetch(`${base}/api/privacy/v1/subjects/requests/${created.request_id}`, {
    headers: { cookie: cookies },
  });
  const statusText = await statusRes.text();
  console.log("status_status", statusRes.status);
  console.log("status_body", statusText);

  const detailRes = await fetch(`${base}/dashboard/privacy/requests/${created.request_id}`, {
    headers: { cookie: cookies },
  });
  const detailHtml = await detailRes.text();
  console.log("detail_status", detailRes.status);
  console.log("detail_has_request", detailHtml.includes("Privacy Request"));
}

main().catch((error) => {
  console.error("probe_error", error && error.stack ? error.stack : String(error));
  process.exit(1);
});
