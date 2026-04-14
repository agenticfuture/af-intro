import path from "node:path"
import fs from "node:fs"

import { expect, test } from "@playwright/test"

const AUTH_STATE_PATH = path.resolve(__dirname, ".auth", "servicegen-user.json")

type StorageCookie = {
  name: string
  value: string
  domain: string
  path: string
  expires: number
  httpOnly: boolean
  secure: boolean
  sameSite: "Lax" | "None" | "Strict"
}

function parseSetCookieHeader(setCookie: string): StorageCookie {
  const parts = setCookie.split(";").map((part) => part.trim())
  const [nameValue, ...attributes] = parts
  const eqIndex = nameValue.indexOf("=")
  const name = nameValue.slice(0, eqIndex)
  const value = nameValue.slice(eqIndex + 1)

  let path = "/"
  let expires = Math.floor(Date.now() / 1000) + 6 * 60 * 60
  let httpOnly = false
  let secure = false
  let sameSite: StorageCookie["sameSite"] = "Lax"

  for (const attribute of attributes) {
    const [rawKey, rawValue] = attribute.split("=")
    const key = rawKey.toLowerCase()
    const attrValue = rawValue ?? ""

    if (key === "path" && attrValue) path = attrValue
    if (key === "max-age" && attrValue) expires = Math.floor(Date.now() / 1000) + Number.parseInt(attrValue, 10)
    if (key === "expires" && attrValue) expires = Math.floor(new Date(attrValue).getTime() / 1000)
    if (key === "httponly") httpOnly = true
    if (key === "secure") secure = true
    if (key === "samesite" && (attrValue === "Lax" || attrValue === "None" || attrValue === "Strict")) {
      sameSite = attrValue
    }
  }

  return {
    name,
    value,
    domain: "saas.servicegen.local",
    path,
    expires,
    httpOnly,
    secure,
    sameSite,
  }
}

test.describe("auth setup", () => {
  test.setTimeout(300_000)

  test("login once and persist storage state", async () => {
    if (fs.existsSync(AUTH_STATE_PATH)) {
      fs.rmSync(AUTH_STATE_PATH, { force: true })
    }

    const bootstrapSecret = process.env.E2E_AUTH_BOOTSTRAP_SECRET
    if (!bootstrapSecret) {
      throw new Error("E2E_AUTH_BOOTSTRAP_SECRET is required for deterministic auth setup")
    }

    const email = process.env.E2E_LOGIN_EMAIL || "test@servicegen.com"
    const subject = process.env.E2E_LOGIN_SUBJECT || email

    const bootstrapRes = await fetch("http://service-gen-saas-e2e:3000/api/test/auth-bootstrap", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-test-auth-secret": bootstrapSecret,
      },
      body: JSON.stringify({ email, subject }),
      signal: AbortSignal.timeout(60_000),
    })

    let bootstrapFailureBody = ""
    if (bootstrapRes.status !== 200) {
      bootstrapFailureBody = await bootstrapRes.text()
    }
    expect(bootstrapRes.status, `auth bootstrap failed: ${bootstrapFailureBody}`).toBe(200)

    const setCookies =
      typeof (bootstrapRes.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie === "function"
        ? (bootstrapRes.headers as Headers & { getSetCookie: () => string[] }).getSetCookie()
        : []

    expect(setCookies.length).toBeGreaterThan(0)

    const cookies = setCookies.map(parseSetCookieHeader)
    const cookieHeader = cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ")

    const sessionRes = await fetch("http://service-gen-saas-e2e:3000/api/session-context", {
      headers: {
        cookie: cookieHeader,
      },
      signal: AbortSignal.timeout(30_000),
    })

    expect(sessionRes.status).toBe(200)
    const session = (await sessionRes.json()) as {
      authenticated?: boolean
      tenant_id?: string | null
      org_id?: string | null
    }
    expect(session.authenticated).toBe(true)
    expect(session.tenant_id).toBeTruthy()
    expect(session.org_id).toBeTruthy()

    fs.mkdirSync(path.dirname(AUTH_STATE_PATH), { recursive: true })
    fs.writeFileSync(
      AUTH_STATE_PATH,
      JSON.stringify(
        {
          cookies,
          origins: [],
        },
        null,
        2,
      ),
      "utf8",
    )
  })
})
