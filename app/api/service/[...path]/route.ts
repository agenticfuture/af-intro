import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"

import { buildServiceGenApiUrl } from "@/lib/servicegen-config"

const SESSION_COOKIE_CANDIDATES = [
  "session_token",
  process.env.SESSION_COOKIE_NAME || "session",
  "sg_session",
]

async function resolveSessionToken(): Promise<string | null> {
  const store = await cookies()
  for (const name of SESSION_COOKIE_CANDIDATES) {
    const value = store.get(name)?.value
    if (value) return value
  }
  return null
}

async function proxyToServiceGenApi(
  request: NextRequest,
  path: string[],
): Promise<NextResponse> {
  const token = await resolveSessionToken()
  const authHeader = request.headers.get("authorization") || ""
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : ""
  const effectiveToken = token || bearerToken || null
  if (!effectiveToken) {
    return NextResponse.json({ error: "unauthorized", message: "Missing session token" }, { status: 401 })
  }

  const upstreamPath = `/api/service/${path.join("/")}`
  const upstreamUrl = new URL(buildServiceGenApiUrl(upstreamPath))
  upstreamUrl.search = request.nextUrl.search

  const upstreamHeaders = new Headers()
  const contentType = request.headers.get("content-type")
  if (contentType) upstreamHeaders.set("content-type", contentType)
  const accept = request.headers.get("accept")
  if (accept) upstreamHeaders.set("accept", accept)
  const correlationId = request.headers.get("x-correlation-id")
  if (correlationId) upstreamHeaders.set("x-correlation-id", correlationId)
  upstreamHeaders.set("authorization", `Bearer ${effectiveToken}`)

  const body =
    request.method === "GET" || request.method === "HEAD"
      ? undefined
      : await request.arrayBuffer()

  const upstreamResponse = await fetch(upstreamUrl.toString(), {
    method: request.method,
    headers: upstreamHeaders,
    body,
    cache: "no-store",
    redirect: "manual",
  })

  const responseHeaders = new Headers()
  const upstreamContentType = upstreamResponse.headers.get("content-type")
  if (upstreamContentType) responseHeaders.set("content-type", upstreamContentType)
  responseHeaders.set("cache-control", "no-store")

  return new NextResponse(await upstreamResponse.arrayBuffer(), {
    status: upstreamResponse.status,
    headers: responseHeaders,
  })
}

export async function GET(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyToServiceGenApi(request, path)
}

export async function POST(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyToServiceGenApi(request, path)
}

export async function PUT(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyToServiceGenApi(request, path)
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params
  return proxyToServiceGenApi(request, path)
}
