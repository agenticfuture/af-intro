"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Download, Loader2, RefreshCcw, Shield } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { ROUTES } from "@/shared/routes"

type PrivacyRequestRecord = {
  request_id: string
  tenant_id: string
  org_id?: string | null
  actor_id?: string | null
  action: string
  status: string
  subject_selector: Record<string, string | null | undefined>
  subject?: Record<string, string | null | undefined> | null
  result_summary?: Record<string, unknown> | null
  error_summary?: Record<string, unknown> | null
  requested_at: string
  started_at?: string | null
  completed_at?: string | null
}

function formatTimestamp(value?: string | null): string {
  if (!value) return "Not available"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date)
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not set"
  if (typeof value === "string") return value
  return JSON.stringify(value)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function ExportPayloadSection({
  title,
  description,
  data,
}: {
  title: string
  description: string
  data: Record<string, unknown> | null
}) {
  if (!data) return null

  const entries = Object.entries(data)
  if (!entries.length) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        {entries.map(([key, value]) => (
          <div key={key} className="rounded-lg border p-3">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">{key}</div>
            <div className="mt-1 break-all text-sm">{renderValue(value)}</div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function ExportCountCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border p-4">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  )
}

function summarizeSectionCount(entry: Record<string, unknown>): number {
  const maybeRedacted = entry.redacted_count
  if (typeof maybeRedacted === "number") return maybeRedacted
  const maybeDeleted = entry.deleted_count
  if (typeof maybeDeleted === "number") return maybeDeleted
  return 0
}

export function PrivacyRequestView({ requestId }: { requestId: string }) {
  const [record, setRecord] = useState<PrivacyRequestRecord | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await fetch(ROUTES.PRIVACY_REQUEST_STATUS(requestId), { cache: "no-store" })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        const detail = typeof payload?.detail === "string" ? payload.detail : "Unable to load privacy request."
        throw new Error(detail)
      }
      setRecord(payload as PrivacyRequestRecord)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load privacy request.")
    } finally {
      setIsLoading(false)
    }
  }, [requestId])

  const exportPayload = asRecord(record?.result_summary ? asRecord(record.result_summary)?.export_payload : null)
  const exportRequest = asRecord(exportPayload?.request)
  const exportSubject = asRecord(exportPayload?.subject)
  const corePayload = asRecord(exportPayload?.core)
  const chatbotPayload = asRecord(exportPayload?.chatbot)
  const inventory = asRecord(exportPayload?.inventory)
  const relatedServiceIds = asArray(exportPayload?.related_service_ids)
  const coreMessages = asArray(corePayload?.messages)
  const coreThreads = asArray(corePayload?.threads)
  const chatbotChats = asArray(chatbotPayload?.chats)
  const chatbotMessages = asArray(chatbotPayload?.messages)
  const resultSummary = asRecord(record?.result_summary)
  const redactedSections = asArray(resultSummary?.redacted).map(asRecord).filter((value): value is Record<string, unknown> => Boolean(value))
  const deletedSections = asArray(resultSummary?.deleted).map(asRecord).filter((value): value is Record<string, unknown> => Boolean(value))
  const redactedTotal = redactedSections.reduce((acc, item) => acc + summarizeSectionCount(item), 0)
  const deletedTotal = deletedSections.reduce((acc, item) => acc + summarizeSectionCount(item), 0)

  function handleDownloadExport() {
    if (!exportPayload) return
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `privacy-export-${requestId}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    void load()
  }, [load])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            <h1 className="text-3xl font-semibold tracking-tight">Privacy Request</h1>
          </div>
          <p className="text-sm text-muted-foreground">Track the current privacy request and inspect the stored result summary from the backend.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href={ROUTES.DASHBOARD_PRIVACY}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Privacy
            </Link>
          </Button>
          <Button variant="outline" onClick={handleDownloadExport} disabled={!exportPayload}>
            <Download className="mr-2 h-4 w-4" />
            Download Export JSON
          </Button>
          <Button variant="outline" onClick={() => void load()} disabled={isLoading}>
            {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCcw className="mr-2 h-4 w-4" />}
            Refresh
          </Button>
        </div>
      </div>

      {error ? <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div> : null}

      {record ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,1fr)]">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="break-all">{record.request_id}</CardTitle>
                  <CardDescription>Tracked privacy request status and payload summary.</CardDescription>
                </div>
                <Badge>{record.status}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Action</div>
                  <div className="font-medium capitalize">{record.action}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Tenant</div>
                  <div className="font-medium break-all">{record.tenant_id}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Organization</div>
                  <div className="font-medium break-all">{renderValue(record.org_id)}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Actor</div>
                  <div className="font-medium break-all">{renderValue(record.actor_id)}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Requested</div>
                  <div className="font-medium">{formatTimestamp(record.requested_at)}</div>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">Completed</div>
                  <div className="font-medium">{formatTimestamp(record.completed_at)}</div>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <div>
                  <div className="text-sm font-medium">Subject Selector</div>
                  <div className="mt-2 grid gap-3 md:grid-cols-2">
                    {Object.entries(record.subject_selector || {}).map(([key, value]) => (
                      <div key={key} className="rounded-lg border p-3">
                        <div className="text-xs uppercase tracking-wide text-muted-foreground">{key}</div>
                        <div className="mt-1 break-all text-sm">{renderValue(value)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {record.subject ? (
                  <div>
                    <div className="text-sm font-medium">Resolved Subject</div>
                    <div className="mt-2 grid gap-3 md:grid-cols-2">
                      {Object.entries(record.subject).map(([key, value]) => (
                        <div key={key} className="rounded-lg border p-3">
                          <div className="text-xs uppercase tracking-wide text-muted-foreground">{key}</div>
                          <div className="mt-1 break-all text-sm">{renderValue(value)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="space-y-6">
            {exportPayload ? (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle>Export Package</CardTitle>
                    <CardDescription>Structured export assembled by the privacy backend for this request.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      <ExportCountCard label="Core Threads" value={coreThreads.length} />
                      <ExportCountCard label="Core Messages" value={coreMessages.length} />
                      <ExportCountCard label="Chatbot Chats" value={chatbotChats.length} />
                      <ExportCountCard label="Chatbot Messages" value={chatbotMessages.length} />
                      <ExportCountCard label="Related Services" value={relatedServiceIds.length} />
                      <ExportCountCard label="Inventory Items" value={inventory ? Object.keys(inventory).length : 0} />
                    </div>

                    {relatedServiceIds.length ? (
                      <div className="rounded-lg border p-4">
                        <div className="text-sm font-medium">Related Service IDs</div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {relatedServiceIds.map((serviceId) => (
                            <Badge key={String(serviceId)} variant="secondary" className="break-all">
                              {String(serviceId)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <ExportPayloadSection title="Request Metadata" description="Normalized request details included in the export payload." data={exportRequest} />
                <ExportPayloadSection title="Resolved Subject" description="Resolved subject identifiers across the available systems." data={exportSubject} />
                <ExportPayloadSection title="Core Records" description="Core platform subject data included in the export package." data={corePayload} />
                <ExportPayloadSection title="Chatbot Records" description="Chatbot-scoped subject data included in the export package." data={chatbotPayload} />
                <ExportPayloadSection title="Inventory" description="Backend inventory counts captured during export preparation." data={inventory} />
              </>
            ) : null}

            {redactedSections.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Redaction Summary</CardTitle>
                  <CardDescription>Scoped redaction outcomes captured for this request.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <ExportCountCard label="Sections Updated" value={redactedSections.length} />
                    <ExportCountCard label="Records Redacted" value={redactedTotal} />
                  </div>
                  <div className="space-y-3">
                    {redactedSections.map((section, index) => (
                      <div key={`${section.source ?? "unknown"}-${section.entity ?? "unknown"}-${index}`} className="rounded-lg border p-3">
                        <div className="text-xs uppercase tracking-wide text-muted-foreground">
                          {String(section.source ?? "unknown")} / {String(section.entity ?? "unknown")}
                        </div>
                        <div className="mt-1 text-sm font-medium">{summarizeSectionCount(section)} records</div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {deletedSections.length ? (
              <Card>
                <CardHeader>
                  <CardTitle>Deletion Summary</CardTitle>
                  <CardDescription>Scoped delete outcomes captured for this request.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <ExportCountCard label="Sections Updated" value={deletedSections.length} />
                    <ExportCountCard label="Records Deleted" value={deletedTotal} />
                  </div>
                  <div className="space-y-3">
                    {deletedSections.map((section, index) => (
                      <div key={`${section.source ?? "unknown"}-${section.entity ?? "unknown"}-${index}`} className="rounded-lg border p-3">
                        <div className="text-xs uppercase tracking-wide text-muted-foreground">
                          {String(section.source ?? "unknown")} / {String(section.entity ?? "unknown")}
                        </div>
                        <div className="mt-1 text-sm font-medium">{summarizeSectionCount(section)} records</div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>Result Summary</CardTitle>
                <CardDescription>Stored output from the current backend execution path.</CardDescription>
              </CardHeader>
              <CardContent>
                <pre className="overflow-x-auto rounded-lg border bg-muted/20 p-4 text-xs leading-6">
                  {JSON.stringify(record.result_summary ?? {}, null, 2)}
                </pre>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Error Summary</CardTitle>
                <CardDescription>Present when backend execution failed or returned a controlled error.</CardDescription>
              </CardHeader>
              <CardContent>
                <pre className="overflow-x-auto rounded-lg border bg-muted/20 p-4 text-xs leading-6">
                  {JSON.stringify(record.error_summary ?? {}, null, 2)}
                </pre>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : (
        <Card>
          <CardContent className="flex min-h-40 items-center justify-center text-sm text-muted-foreground">
            {isLoading ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading privacy request
              </span>
            ) : (
              "Privacy request not found."
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
