"use client"

import { useMemo, useState } from "react"
import { Shield, FileDown, Trash2, EyeOff, ArrowRight, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ROUTES } from "@/shared/routes"

type SessionContext = {
  authenticated: boolean
  tenant_id: string | null
  org_id: string | null
}

type PrivacyAction = "export" | "delete" | "redact"

type PrivacyRequestRecord = {
  request_id: string
  action: PrivacyAction
  status: string
}

const ACTION_META: Record<
  PrivacyAction,
  {
    title: string
    description: string
    icon: typeof FileDown
    badge: string
    enabled: boolean
  }
> = {
  export: {
    title: "Export Subject Data",
    description: "Create a privacy export request from the subject identifiers we can resolve today.",
    icon: FileDown,
    badge: "Ready",
    enabled: true,
  },
  delete: {
    title: "Delete Subject Data",
    description: "Create a scoped delete request. Current execution deletes chatbot rows only.",
    icon: Trash2,
    badge: "Partial",
    enabled: true,
  },
  redact: {
    title: "Redact Subject Data",
    description: "Create a scoped redaction request. Current execution redacts conversation content and chat labels while preserving records.",
    icon: EyeOff,
    badge: "Partial",
    enabled: true,
  },
}

export function PrivacyDashboard() {
  const router = useRouter()
  const [action, setAction] = useState<PrivacyAction>("export")
  const [email, setEmail] = useState("")
  const [externalId, setExternalId] = useState("")
  const [coreUserId, setCoreUserId] = useState("")
  const [chatbotUserId, setChatbotUserId] = useState("")
  const [includeCore, setIncludeCore] = useState(true)
  const [includeChatbot, setIncludeChatbot] = useState(true)
  const [deleteChatbot, setDeleteChatbot] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<PrivacyRequestRecord | null>(null)

  const meta = ACTION_META[action]
  const hasSubjectSelector = Boolean(email.trim() || externalId.trim() || coreUserId.trim() || chatbotUserId.trim())

  const requestBody = useMemo(() => {
    return {
      action,
      subject: {
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(externalId.trim() ? { external_id: externalId.trim() } : {}),
        ...(coreUserId.trim() ? { core_user_id: coreUserId.trim() } : {}),
        ...(chatbotUserId.trim() ? { chatbot_user_id: chatbotUserId.trim() } : {}),
      },
      include_core: includeCore,
      include_chatbot: includeChatbot,
      delete_chatbot: deleteChatbot,
      delete_core: false,
      redact_chatbot: includeChatbot,
      redact_core: includeCore,
    }
  }, [action, chatbotUserId, coreUserId, deleteChatbot, email, externalId, includeChatbot, includeCore])

  async function handleSubmit() {
    if (!meta.enabled || !hasSubjectSelector) return
    setIsSubmitting(true)
    setError(null)
    try {
      const sessionResponse = await fetch("/api/session-context", { cache: "no-store" })
      const session = (await sessionResponse.json()) as SessionContext
      if (!session.authenticated || !session.tenant_id) {
        throw new Error("You need an authenticated tenant session to create privacy requests.")
      }

      const response = await fetch(ROUTES.PRIVACY_CREATE_REQUEST, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tenant_id: session.tenant_id,
          ...(session.org_id ? { org_id: session.org_id } : {}),
          ...requestBody,
        }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        const detail = typeof payload?.detail === "string" ? payload.detail : "Unable to create privacy request."
        throw new Error(detail)
      }

      const createdRecord = payload as PrivacyRequestRecord
      setCreated(createdRecord)
      router.push(ROUTES.DASHBOARD_PRIVACY_REQUEST(createdRecord.request_id))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create privacy request.")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            <h1 className="text-3xl font-semibold tracking-tight">Privacy Requests</h1>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Create export and delete requests against the current privacy backend. Export is inventory-based today. Delete currently applies to chatbot data only.
          </p>
        </div>
        <Button variant="outline" onClick={() => created && router.push(ROUTES.DASHBOARD_PRIVACY_REQUEST(created.request_id))} disabled={!created}>
          Open Latest Request
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {(Object.entries(ACTION_META) as Array<[PrivacyAction, typeof ACTION_META[PrivacyAction]]>).map(([value, item]) => {
          const Icon = item.icon
          return (
            <button
              key={value}
              type="button"
              onClick={() => item.enabled && setAction(value)}
              className={`text-left ${item.enabled ? "" : "cursor-not-allowed opacity-75"}`}
              disabled={!item.enabled}
            >
              <Card className={value === action ? "border-primary" : ""}>
                <CardHeader className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Icon className="h-5 w-5 text-primary" />
                    <Badge variant={item.enabled ? "default" : "secondary"}>{item.badge}</Badge>
                  </div>
                  <div>
                    <CardTitle>{item.title}</CardTitle>
                    <CardDescription>{item.description}</CardDescription>
                  </div>
                </CardHeader>
              </Card>
            </button>
          )
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>{meta.title}</CardTitle>
            <CardDescription>{meta.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="privacy-email">Subject Email</Label>
                <Input id="privacy-email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="subject@servicegen.com" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="privacy-external-id">External User ID</Label>
                <Input id="privacy-external-id" value={externalId} onChange={(event) => setExternalId(event.target.value)} placeholder="keycloak-sub-or-external-id" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="privacy-core-user-id">Core User ID</Label>
                <Input id="privacy-core-user-id" value={coreUserId} onChange={(event) => setCoreUserId(event.target.value)} placeholder="UUID" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="privacy-chatbot-user-id">Chatbot User ID</Label>
                <Input id="privacy-chatbot-user-id" value={chatbotUserId} onChange={(event) => setChatbotUserId(event.target.value)} placeholder="UUID" />
              </div>
            </div>

            <Separator />

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Action</Label>
                <Select value={action} onValueChange={(value) => setAction(value as PrivacyAction)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="export">Export</SelectItem>
                    <SelectItem value="delete">Delete</SelectItem>
                    <SelectItem value="redact" disabled>
                      Redact (coming next)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {action === "export" || action === "redact" ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div className="space-y-1">
                    <div className="font-medium">{action === "export" ? "Include Core Data" : "Redact Core Data"}</div>
                    <div className="text-sm text-muted-foreground">
                      {action === "export"
                        ? "Resolve core user projections and conversation-linked inventory."
                        : "Redact core conversation message content and thread references while preserving records."}
                    </div>
                  </div>
                  <Switch checked={includeCore} onCheckedChange={setIncludeCore} />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div className="space-y-1">
                    <div className="font-medium">{action === "export" ? "Include Chatbot Data" : "Redact Chatbot Data"}</div>
                    <div className="text-sm text-muted-foreground">
                      {action === "export"
                        ? "Resolve chatbot user records and scoped chat/message inventory."
                        : "Redact chatbot message parts, attachments, and chat titles while keeping chat rows in place."}
                    </div>
                  </div>
                  <Switch checked={includeChatbot} onCheckedChange={setIncludeChatbot} />
                </div>
              </div>
            ) : null}

            {action === "delete" ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div className="space-y-1">
                    <div className="font-medium">Delete Chatbot Data</div>
                    <div className="text-sm text-muted-foreground">Currently deletes scoped chatbot chats and messages for the resolved subject.</div>
                  </div>
                  <Switch checked={deleteChatbot} onCheckedChange={setDeleteChatbot} />
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  Core delete is intentionally not enabled yet. This request flow is safe by default and keeps core delete off.
                </div>
              </div>
            ) : null}

            {error ? <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div> : null}

            <div className="flex items-center gap-3">
              <Button onClick={handleSubmit} disabled={isSubmitting || !meta.enabled || !hasSubjectSelector}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating Request
                  </>
                ) : (
                  <>
                    Create Privacy Request
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
              <div className="text-sm text-muted-foreground">At least one subject selector is required.</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Current Capability Boundary</CardTitle>
            <CardDescription>What this user-facing flow can do today.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <div>
              <div className="font-medium text-foreground">Export</div>
              <p>Creates a tracked export request and stores an inventory-based result summary.</p>
            </div>
            <div>
              <div className="font-medium text-foreground">Delete</div>
              <p>Creates a tracked delete request and currently deletes chatbot rows only.</p>
            </div>
            <div>
              <div className="font-medium text-foreground">Redact</div>
              <p>Planned next. It is visible here so the future request flow has a stable home, but the backend is not enabled yet.</p>
            </div>
            <Separator />
            <div>
              <div className="font-medium text-foreground">Next after this UI</div>
              <p>Real export payload assembly, core delete policy, and redact execution are still the next backend steps.</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
