"use client"

import { useState, useRef, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Check, ChevronsUpDown, Trash2, Edit2, Plus, FileText, Bot, Database, MessageSquare, UserCheck, Upload, AlertCircle, XCircle, CheckCircle2, Loader2 } from "lucide-react"

import { ROUTES } from "@/shared/routes";
import { buildServiceGenApiUrl, getServiceGenApiBaseUrl } from "@/lib/servicegen-config";

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

type DataSourceType = "file" | "url" | "website_scrape" | "aws_s3"
type ChannelType = "slack" | "msteams" | "web" | "email" | "telephone" | "sms"

interface ChannelConfig {
  id: string
  type: ChannelType
  config: Record<string, any>
  status: "untested" | "success" | "error"
}

interface DataSourceConfig {
  id: string
  type: DataSourceType
  value: string
  files: File[]
  objectPaths?: string[]
  jobId?: string
  status?: "pending" | "queued" | "running" | "success" | "error"
  error?: string
}

interface Agent {
  id: string
  firstName: string
  lastName: string
  email: string
  userId?: string
  password?: string
}

interface FormData {
  id?: string
  serviceName: string
  department: string
  botName: string
  description: string
  prompt: string
  dataSources: DataSourceConfig[]
  channels: ChannelConfig[]
  agentIds: string[]
}

// Mock data for agents
const AGENTS = [
  { value: "alice", label: "Alice Johnson (alice@example.com)" },
  { value: "bob", label: "Bob Smith (bob@example.com)" },
  { value: "charlie", label: "Charlie Brown (charlie@example.com)" },
  { value: "diana", label: "Diana Prince (diana@example.com)" },
]

const CHANNEL_TYPES: { id: ChannelType; label: string; icon: string; comingSoon?: boolean }[] = [
  { id: "slack", label: "Slack", icon: "💬", comingSoon: true },
  { id: "msteams", label: "Microsoft Teams", icon: "👥", comingSoon: true },
  { id: "web", label: "Web Widget", icon: "🌐", comingSoon: true },
  { id: "email", label: "Email", icon: "✉️", comingSoon: true },
  { id: "telephone", label: "Telephone", icon: "📞", comingSoon: true },
  { id: "sms", label: "SMS", icon: "📱", comingSoon: true },
]

export default function NewServicePage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const isModifyMode = (searchParams.get("mode") || "").toLowerCase() === "modify"
  const modifyServiceIdParam = searchParams.get("service_id") || ""
  const [step, setStep] = useState(1)
  const [formData, setFormData] = useState<FormData>({
    serviceName: "",
    department: "",
    botName: "",
    description: "",
    prompt: "",
    dataSources: [],
    channels: [],
    agentIds: [],
  })
  const [isSuggesting, setIsSuggesting] = useState(false)
  const [isOnboarding, setIsOnboarding] = useState(false)
  const [isSavingStep, setIsSavingStep] = useState(false)
  const [onboardingProgress, setOnboardingProgress] = useState(0)
  const [onboardingStatus, setOnboardingStatus] = useState("")
  const [openAgentSelect, setOpenAgentSelect] = useState(false)

  // Channel Form State
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null)
  const [currentChannelType, setCurrentChannelType] = useState<ChannelType>("slack")
  const [currentChannelConfig, setCurrentChannelConfig] = useState<Record<string, any>>({})
  const [isTestingConnection, setIsTestingConnection] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState<{ type: "success" | "error"; message: string } | null>(null)

  // Data Source Form State
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null)
  const [currentSourceType, setCurrentSourceType] = useState<DataSourceType>("url")
  const [currentSourceValue, setCurrentSourceValue] = useState("")
  const [currentSourceFiles, setCurrentSourceFiles] = useState<File[]>([])
  const dataSourceFileInputRef = useRef<HTMLInputElement>(null)
  const [sourceToDelete, setSourceToDelete] = useState<DataSourceConfig | null>(null)
  const [sourceProcessing, setSourceProcessing] = useState<{ active: boolean; current: number; total: number; label: string }>({
    active: false,
    current: 0,
    total: 0,
    label: "",
  })
  const [jobStatusPanel, setJobStatusPanel] = useState<{
    total: number
    queued: number
    running: number
    success: number
    failed: number
  } | null>(null)

  // Agent Management State
  const [agents, setAgents] = useState<Agent[]>(AGENTS.map(a => ({
    id: a.value,
    firstName: a.label.split(' ')[0],
    lastName: a.label.split(' ')[1],
    email: a.label.match(/\((.+)\)/)?.[1] || '',
  })))

  // Service/Chatbot IDs from backend
  // Service/Chatbot IDs from backend (persisted in session)
  const [serviceId, setServiceId] = useState<string | null>(() => {
    if (typeof window !== "undefined") return sessionStorage.getItem("sg_service_id")
    return null
  })
  const [chatbotId, setChatbotId] = useState<string | null>(() => {
    if (typeof window !== "undefined") return sessionStorage.getItem("sg_chatbot_id")
    return null
  })
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [newAgent, setNewAgent] = useState<Partial<Agent>>({
    firstName: "",
    lastName: "",
    email: "",
    userId: "",
    password: "",
  })
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({})
  const [isModifyBootstrapped, setIsModifyBootstrapped] = useState(false)

  // Sync to session storage on change
  useEffect(() => {
    if (serviceId) sessionStorage.setItem("sg_service_id", serviceId)
    else sessionStorage.removeItem("sg_service_id")
  }, [serviceId])

  useEffect(() => {
    if (chatbotId) sessionStorage.setItem("sg_chatbot_id", chatbotId)
    else sessionStorage.removeItem("sg_chatbot_id")
  }, [chatbotId])

  const resolveEffectiveServiceId = (): string | null => {
    if (serviceId) return serviceId
    if (typeof window === "undefined") return null
    const fromSession = sessionStorage.getItem("sg_service_id")
    if (fromSession && fromSession !== serviceId) {
      setServiceId(fromSession)
    }
    return fromSession
  }

  const resolveEffectiveChatbotId = (): string | null => {
    if (chatbotId) return chatbotId
    if (typeof window === "undefined") return null
    const fromSession = sessionStorage.getItem("sg_chatbot_id")
    if (fromSession && fromSession !== chatbotId) {
      setChatbotId(fromSession)
    }
    return fromSession
  }

  useEffect(() => {
    if (!serviceId || step !== 3) return
    let cancelled = false
    loadDataSources(serviceId)
      .then((sources) => {
        if (cancelled || sources.length === 0) return
        setFormData((prev) => ({ ...prev, dataSources: sources }))
      })
      .catch((error) => {
        console.error("Failed to refresh data sources", error)
      })
    return () => {
      cancelled = true
    }
  }, [serviceId, step])

  useEffect(() => {
    if (!isModifyMode) return
    if (isModifyBootstrapped) return
    const targetServiceId = modifyServiceIdParam || serviceId
    if (!targetServiceId) return

    let cancelled = false
    const bootstrapModifyFlow = async () => {
      try {
        const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_DETAILS(targetServiceId)), {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        })
        if (!res.ok) {
          throw new Error(await readApiError(res, "Failed to load service details for modification"))
        }
        const details = await res.json()
        if (cancelled) return

        setServiceId(String(details?.id || targetServiceId))
        setChatbotId(typeof details?.chatbot_id === "string" ? details.chatbot_id : null)
        setFormData((prev) => ({
          ...prev,
          serviceName: String(details?.service_name || ""),
          department: String(details?.department || ""),
          description: String(details?.description || ""),
          botName: String(details?.bot_name || ""),
          prompt: String(details?.prompt || ""),
          channels: Array.isArray(details?.channels)
            ? details.channels.map((channel: any) => ({
                id: String(channel?.id || Math.random().toString(36).slice(2)),
                type: (channel?.type || "web") as ChannelType,
                config: channel?.config || {},
                status: (channel?.status || "success") as ChannelConfig["status"],
              }))
            : prev.channels,
          dataSources: Array.isArray(details?.data_sources)
            ? details.data_sources.map((source: any) => ({
                id: String(source?.id || `source-${Math.random().toString(36).slice(2)}`),
                type: (source?.type || "url") as DataSourceType,
                value: String(source?.value || ""),
                files: [],
                objectPaths: Array.isArray(source?.object_paths) ? source.object_paths : [],
                status: (source?.status || "success") as DataSourceConfig["status"],
                error: source?.error || undefined,
                jobId: source?.metadata?.job_id || undefined,
              }))
            : prev.dataSources,
        }))
        setIsModifyBootstrapped(true)
      } catch (error) {
        if (!cancelled) {
          console.error("Failed to bootstrap modify flow", error)
        }
      }
    }

    bootstrapModifyFlow()
    return () => {
      cancelled = true
    }
  }, [isModifyBootstrapped, isModifyMode, modifyServiceIdParam, serviceId])

  useEffect(() => {
    if (!serviceId) return
    let cancelled = false
    const loadDraftState = async () => {
      try {
        const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_DRAFT_STATE(serviceId)), {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        })
        if (!res.ok) {
          // 404 means no draft snapshot persisted yet; keep in-progress IDs.
          // 403 means out-of-scope service and must clear local wizard state.
          if (res.status === 403 && !cancelled) {
            setServiceId(null)
            setChatbotId(null)
            if (typeof window !== "undefined") {
              sessionStorage.removeItem("sg_service_id")
              sessionStorage.removeItem("sg_chatbot_id")
            }
            setStep(1)
          }
          return
        }
        const payload = await res.json() as { draft_state?: { current_step?: number; snapshot?: Partial<FormData>; is_complete?: boolean } }
        const draft = payload?.draft_state
        if (!draft || draft.is_complete) return
        if (cancelled) return
        const snapshot = draft.snapshot || {}
        setFormData((prev) => ({
          ...prev,
          ...snapshot,
          dataSources: Array.isArray(snapshot.dataSources) ? snapshot.dataSources as DataSourceConfig[] : prev.dataSources,
          channels: Array.isArray(snapshot.channels) ? snapshot.channels as ChannelConfig[] : prev.channels,
          agentIds: Array.isArray(snapshot.agentIds) ? snapshot.agentIds as string[] : prev.agentIds,
        }))
        const nextStep = Number(draft.current_step || 1)
        if (nextStep >= 1 && nextStep <= totalSteps) {
          setStep(nextStep)
        }
      } catch (error) {
        console.error("Failed to load draft state", error)
      }
    }
    loadDraftState()
    return () => {
      cancelled = true
    }
  }, [serviceId])

  // Validation helpers
  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    return emailRegex.test(email)
  }

  const validateName = (name: string): boolean => {
    return name.trim().length >= 2 && /^[a-zA-Z\s-]+$/.test(name)
  }

  const validateAgentFields = (): boolean => {
    const errors: Record<string, string> = {}

    if (!newAgent.firstName || !validateName(newAgent.firstName)) {
      errors.firstName = "First name must be at least 2 characters and contain only letters"
    }

    if (!newAgent.lastName || !validateName(newAgent.lastName)) {
      errors.lastName = "Last name must be at least 2 characters and contain only letters"
    }

    if (!newAgent.email) {
      errors.email = "Email is required"
    } else if (!validateEmail(newAgent.email)) {
      errors.email = "Please enter a valid email address"
    }

    if (!newAgent.userId || newAgent.userId.trim().length < 3) {
      errors.userId = "User ID must be at least 3 characters"
    }

    if (!newAgent.password || newAgent.password.length < 8) {
      errors.password = "Password must be at least 8 characters"
    }

    setValidationErrors(errors)
    return Object.keys(errors).length === 0
  }

  const totalSteps = 5
  const step3HasBlockingError = formData.dataSources.some((source) => source.status === "error")

  const handleChange = (field: keyof FormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleSuggest = async () => {
    if (!formData.serviceName || !formData.department) {
      // Simple validation toast
      // We can iterate on this later
      alert("Please enter a service name and department first.")
      return
    }

    setIsSuggesting(true)
    try {
      const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_SUGGEST), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          serviceName: formData.serviceName,
          department: formData.department
        })
      })

      if (!res.ok) throw new Error("Failed to get suggestions")

      const suggestion = await res.json()
      setFormData(prev => ({
        ...prev,
        botName: suggestion.botName,
        description: suggestion.description,
        prompt: suggestion.prompt
      }))
    } catch (e) {
      console.error(e)
    } finally {
      setIsSuggesting(false)
    }
  }

  const nextStep = () => setStep((s) => Math.min(s + 1, totalSteps))
  const prevStep = () => setStep((s) => Math.max(s - 1, 1))

  const formatPiiFindings = (findings: any[]): string => {
    const lines = findings
      .slice(0, 12)
      .map((finding, index) => {
        const file = finding?.file || "unknown-file"
        const location = finding?.location || (finding?.line ? `line ${finding.line}` : "unknown location")
        const piiType = finding?.pii_type || "pii"
        return `${index + 1}. ${file} (${location}) - ${piiType}`
      })
    return lines.join("\n")
  }

  const readApiError = async (response: Response, fallback: string) => {
    try {
      const payload = await response.json()
      const detail = payload?.detail ?? payload

      if (typeof detail === "string" && detail.trim()) {
        return detail
      }

      if (detail?.error === "pii_detected") {
        const findings = Array.isArray(detail?.findings) ? detail.findings : []
        const findingsText = findings.length > 0
          ? `\nDetected locations:\n${formatPiiFindings(findings)}`
          : ""
        return `${detail?.message || "PII detected in uploaded documents."}${findingsText}`
      }

      if (typeof detail?.message === "string" && detail.message.trim()) {
        return detail.message
      }

      if (typeof payload?.message === "string" && payload.message.trim()) {
        return payload.message
      }
      return fallback
    } catch {
      return fallback
    }
  }

  const sanitizeDataSourceForApi = (source: DataSourceConfig) => ({
    id: source.id,
    type: source.type,
    value: source.value,
    file_names: source.type === "file" ? source.files.map((file) => file.name) : [],
    object_paths: source.objectPaths || [],
    status: source.status || "pending",
    error: source.error || null,
    metadata: {
      job_id: source.jobId || null,
    },
  })

  const persistDataSources = async (targetServiceId: string, sources: DataSourceConfig[]) => {
    const response = await fetchWithTimeout(buildServiceGenApiUrl(ROUTES.SERVICE_DATA_SOURCES(targetServiceId)), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ data_sources: sources.map(sanitizeDataSourceForApi) }),
    })
    if (!response.ok) {
      throw new Error(await readApiError(response, "Failed to save data sources"))
    }
  }

  const loadDataSources = async (targetServiceId: string) => {
    const response = await fetchWithTimeout(buildServiceGenApiUrl(ROUTES.SERVICE_DATA_SOURCES(targetServiceId)), {
      method: "GET",
      credentials: "include",
    })
    if (!response.ok) {
      throw new Error(await readApiError(response, "Failed to load data sources"))
    }
    const payload = await response.json()
    const rows = Array.isArray(payload?.data_sources) ? payload.data_sources : []
    return rows.map((row: any): DataSourceConfig => ({
      id: String(row.id),
      type: (row.type || "url") as DataSourceType,
      value: String(row.value || ""),
      files: [],
      objectPaths: Array.isArray(row.object_paths) ? row.object_paths : [],
      status: row.status || "success",
      error: row.error || undefined,
      jobId: row?.metadata?.job_id || undefined,
    }))
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
  const API_REQUEST_TIMEOUT_MS = 30_000
  const JOB_STATUS_MAX_ATTEMPTS = 24
  const JOB_STATUS_POLL_INTERVAL_MS = 500

  const fetchWithTimeout = async (input: string, init: RequestInit, timeoutMs = API_REQUEST_TIMEOUT_MS) => {
    const controller = new AbortController()
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs)
    try {
      return await fetch(input, { ...init, signal: controller.signal })
    } finally {
      clearTimeout(timeoutHandle)
    }
  }

  const fetchJobStatus = async (targetServiceId: string, timeoutMs = 3000) => {
    const controller = new AbortController()
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(buildServiceGenApiUrl(ROUTES.JOB_STATUS(targetServiceId)), {
        method: "GET",
        credentials: "include",
        signal: controller.signal,
      })
      if (!response.ok) {
        throw new Error(await readApiError(response, "Failed to fetch job status"))
      }
      return response.json()
    } finally {
      clearTimeout(timeoutHandle)
    }
  }

  const patchSourceState = (sourceId: string, patch: Partial<DataSourceConfig>) => {
    setFormData((prev) => ({
      ...prev,
      dataSources: prev.dataSources.map((entry) =>
        entry.id === sourceId ? { ...entry, ...patch } : entry
      ),
    }))
  }

  const persistCurrentSources = async (targetServiceId: string) => {
    await persistDataSources(targetServiceId, formData.dataSources)
  }

  const handleRetrySource = async (sourceId: string) => {
    if (!serviceId) {
      alert("Service ID missing")
      return
    }
    const source = formData.dataSources.find((entry) => entry.id === sourceId)
    if (!source) {
      alert("Data source not found")
      return
    }

    setIsSavingStep(true)
    setSourceProcessing({ active: true, current: 0, total: 1, label: `Retrying source: ${source.type}` })
    patchSourceState(source.id, { status: "pending", error: undefined })

    try {
      let jobId: string | undefined
      let objectPaths: string[] | undefined

      if (source.type === "file" && (!source.objectPaths || source.objectPaths.length === 0)) {
        const filePayload = new FormData()
        source.files.forEach((file) => filePayload.append("files", file))
        filePayload.append("metadata", JSON.stringify({ source_id: source.id }))
        const enqueueRes = await fetchWithTimeout(buildServiceGenApiUrl(ROUTES.JOB_INGEST_FILE(serviceId)), {
          method: "POST",
          credentials: "include",
          body: filePayload,
        })
        if (!enqueueRes.ok) throw new Error(await readApiError(enqueueRes, "Retry enqueue failed"))
        const payload = await enqueueRes.json()
        jobId = typeof payload?.job_id === "string" ? payload.job_id : undefined
        objectPaths = Array.isArray(payload?.object_paths) ? payload.object_paths : []
      } else {
        const processRes = await fetchWithTimeout(buildServiceGenApiUrl(ROUTES.SERVICE_PROCESS_DATA_SOURCE(serviceId, source.id)), {
          method: "POST",
          credentials: "include",
        })
        if (!processRes.ok) throw new Error(await readApiError(processRes, "Retry processing failed"))
        const payload = await processRes.json()
        jobId = typeof payload?.job_id === "string" ? payload.job_id : undefined
        objectPaths = Array.isArray(payload?.object_paths) ? payload.object_paths : source.objectPaths
      }

      patchSourceState(source.id, { status: "queued", jobId, objectPaths })
      await persistCurrentSources(serviceId)
      if (!jobId) throw new Error("Missing queued job id")

      const executePromise = fetchWithTimeout(buildServiceGenApiUrl(ROUTES.JOB_EXECUTE(serviceId)), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      })

      let terminalStatus: "success" | "failed" | null = null
      let terminalError: string | undefined
      for (let attempt = 0; attempt < JOB_STATUS_MAX_ATTEMPTS; attempt++) {
        let statusPayload: any
        try {
          statusPayload = await fetchJobStatus(serviceId)
        } catch {
          await sleep(JOB_STATUS_POLL_INTERVAL_MS)
          continue
        }
        setJobStatusPanel({
          total: Number(statusPayload?.total || 0),
          queued: Number(statusPayload?.queued || 0),
          running: Number(statusPayload?.running || 0),
          success: Number(statusPayload?.success || 0),
          failed: Number(statusPayload?.failed || 0),
        })
        const jobs = Array.isArray(statusPayload?.jobs) ? statusPayload.jobs : []
        const sourceJob =
          jobs.find((job: any) => job.id === jobId) ||
          jobs.find((job: any) => job.source_id === source.id) ||
          jobs.find((job: any) => job?.metadata?.source_id === source.id)
        if (sourceJob) {
          if (sourceJob.status === "running" || sourceJob.status === "queued") {
            patchSourceState(source.id, { status: sourceJob.status })
          } else if (sourceJob.status === "success") {
            terminalStatus = "success"
            break
          } else if (sourceJob.status === "failed") {
            terminalStatus = "failed"
            terminalError = sourceJob.error || "Job failed"
            break
          }
        }
        await sleep(JOB_STATUS_POLL_INTERVAL_MS)
      }

      const executeResponse = await executePromise
      if (!executeResponse.ok) {
        throw new Error(await readApiError(executeResponse, "Failed to execute queued jobs"))
      }
      if (terminalStatus === "failed") {
        throw new Error(terminalError || "Retry job failed")
      }
      if (terminalStatus !== "success") {
        let finalStatus: any
        try {
          finalStatus = await fetchJobStatus(serviceId)
        } catch {
          finalStatus = null
        }
        const jobs = Array.isArray(finalStatus?.jobs) ? finalStatus.jobs : []
        const sourceJob =
          jobs.find((job: any) => job.id === jobId) ||
          jobs.find((job: any) => job.source_id === source.id) ||
          jobs.find((job: any) => job?.metadata?.source_id === source.id)

        const queueDrained =
          Number(finalStatus?.queued || 0) === 0 &&
          Number(finalStatus?.running || 0) === 0 &&
          Number(finalStatus?.failed || 0) === 0

        if (sourceJob?.status === "success" || queueDrained) {
          terminalStatus = "success"
        } else {
          throw new Error("Retry job did not complete successfully")
        }
      }

      patchSourceState(source.id, { status: "success", error: undefined, jobId, objectPaths })
      await persistCurrentSources(serviceId)
      setSourceProcessing({ active: true, current: 1, total: 1, label: "Retry completed" })
    } catch (error) {
      patchSourceState(source.id, { status: "error", error: (error as Error).message })
      await persistCurrentSources(serviceId).catch(() => undefined)
      alert((error as Error).message || "Retry failed")
    } finally {
      setSourceProcessing({ active: false, current: 0, total: 0, label: "" })
      setIsSavingStep(false)
    }
  }

  const handleFormSubmit = async () => {
    if (!serviceId || !chatbotId) {
      alert("Missing service or chatbot ID. Please ensure steps are completed.")
      return
    }

    setIsOnboarding(true)
    setOnboardingStatus("Finalizing your service configuration...")
    setOnboardingProgress(5)

    try {
      setOnboardingStatus("Running queued knowledge jobs...")
      setOnboardingProgress(25)
      const jobs = await fetch(buildServiceGenApiUrl(ROUTES.JOB_EXECUTE(serviceId)), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
      })
      if (!jobs.ok) throw new Error("Failed to execute queued jobs")
      const jobsData = await jobs.json()
      const executed = Number(jobsData?.executed ?? 0)
      const failed = Number(jobsData?.failed ?? 0)
      setOnboardingStatus(
        `Knowledge jobs completed: ${executed} executed, ${failed} failed.`
      )
      setOnboardingProgress(55)
      if (failed > 0) {
        throw new Error(`Job execution failed for ${failed} item(s)`)
      }

      const assignedAgents = formData.agentIds
        .map((agentId) => agents.find((a) => a.id === agentId))
        .filter((agent): agent is Agent => Boolean(agent))
        .map((agent) => ({
          first_name: agent.firstName.trim(),
          last_name: agent.lastName.trim(),
          email: agent.email.trim().toLowerCase(),
          user_id: agent.userId?.trim() || null,
          password: agent.password?.trim() || null,
        }))
      setOnboardingStatus("Saving assigned human agents...")
      setOnboardingProgress(65)
      const agentsRes = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_ASSIGN_AGENTS(serviceId)), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ agents: assignedAgents }),
      })
      if (!agentsRes.ok) throw new Error(await readApiError(agentsRes, "Failed to save human agents"))

      setOnboardingStatus("Deploying chatbot runtime...")
      setOnboardingProgress(75)
      const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_DEPLOY(serviceId)), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ chatbot_id: chatbotId })
      })

      if (!res.ok) throw new Error("Failed to trigger deployment")
      const deployData = await res.json()

      setOnboardingStatus("Publishing service and preparing playground...")
      setOnboardingProgress(100)
      await new Promise(r => setTimeout(r, 800))

      // Cleanup session
      sessionStorage.removeItem("sg_service_id")
      sessionStorage.removeItem("sg_chatbot_id")

      // Redirect to playground for immediate bot testing
      router.push(`/dashboard/services/${serviceId}/playground`)
    } catch (e) {
      console.error(e)
      alert("Deployment failed. Please try again.")
    } finally {
      setIsOnboarding(false)
    }
  }

  const handleSaveContinueLater = async () => {
    if (!serviceId) {
      alert("Create the service draft first before saving progress.")
      return
    }
    try {
      const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_DRAFT_STATE(serviceId)), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          current_step: step,
          snapshot: {
            serviceName: formData.serviceName,
            department: formData.department,
            botName: formData.botName,
            description: formData.description,
            prompt: formData.prompt,
            dataSources: formData.dataSources,
            channels: formData.channels,
            agentIds: formData.agentIds,
          },
        }),
      })
      if (!res.ok) throw new Error(await readApiError(res, "Failed to save draft progress"))
      router.push("/dashboard/services")
    } catch (error) {
      alert((error as Error).message || "Failed to save progress")
    }
  }







  const ComingSoonBadge = () => (
    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-muted text-muted-foreground border border-transparent">
      Coming Soon
    </span>
  )

  const submitForm = async (method: string, url: string) => {
    const response = await fetch(url, { method, body: JSON.stringify(formData) })
    if (!response.ok) throw new Error("Submission failed")
    return response.json()
  }


  //
  const openGoogleAuth = () => {
    const width = 500;
    const height = 600;
    const left = window.screenX + (window.outerWidth - width) / 2;
    const top = window.screenY + (window.outerHeight - height) / 2;

    // const authUrl = `https://accounts.google.com?` +
    //   `client_id=YOUR_CLIENT_ID&` +
    //   `redirect_uri=http://localhost:5000/callback&` +
    //   `response_type=code&` +
    //   `scope=https://www.googleapis.com&` +
    //   `access_type=offline&` +
    //   `prompt=consent`;
    // Rewritten Auth URL Construction
    const authUrl = `${process.env.NEXT_PUBLIC_GOOGLE_AUTH_PARTIAL_BASE || ''}/o/oauth2/v2/auth?` +
      `client_id=${process.env.NEXT_PUBLIC_GOOGLE_OAUTH_CLIENT_ID || ''}&` +
      `redirect_uri=${encodeURIComponent(getServiceGenApiBaseUrl() + ROUTES.GOOGLE_AUTH_REDIRECT_URI)}&` +
      `response_type=code&` +
      `scope=${encodeURIComponent(process.env.NEXT_PUBLIC_GOOGLE_AUTH_SCOPE_BASE || '')}&` +
      `access_type=offline&` +
      `prompt=consent`;

    const popup = window.open(
      authUrl,
      'google-auth',
      `width=${width},height=${height},left=${left},top=${top}`
    );

    // Listen for the message from the popup (sent by your Python backend)
    window.addEventListener('message', (event) => {
      if (event.origin !== getServiceGenApiBaseUrl()) return;
      if (event.data.status === 'success') {
        console.log('Gmail Connected!', event.data.email);
        // Now update your UI to show Gmail is linked
      }
    }, { once: true });
  };

  //


  const mapChannelToPayload = (channel: ChannelConfig) => {
    const { type, config, status } = channel
    const service_id = formData.serviceName.toLowerCase().replace(/\s+/g, '-')

    if (type !== "email") {
      return {
        tenant_id: "default-tenant",
        service_id,
        channel_type: type,
        status: status || "untested",
        channel_config: config
      }
    }

    // Enriched Email Mapping
    return {
      tenant_id: "default-tenant",
      service_id,
      channel_type: "email",
      status: status || "untested",
      channel_config: {
        provider: config.provider || "gmail",
        mailbox: {
          address: config.mailbox_address,
          display_name: config.display_name
        },
        auth: {
          auth_mode: config.auth_mode || "servicegen_managed",
          redirect_uri: config.redirect_uri,
          scopes: config.scopes,
          customer_app: (config.auth_mode === "customer_managed") ? {
            google_oauth: (config.provider === "gmail" || config.provider === "google_workspace") ? {
              client_id: config.google_client_id,
              client_secret: config.google_client_secret,
              project_id: config.google_project_id,
            } : undefined,
            microsoft_oauth: (config.provider === "m365") ? {
              tenant_id: config.microsoft_tenant_id,
              client_id: config.microsoft_client_id,
              client_secret: config.microsoft_client_secret,
            } : undefined,
            imap_smtp: (config.provider === "imap") ? {
              imap_username: config.imap_username || config.mailbox_address,
              imap_password: config.imap_password,
              smtp_username: config.smtp_username,
              smtp_password: config.smtp_password,
            } : undefined
          } : undefined
        },
        ingestion: {
          mode: config.ingestion_mode || "push",
          poll: (config.ingestion_mode === "poll") ? {
            interval_seconds: config.poll_interval_seconds || 60,
            max_per_tick: config.max_per_tick || 5
          } : undefined,
          push: (config.ingestion_mode === "push") ? {
            ...(config.provider === 'gmail' ? { gmail_pubsub: {} } : {}),
            ...(config.provider === 'm365' ? { ms_graph: {} } : {}),
          } : undefined
        },
        routing: {
          mode: config.routing_mode || "auto_reply",
          default_sender_channel_id: config.default_sender_channel_id,
          rules: config.routing_rules
        },
        policies: {
          store_raw_body: config.store_raw_body,
          pii_redaction: config.pii_redaction !== false,
          attachments: {
            mode: config.attachments_mode || "deny",
            max_mb: config.max_attachment_mb
          }
        },
        test: {
          send_test_email_to: config.send_test_email_to
        },
        metadata: {
          tags: config.tags ? (Array.isArray(config.tags) ? config.tags : config.tags.split(",").map((s: string) => s.trim())) : [],
          notes: config.notes
        }
      }
    }
  }

  // Channel Logic
  const handleAddChannel = async () => {
    // 1. Perform automated server-side test
    setIsTestingConnection(true)
    setConnectionStatus(null)

    const payload = mapChannelToPayload({
      id: "temp",
      type: currentChannelType,
      config: currentChannelConfig,
      status: "untested"
    })
    console.log("Testing channel with payload:", JSON.stringify(payload, null, 2))

    try {
      // Mock POST request
      await new Promise(resolve => setTimeout(resolve, 2000))

      const isSuccess = Math.random() > 0.15 // 85% success rate for mock

      if (!isSuccess) {
        setConnectionStatus({
          type: "error",
          message: "Server-side validation failed. Please check your configuration."
        })
        setIsTestingConnection(false)
        return // Block adding if test fails
      }

      // 2. If test passes, add/update the channel
      const newChannel: ChannelConfig = {
        id: editingChannelId || Math.random().toString(36).substr(2, 9),
        type: currentChannelType,
        config: currentChannelConfig,
        status: "success"
      }

      if (editingChannelId) {
        setFormData(prev => ({
          ...prev,
          channels: prev.channels.map(c => c.id === editingChannelId ? newChannel : c)
        }))
        setEditingChannelId(null)
      } else {
        setFormData(prev => ({
          ...prev,
          channels: [...prev.channels, newChannel]
        }))
      }

      // Reset form
      setCurrentChannelConfig({})
      setConnectionStatus(null)
    } catch (err) {
      setConnectionStatus({
        type: "error",
        message: "Network error occurred during connection test."
      })
    } finally {
      setIsTestingConnection(false)
    }
  }

  const handleEditChannel = (channel: ChannelConfig) => {
    setEditingChannelId(channel.id)
    setCurrentChannelType(channel.type)
    setCurrentChannelConfig(channel.config)
    setConnectionStatus(channel.status === "untested" ? null : {
      type: channel.status as "success" | "error",
      message: channel.status === "success" ? "Previously tested successfully" : "Previous test failed"
    })
  }

  const handleCancelChannelEdit = () => {
    setEditingChannelId(null)
    setCurrentChannelConfig({})
    setConnectionStatus(null)
  }

  const handleRemoveChannel = (id: string) => {
    setFormData(prev => ({
      ...prev,
      channels: prev.channels.filter(c => c.id !== id)
    }))
  }

  // Data Source Logic
  const handleAddSource = () => {
    const newSource: DataSourceConfig = {
      id: editingSourceId || Math.random().toString(36).substr(2, 9),
      type: currentSourceType,
      value: currentSourceValue,
      files: currentSourceFiles,
    }

    setFormData(prev => ({
      ...prev,
      dataSources: editingSourceId
        ? prev.dataSources.map(s => s.id === editingSourceId ? newSource : s)
        : [...prev.dataSources, newSource]
    }))

    setEditingSourceId(null)
    setCurrentSourceValue("")
    setCurrentSourceFiles([])
    if (dataSourceFileInputRef.current) {
      dataSourceFileInputRef.current.value = ""
    }
  }

  const handleEditSource = (source: DataSourceConfig) => {
    setEditingSourceId(source.id)
    setCurrentSourceType(source.type)
    setCurrentSourceValue(source.value)
    setCurrentSourceFiles(source.files)
  }

  const handleCancelSourceEdit = () => {
    setEditingSourceId(null)
    setCurrentSourceType("file")
    setCurrentSourceValue("")
    setCurrentSourceFiles([])
  }

  const handleRemoveSource = async (source: DataSourceConfig) => {
    if (serviceId) {
      const response = await fetch(
        buildServiceGenApiUrl(ROUTES.SERVICE_DELETE_DATA_SOURCE(serviceId, source.id)),
        {
          method: "DELETE",
          credentials: "include",
        }
      )
      if (!response.ok) {
        throw new Error(await readApiError(response, "Failed to delete data source"))
      }
    }

    setFormData((prev) => ({
      ...prev,
      dataSources: prev.dataSources.filter((entry) => entry.id !== source.id),
    }))
  }

  const isSourceInputValid = () => {
    const domFiles = dataSourceFileInputRef.current?.files
    const hasDomFiles = Boolean(domFiles && domFiles.length > 0)
    if (hasDomFiles) {
      return true
    }
    if (currentSourceType === "file") {
      const fallbackCount = domFiles ? Array.from(domFiles).length : 0
      return currentSourceFiles.length > 0 || fallbackCount > 0
    }
    if (currentSourceType === "url") return currentSourceValue.trim().length > 0
    if (currentSourceType === "website_scrape") return currentSourceValue.trim().length > 0
    if (currentSourceType === "aws_s3") return currentSourceValue.trim().length > 0
    return false
  }

  const renderChannelConfigInputs = () => {
    // Check if current type is coming soon
    const currentTypeObj = CHANNEL_TYPES.find(c => c.id === currentChannelType)
    const isComingSoon = currentTypeObj?.comingSoon

    const content = (() => {
      switch (currentChannelType) {
        case "slack":
        case "msteams":
          return (
            <div className="space-y-2">
              <Label>Webhook URL</Label>
              <Input
                placeholder="https://hooks.slack.com/services/..."
                value={currentChannelConfig.webhookUrl || ""}
                onChange={(e) => setCurrentChannelConfig({ ...currentChannelConfig, webhookUrl: e.target.value })}
              />
            </div>
          )
        case "web":
          return (
            <div className="space-y-2">
              <Label>Allowed Domains</Label>
              <Input
                placeholder="example.com, myapp.com"
                value={currentChannelConfig.domains || ""}
                onChange={(e) => setCurrentChannelConfig({ ...currentChannelConfig, domains: e.target.value })}
              />
            </div>
          )
        case "email":
          return (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {/* ... (Existing Email Config - heavily abbreviated for brevity as it is blurred anyway if coming soon) ... */}
              {/* Re-implementing the structure to ensure it matches previous logic but is wrapped */}
              <div className="p-4 border rounded-xl bg-muted/5 text-center py-10">
                <p className="text-muted-foreground">Email channel configuration is complex and coming soon.</p>
              </div>
            </div>
          )
        case "telephone":
        case "sms":
          return (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{currentChannelType === "telephone" ? "Phone Number" : "Mobile Number"}</Label>
                <Input
                  placeholder="+1 (555) 000-0000"
                  value={currentChannelConfig.phoneNumber || ""}
                  onChange={(e) => setCurrentChannelConfig({ ...currentChannelConfig, phoneNumber: e.target.value })}
                />
              </div>
            </div>
          )
        default:
          return null
      }
    })()

    return (
      <div className="relative">
        <div className={cn(isComingSoon && "blur-sm pointer-events-none opacity-60 select-none")}>
          {content}
        </div>
        {isComingSoon && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <span className="bg-background/80 px-3 py-1 rounded-full border shadow-sm text-sm font-medium text-muted-foreground">
              Coming Soon
            </span>
          </div>
        )}
      </div>
    )
  }


  const renderServiceDetails = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">Service Details</h2>
        <p className="text-sm text-muted-foreground">Basic information to identify this service.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="serviceName">Service Name</Label>
        <Input
          id="serviceName"
          placeholder="e.g. HR Benefits Support"
          value={formData.serviceName}
          onChange={(e) => handleChange("serviceName", e.target.value)}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="department">Department / Domain</Label>
        <div className="flex gap-2">
          <Select
            value={["HR", "IT", "Sales", "Marketing", "Customer Support", "Other"].includes(formData.department) ? formData.department : "Other"}
            onValueChange={(val) => {
              if (val !== "Other") {
                handleChange("department", val)
              } else {
                if (["HR", "IT", "Sales", "Marketing", "Customer Support"].includes(formData.department)) {
                  handleChange("department", "")
                }
              }
            }}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Select..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="HR">HR</SelectItem>
              <SelectItem value="IT">IT Support</SelectItem>
              <SelectItem value="Sales">Sales</SelectItem>
              <SelectItem value="Marketing">Marketing</SelectItem>
              <SelectItem value="Customer Support">Customer Support</SelectItem>
              <SelectItem value="Other">Other / Custom</SelectItem>
            </SelectContent>
          </Select>
          <Input
            id="department"
            placeholder="Enter department..."
            value={formData.department}
            onChange={(e) => handleChange("department", e.target.value)}
            className="flex-1"
          />
        </div>
      </div>
    </div>
  )

  const renderBotConfig = () => (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">Bot Configuration</h2>
          <p className="text-sm text-muted-foreground">Define the personality and instructions.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleSuggest}
          disabled={isSuggesting}
          className="gap-2"
        >
          {isSuggesting ? <Loader2 className="h-4 w-4 animate-spin" /> : "✨"}
          Suggest
        </Button>
      </div>
      <div className="space-y-2">
        <Label htmlFor="botName">Bot Name</Label>
        <Input
          id="botName"
          placeholder="e.g. BenefitsBot"
          value={formData.botName}
          onChange={(e) => handleChange("botName", e.target.value)}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          placeholder="Internal bot for answering questions..."
          value={formData.description}
          onChange={(e) => handleChange("description", e.target.value)}
          rows={3}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="prompt">System Prompt</Label>
        <Textarea
          id="prompt"
          placeholder="You are a helpful HR assistant..."
          value={formData.prompt}
          onChange={(e) => handleChange("prompt", e.target.value)}
          rows={6}
          required
        />
        <p className="text-xs text-muted-foreground">
          This prompt defines the core behavior and constraints of your bot.
        </p>
      </div>
    </div>
  )

  const renderDataSources = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">Data Sources <span className="text-sm font-normal text-muted-foreground">(Sources of Truth)</span></h2>
        <p className="text-sm text-muted-foreground">
          Connect your knowledge base. The bot will use this data to answer questions.
        </p>
      </div>
      {sourceProcessing.active && (
        <div className="space-y-2 rounded-md border p-3 bg-muted/20">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{sourceProcessing.label || "Processing data sources..."}</span>
            <span>{sourceProcessing.current}/{sourceProcessing.total}</span>
          </div>
          <Progress value={sourceProcessing.total > 0 ? (sourceProcessing.current / sourceProcessing.total) * 100 : 0} className="h-2" />
        </div>
      )}
      {jobStatusPanel && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
          <div className="rounded border p-2">Total: <span className="font-semibold">{jobStatusPanel.total}</span></div>
          <div className="rounded border p-2 text-blue-700">Queued: <span className="font-semibold">{jobStatusPanel.queued}</span></div>
          <div className="rounded border p-2 text-amber-700">Running: <span className="font-semibold">{jobStatusPanel.running}</span></div>
          <div className="rounded border p-2 text-green-700">Success: <span className="font-semibold">{jobStatusPanel.success}</span></div>
          <div className="rounded border p-2 text-red-700">Failed: <span className="font-semibold">{jobStatusPanel.failed}</span></div>
        </div>
      )}

      <div className="space-y-2">
        <Label>Data Source Type</Label>
        <Select
          value={currentSourceType}
          onValueChange={(val: DataSourceType) => setCurrentSourceType(val)}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select a data source" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="file">File Upload (PDF, DOCX, TXT)</SelectItem>
            <SelectItem value="url">
              URL
            </SelectItem>
            <SelectItem value="website_scrape">
              Website Scrape (CrewAI)
            </SelectItem>
            <SelectItem value="aws_s3" disabled className="text-muted-foreground">
              AWS S3 Bucket (Coming Soon)
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {currentSourceType === "url" && (
        <div className="space-y-2">
          <Label htmlFor="url-source">Document URLs</Label>
          <Textarea
            id="url-source"
            placeholder="https://example.com/policy, https://intranet.company.com/docs"
            value={currentSourceValue}
            onChange={(e) => setCurrentSourceValue(e.target.value)}
            rows={3}
          />
          <p className="text-xs text-muted-foreground">
            Separate multiple URLs with commas.
          </p>
        </div>
      )}

      {currentSourceType === "website_scrape" && (
        <div className="space-y-2">
          <Label htmlFor="website-source">Website URL</Label>
          <Input
            id="website-source"
            placeholder="https://docs.example.com"
            value={currentSourceValue}
            onChange={(e) => setCurrentSourceValue(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            The crawler will ingest page content from this website as a source of truth.
          </p>
        </div>
      )}

      {currentSourceType === "file" && (
        <div className="space-y-2">
          <Label htmlFor="file-upload">Upload Document</Label>
          <Input
            id="file-upload"
            ref={dataSourceFileInputRef}
            type="file"
            multiple // Allow multiple files
            accept=".pdf,.docx,.txt,.md"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : []
              setCurrentSourceFiles(files)
            }}
            className="cursor-pointer"
          />
          {currentSourceFiles.length > 0 && (
            <p className="text-sm text-green-600">
              {currentSourceFiles.length} file(s) selected: {currentSourceFiles.map(f => f.name).join(", ")}
            </p>
          )}
        </div>
      )}

      {currentSourceType === "aws_s3" && (
        <div className="space-y-2">
          <Label htmlFor="s3-source">S3 Bucket URL</Label>
          <Input
            id="s3-source"
            placeholder="s3://my-company-docs/policies/"
            value={currentSourceValue}
            onChange={(e) => setCurrentSourceValue(e.target.value)}
          />
        </div>
      )}

      <div className="flex gap-3">
        {editingSourceId && (
          <Button type="button" variant="ghost" onClick={handleCancelSourceEdit} className="flex-1">
            Cancel
          </Button>
        )}
        <Button
          type="button"
          onClick={handleAddSource}
          className="flex-1"
          disabled={!isSourceInputValid()}
        >
          {editingSourceId ? "Update Data Source" : "Add Data Source"}
        </Button>
      </div>

      {formData.dataSources.length > 0 && (
        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {formData.dataSources.map((source) => (
                <TableRow key={source.id}>
                  <TableCell className="font-medium capitalize">{source.type}</TableCell>
                  <TableCell className="text-sm text-muted-foreground truncate max-w-[200px]">
                    {source.type === "file"
                      ? (source.files.length > 0 ? source.files.map(f => f.name).join(", ") : source.value || "Uploaded file")
                      : source.value}
                  </TableCell>
                  <TableCell>
                    {source.status === "success" ? (
                      <div className="flex items-center gap-1.5 text-green-600">
                        <CheckCircle2 className="w-4 h-4" />
                        <span className="text-xs font-medium">Synced</span>
                      </div>
                    ) : source.status === "running" ? (
                      <div className="flex items-center gap-1.5 text-amber-600">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-xs font-medium">Processing...</span>
                      </div>
                    ) : source.status === "queued" ? (
                      <div className="flex items-center gap-1.5 text-blue-600">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-xs font-medium">Queued</span>
                      </div>
                    ) : source.status === "error" ? (
                      <div className="flex items-center gap-1.5 text-red-600">
                        <XCircle className="w-4 h-4" />
                        <span className="text-xs font-medium" title={source.error}>Failed</span>
                      </div>
                    ) : source.status === "pending" ? (
                      <div className="flex items-center gap-1.5 text-blue-600">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span className="text-xs font-medium">Uploading...</span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">Ready</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" type="button" onClick={() => handleEditSource(source)}>Edit</Button>
                    {source.status === "error" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => handleRetrySource(source.id)}
                        disabled={isSavingStep}
                      >
                        Retry
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" type="button" onClick={() => setSourceToDelete(source)}>Remove</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )

  const renderChannels = () => (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="text-xl font-semibold">Channels</h2>
        <p className="text-sm text-muted-foreground">
          Configure where your bot will be available.
        </p>
      </div>

      {/* Added Channels List */}
      {formData.channels.length > 0 && (
        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Provider</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Configuration</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {formData.channels.map((channel) => (
                <TableRow key={channel.id}>
                  <TableCell className="font-medium flex items-center gap-2">
                    <span>{CHANNEL_TYPES.find(t => t.id === channel.type)?.icon}</span>
                    {CHANNEL_TYPES.find(t => t.id === channel.type)?.label}
                  </TableCell>
                  <TableCell className="text-sm capitalize">
                    {channel.type === "email" ? (channel.config.provider || "gmail") : "N/A"}
                  </TableCell>
                  <TableCell>
                    {channel.status === "success" ? (
                      <div className="flex items-center gap-1.5 text-green-600">
                        <CheckCircle2 className="w-4 h-4" />
                        <span className="text-xs font-medium">Passed</span>
                      </div>
                    ) : channel.status === "error" ? (
                      <div className="flex items-center gap-1.5 text-red-600">
                        <XCircle className="w-4 h-4" />
                        <span className="text-xs font-medium">Failed</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <AlertCircle className="w-4 h-4" />
                        <span className="text-xs font-medium">Untested</span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {channel.type === "slack" || channel.type === "msteams" ? channel.config.webhookUrl :
                      channel.type === "web" ? channel.config.domains :
                        channel.type === "email" ? channel.config.mailbox_address :
                          channel.type === "telephone" ? channel.config.phoneNumber :
                            "..."}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" type="button" onClick={() => handleEditChannel(channel)}>Edit</Button>
                    <Button variant="ghost" size="sm" type="button" onClick={() => handleRemoveChannel(channel.id)}>Remove</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Channel Type</Label>
          <Select
            value={currentChannelType}
            onValueChange={(val: ChannelType) => {
              setCurrentChannelType(val)
              setCurrentChannelConfig({}) // Reset config when type changes
              setConnectionStatus(null)
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select a channel type" />
            </SelectTrigger>
            <SelectContent>
              {CHANNEL_TYPES.map((type) => (
                <SelectItem key={type.id} value={type.id} disabled={type.comingSoon}>
                  <span className="flex items-center gap-2">
                    {type.icon} {type.label} {type.comingSoon && <span className="text-muted-foreground text-xs">(Coming Soon)</span>}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {renderChannelConfigInputs()}

        {connectionStatus && (
          <div className={cn(
            "p-3 rounded-lg text-xs flex items-center gap-2 animate-in fade-in slide-in-from-top-2",
            connectionStatus.type === "success" ? "bg-green-500/10 text-green-600 border border-green-200" : "bg-red-500/10 text-red-600 border border-red-200"
          )}>
            {connectionStatus.type === "success" ? <Check className="w-3 h-3" /> : <div className="w-3 h-3 rounded-full bg-red-600" />}
            {connectionStatus.message}
          </div>
        )}

        <div className="flex justify-end gap-3">
          {editingChannelId && (
            <Button
              type="button"
              variant="ghost"
              onClick={handleCancelChannelEdit}
              disabled={isTestingConnection}
              className="flex-1"
            >
              Cancel
            </Button>
          )}
          <Button
            type="button"
            onClick={handleAddChannel}
            disabled={true} // Coming Soon
            className="flex-1"
          >
            {isTestingConnection ? "Testing..." : (editingChannelId ? "Update Channel" : "Add Channel (Coming Soon)")}
          </Button>
        </div>
      </div>
    </div>
  )

  const generateCredentials = () => {
    // Generate user_id from first and last name
    let userId = ''
    if (newAgent.firstName && newAgent.lastName) {
      userId = `${newAgent.firstName.toLowerCase()}${newAgent.lastName.toLowerCase()}`.replace(/\s+/g, '')
    }

    // Generate password
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*'
    const length = 16
    let password = ''
    for (let i = 0; i < length; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length))
    }

    setNewAgent({ ...newAgent, userId, password })
  }

  const handleAddAgent = () => {
    if (!newAgent.firstName || !newAgent.lastName || !newAgent.email) {
      return
    }

    const agent: Agent = {
      id: editingAgentId || Math.random().toString(36).substr(2, 9),
      firstName: newAgent.firstName,
      lastName: newAgent.lastName,
      email: newAgent.email,
      userId: newAgent.userId,
      password: newAgent.password,
    }

    if (editingAgentId) {
      setAgents(agents.map(a => a.id === editingAgentId ? agent : a))
      setEditingAgentId(null)
    } else {
      setAgents([...agents, agent])
      setFormData(prev => ({
        ...prev,
        agentIds: [...prev.agentIds, agent.id]
      }))
    }

    setNewAgent({ firstName: "", lastName: "", email: "", userId: "", password: "" })
  }

  const handleEditAgent = (agent: Agent) => {
    setEditingAgentId(agent.id)
    setNewAgent({
      firstName: agent.firstName,
      lastName: agent.lastName,
      email: agent.email,
      userId: agent.userId || "",
      password: agent.password || "",
    })
  }

  const handleCancelAgentEdit = () => {
    setEditingAgentId(null)
    setNewAgent({ firstName: "", lastName: "", email: "", userId: "", password: "" })
  }

  const handleRemoveAgent = (agentId: string) => {
    setFormData(prev => ({
      ...prev,
      agentIds: prev.agentIds.filter(id => id !== agentId)
    }))
  }

  const handleCSVImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (e) => {
      const text = e.target?.result as string
      if (!text) return

      const lines = text.split("\n")
      const headers = lines[0].split(",").map(h => h.trim().toLowerCase())

      const newAgents: Agent[] = []
      const newAgentIds: string[] = []

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim()
        if (!line) continue

        const values = line.split(",").map(v => v.trim())
        if (values.length < headers.length) continue

        const agentData: Partial<Agent> = {}
        headers.forEach((header, index) => {
          if (header === 'firstname') agentData.firstName = values[index]
          if (header === 'lastname') agentData.lastName = values[index]
          if (header === 'email') agentData.email = values[index]
          if (header === 'userid') agentData.userId = values[index]
          if (header === 'password') agentData.password = values[index]
        })

        if (agentData.firstName && agentData.lastName && agentData.email) {
          const id = Math.random().toString(36).substr(2, 9)
          const agent: Agent = {
            id,
            firstName: agentData.firstName,
            lastName: agentData.lastName,
            email: agentData.email,
            userId: agentData.userId || `${agentData.firstName.toLowerCase()}${agentData.lastName.toLowerCase()}`.replace(/\s+/g, ''),
            password: agentData.password || generateCredentialsFromValues(agentData.firstName, agentData.lastName).password
          }
          newAgents.push(agent)
          newAgentIds.push(id)
        }
      }

      if (newAgents.length > 0) {
        setAgents(prev => [...prev, ...newAgents])
        setFormData(prev => ({
          ...prev,
          agentIds: [...prev.agentIds, ...newAgentIds]
        }))
      }
    }
    reader.readAsText(file)
    // Reset input
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const generateCredentialsFromValues = (firstName: string, lastName: string) => {
    const userId = `${firstName.toLowerCase()}${lastName.toLowerCase()}`.replace(/\s+/g, '')
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*'
    const length = 16
    let password = ''
    for (let i = 0; i < length; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return { userId, password }
  }

  const renderAgentAssignment = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold">Agent Assignment <ComingSoonBadge /></h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Assign one or more human agents to oversee or assist this service.
        </p>
      </div>

      {formData.agentIds.length > 0 && (
        <div className="border rounded-md">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>User ID</TableHead>
                <TableHead>Password</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {formData.agentIds.map((agentId) => {
                const agent = agents.find(a => a.id === agentId)
                if (!agent) return null
                return (
                  <TableRow key={agent.id}>
                    <TableCell className="font-medium">
                      {agent.firstName} {agent.lastName}
                    </TableCell>
                    <TableCell className="text-sm">
                      {agent.email}
                    </TableCell>
                    <TableCell className="text-xs font-mono">
                      {agent.userId || "-"}
                    </TableCell>
                    <TableCell className="text-xs font-mono">
                      {agent.password ? "••••••••" : "-"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" type="button" onClick={() => handleEditAgent(agent)}>Edit</Button>
                      <Button variant="ghost" size="sm" type="button" onClick={() => handleRemoveAgent(agent.id)}>Remove</Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Add/Edit Agent Form */}
      <div className="space-y-4 pt-4 border-t blur-sm pointer-events-none opacity-50 select-none">
        <div className="flex items-center justify-between text-muted-foreground/40">
          <h3 className="text-lg font-medium">{editingAgentId ? "Edit Agent" : "Add New Agent"}</h3>
          <div className="flex gap-2">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleCSVImport}
              accept=".csv"
              className="hidden"
              disabled={true}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={true}
            >
              <Upload className="w-4 h-4 mr-2" />
              Import CSV (Coming Soon)
            </Button>
          </div>
        </div>

        {!editingAgentId && (
          <p className="text-[10px] text-muted-foreground/30">
            CSV Format: <code className="bg-muted px-1 rounded">firstName, lastName, email, [userId], [password]</code>
          </p>
        )}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2 text-muted-foreground/40">
            <Label>First Name</Label>
            <Input
              placeholder="John"
              value={newAgent.firstName || ""}
              onChange={(e) => setNewAgent({ ...newAgent, firstName: e.target.value })}
              disabled={true}
            />
          </div>
          <div className="space-y-2 text-muted-foreground/40">
            <Label>Last Name</Label>
            <Input
              placeholder="Doe"
              value={newAgent.lastName || ""}
              onChange={(e) => setNewAgent({ ...newAgent, lastName: e.target.value })}
              disabled={true}
            />
          </div>
        </div>

        <div className="space-y-2 text-muted-foreground/40">
          <Label>Email</Label>
          <Input
            type="email"
            placeholder="john.doe@company.com"
            value={newAgent.email || ""}
            onChange={(e) => setNewAgent({ ...newAgent, email: e.target.value })}
            disabled={true}
          />
        </div>

        <div className="space-y-2 text-muted-foreground/40">
          <Label>User ID</Label>
          <Input
            placeholder="Auto-generated from name"
            value={newAgent.userId || ""}
            onChange={(e) => setNewAgent({ ...newAgent, userId: e.target.value })}
            disabled={true}
          />
        </div>

        <div className="space-y-2 text-muted-foreground/40">
          <Label>Password / Credentials</Label>
          <div className="flex gap-2">
            <Input
              type="text"
              placeholder="Click Generate to create credentials"
              value={newAgent.password || ""}
              onChange={(e) => setNewAgent({ ...newAgent, password: e.target.value })}
              className="font-mono text-sm"
              disabled={true}
            />
            <Button
              type="button"
              variant="outline"
              onClick={generateCredentials}
              disabled={true}
            >
              Generate
            </Button>
          </div>
          {(!newAgent.firstName || !newAgent.lastName) && (
            <p className="text-xs text-muted-foreground/30">Enter first and last name to generate credentials</p>
          )}
        </div>

        <div className="flex gap-3">
          {editingAgentId && (
            <Button type="button" variant="ghost" onClick={handleCancelAgentEdit} className="flex-1" disabled={true}>
              Cancel
            </Button>
          )}
          <Button
            type="button"
            onClick={handleAddAgent}
            className="flex-1"
            disabled={true}
          >
            {editingAgentId ? "Update Agent" : "Add Agent"}
          </Button>
        </div>
      </div>
    </div>
  )

  const renderOnboardingProgress = () => (
    <Dialog open={isOnboarding} onOpenChange={setIsOnboarding}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{isModifyMode ? "Applying service updates..." : "Finishing your service setup..."}</DialogTitle>
          <DialogDescription>
            We are executing queued jobs, building embeddings, and deploying your bot.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <Progress value={onboardingProgress} className="w-full" />
          <p className="text-sm text-center text-muted-foreground">{onboardingStatus}</p>
        </div>
      </DialogContent>
    </Dialog>
  )

  const ONBOARDING_STEPS = [
    { id: 1, label: "Service Details", icon: FileText, description: "Basic information" },
    { id: 2, label: "Bot Configuration", icon: Bot, description: "AI personality & prompts" },
    { id: 3, label: "Data Sources", icon: Database, description: "Knowledge base" },
    { id: 4, label: "Channels", icon: MessageSquare, description: "Communication channels" },
    { id: 5, label: "Agent Assignment", icon: UserCheck, description: "Human oversight" },
  ]

  return (
    <div className="container py-8 max-w-6xl">
      <div className="space-y-2 mb-6">
        <h1 className="text-3xl font-bold">{isModifyMode ? "Modify service" : "Create a new service"}</h1>
        <p className="text-muted-foreground">
          Configure your AI service in just a few steps.
        </p>
      </div>

      <div className="flex gap-6">
        {/* Left Sidebar Navigation */}
        <div className="w-64 flex-shrink-0">
          <Card className="p-4 sticky top-4">
            <div className="space-y-1">
              {ONBOARDING_STEPS.map((stepItem, index) => {
                const Icon = stepItem.icon
                const isActive = step === stepItem.id
                const isCompleted = step > stepItem.id

                return (
                  <button
                    key={stepItem.id}
                    type="button"
                    onClick={() => setStep(stepItem.id)}
                    className={cn(
                      "w-full flex items-start gap-3 p-3 rounded-lg text-left transition-all",
                      isActive && "bg-primary text-primary-foreground",
                      !isActive && isCompleted && "bg-muted hover:bg-muted/80",
                      !isActive && !isCompleted && "hover:bg-muted/50"
                    )}
                  >
                    <div className={cn(
                      "flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold",
                      isActive && "bg-primary-foreground text-primary",
                      !isActive && isCompleted && "bg-primary text-primary-foreground",
                      !isActive && !isCompleted && "bg-muted-foreground/20 text-muted-foreground"
                    )}>
                      {isCompleted ? <Check className="w-4 h-4" /> : stepItem.id}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className={cn(
                        "text-sm font-medium",
                        !isActive && "text-foreground"
                      )}>
                        {stepItem.label}
                      </div>
                      <div className={cn(
                        "text-xs mt-0.5",
                        isActive && "text-primary-foreground/80",
                        !isActive && "text-muted-foreground"
                      )}>
                        {stepItem.description}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="mt-4 pt-4 border-t">
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                <span>Progress</span>
                <span className="font-medium">{Math.round((step / totalSteps) * 100)}%</span>
              </div>
              <Progress value={(step / totalSteps) * 100} className="h-2" />
            </div>
          </Card>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 min-w-0">
          <Card className="p-6">
            <form className="space-y-8">
              {step === 1 && renderServiceDetails()}
              {step === 2 && renderBotConfig()}
              {step === 3 && renderDataSources()}
              {step === 4 && renderChannels()}
              {step === 5 && renderAgentAssignment()}

              <div className="flex justify-between pt-4 border-t">
                <Button type="button" variant="outline" onClick={handleSaveContinueLater} disabled={isSavingStep || isOnboarding}>
                  Save & Continue Later
                </Button>
                {step > 1 ? (
                  <Button type="button" variant="ghost" onClick={prevStep}>
                    Back
                  </Button>
                ) : (
                  <div />
                )}

                {step < totalSteps ? (
                  <Button type="button" onClick={async () => {
                    // Auto-save logic on next
                    setIsSavingStep(true)
                    try {
                      if (step === 1) {
                        // Avoid redundant creation if we already have an ID
                        const effectiveServiceId = resolveEffectiveServiceId()
                        if (!effectiveServiceId) {
                          setOnboardingStatus("Creating service draft...")
                          const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_CREATE), {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            credentials: "include",
                            body: JSON.stringify({
                              name: formData.serviceName,
                              department: formData.department,
                              description: formData.description
                            })
                          })
                          if (!res.ok) throw new Error(await readApiError(res, "Failed to create service"))
                          const data = await res.json()
                          setServiceId(data.service_id)
                        } else {
                          setOnboardingStatus("Updating service details...")
                          const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_DETAILS(effectiveServiceId)), {
                            method: "PUT",
                            headers: { "Content-Type": "application/json" },
                            credentials: "include",
                            body: JSON.stringify({
                              service_name: formData.serviceName,
                              department: formData.department,
                              description: formData.description,
                            }),
                          })
                          if (!res.ok) throw new Error(await readApiError(res, "Failed to update service"))
                        }
                      } else if (step === 2) {
                        const effectiveServiceId = resolveEffectiveServiceId()
                        if (!effectiveServiceId) throw new Error("Service ID missing")
                        // Avoid redundant creation if we already have an ID
                        const effectiveChatbotId = resolveEffectiveChatbotId()
                        if (!effectiveChatbotId) {
                          setOnboardingStatus("Configuring chatbot...")
                          const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_CREATE_BOT(effectiveServiceId)), {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            credentials: "include",
                            body: JSON.stringify({
                              name: formData.botName,
                              persona: { prompt: formData.prompt, description: formData.description },
                              language: "en"
                            })
                          })
                          if (!res.ok) throw new Error(await readApiError(res, "Failed to create chatbot"))
                          const data = await res.json()
                          setChatbotId(data.chatbot_id)
                        } else {
                          setOnboardingStatus("Updating chatbot configuration...")
                          const res = await fetch(
                            buildServiceGenApiUrl(ROUTES.SERVICE_UPDATE_BOT(effectiveServiceId, effectiveChatbotId)),
                            {
                              method: "PUT",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                              body: JSON.stringify({
                                bot_name: formData.botName,
                                prompt: formData.prompt,
                                description: formData.description,
                                language: "en",
                              }),
                            },
                          )
                          if (!res.ok) throw new Error(await readApiError(res, "Failed to update chatbot"))
                        }
                      } else if (step === 3) {
                        const effectiveServiceId = resolveEffectiveServiceId()
                        if (!effectiveServiceId) throw new Error("Service ID missing")
                        const servicePreflight = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_DETAILS(effectiveServiceId)), {
                          method: "GET",
                          credentials: "include",
                          cache: "no-store",
                        })
                        if (!servicePreflight.ok) {
                          if (servicePreflight.status === 404 || servicePreflight.status === 403) {
                            setServiceId(null)
                            setChatbotId(null)
                            if (typeof window !== "undefined") {
                              sessionStorage.removeItem("sg_service_id")
                              sessionStorage.removeItem("sg_chatbot_id")
                            }
                            setStep(1)
                          }
                          throw new Error(await readApiError(servicePreflight, "Service context is invalid. Please restart service creation."))
                        }

                        // Local copy of data sources to process.
                        let sourcesToProcess = [...formData.dataSources]

                        // If current source inputs are valid but not added yet, include it first.
                        if (isSourceInputValid() && !editingSourceId) {
                          const domFiles = dataSourceFileInputRef.current?.files
                          const fallbackFiles = domFiles ? Array.from(domFiles) : []
                          const files = currentSourceFiles.length > 0 ? currentSourceFiles : fallbackFiles
                          const inferredType: DataSourceType = files.length > 0 ? "file" : currentSourceType
                          const isDuplicateCurrentInput = sourcesToProcess.some((existing) => {
                            if (existing.type !== inferredType) return false
                            if (inferredType === "file") {
                              const incoming = files.map((file) => file.name).sort().join("|")
                              const present = (existing.files || []).map((file) => file.name).sort().join("|")
                              return incoming.length > 0 && incoming === present
                            }
                            const incomingValue = currentSourceValue.trim()
                            return incomingValue.length > 0 && incomingValue === (existing.value || "").trim()
                          })

                          if (!isDuplicateCurrentInput) {
                            const temporarySource: DataSourceConfig = {
                              id: `direct-ingest-${Math.random().toString(36).substr(2, 9)}`,
                              type: inferredType,
                              value: currentSourceValue,
                              files,
                              status: "pending",
                            }
                            sourcesToProcess.push(temporarySource)
                            setFormData(prev => ({
                              ...prev,
                              dataSources: [...prev.dataSources, temporarySource]
                            }))
                          }
                          setCurrentSourceValue("")
                          setCurrentSourceFiles([])
                          if (dataSourceFileInputRef.current) {
                            dataSourceFileInputRef.current.value = ""
                          }
                        }

                        if (sourcesToProcess.length === 0) {
                          alert("Please provide at least one data source.")
                          return
                        }

                        setSourceProcessing({
                          active: true,
                          current: 0,
                          total: sourcesToProcess.length,
                          label: "Starting source processing...",
                        })

                        const updateSourceState = (sourceId: string, patch: Partial<DataSourceConfig>) => {
                          sourcesToProcess = sourcesToProcess.map((entry) =>
                            entry.id === sourceId ? { ...entry, ...patch } : entry
                          )
                          setFormData((prev) => ({
                            ...prev,
                            dataSources: prev.dataSources.map((entry) =>
                              entry.id === sourceId ? { ...entry, ...patch } : entry
                            ),
                          }))
                        }

                        const processingErrors: string[] = []
                        for (let index = 0; index < sourcesToProcess.length; index++) {
                          const source = sourcesToProcess[index]
                          if (source.status === "success" && source.jobId) {
                            setSourceProcessing({
                              active: true,
                              current: index + 1,
                              total: sourcesToProcess.length,
                              label: `Verified ${index + 1}/${sourcesToProcess.length}: ${source.type}`,
                            })
                            continue
                          }

                          updateSourceState(source.id, { status: "pending", error: undefined })
                          setSourceProcessing({
                            active: true,
                            current: index,
                            total: sourcesToProcess.length,
                            label: `Processing ${index + 1}/${sourcesToProcess.length}: ${source.type}`,
                          })
                          try {
                            let jobId: string | undefined
                            let objectPaths: string[] | undefined
                            if (source.type === "file") {
                              const filePayload = new FormData()
                              source.files.forEach(f => filePayload.append("files", f))
                              filePayload.append("metadata", JSON.stringify({ source_id: source.id }))

                              const res = await fetchWithTimeout(buildServiceGenApiUrl(ROUTES.JOB_INGEST_FILE(effectiveServiceId)), {
                                method: "POST",
                                credentials: "include",
                                body: filePayload
                              })
                              if (!res.ok) throw new Error(await readApiError(res, "File job enqueue failed"))
                              const payload = await res.json()
                              objectPaths = Array.isArray(payload?.object_paths) ? payload.object_paths : []
                              jobId = typeof payload?.job_id === "string" ? payload.job_id : undefined
                              updateSourceState(source.id, { objectPaths, jobId, status: "queued" })
                            } else {
                              const processRes = await fetchWithTimeout(buildServiceGenApiUrl(ROUTES.SERVICE_PROCESS_DATA_SOURCE(effectiveServiceId, source.id)), {
                                method: "POST",
                                credentials: "include",
                              })
                              if (!processRes.ok) throw new Error(await readApiError(processRes, `Failed to process ${source.type}`))
                              const payload = await processRes.json()
                              jobId = typeof payload?.job_id === "string" ? payload.job_id : undefined
                              objectPaths = Array.isArray(payload?.object_paths) ? payload.object_paths : source.objectPaths
                              updateSourceState(source.id, { jobId, objectPaths, status: "queued" })
                            }

                            await persistDataSources(effectiveServiceId, sourcesToProcess)
                            if (!jobId) throw new Error("Missing queued job id")

                            setSourceProcessing({
                              active: true,
                              current: index,
                              total: sourcesToProcess.length,
                              label: `Executing ${index + 1}/${sourcesToProcess.length}: ${source.type}`,
                            })

                            const executePromise = fetchWithTimeout(buildServiceGenApiUrl(ROUTES.JOB_EXECUTE(effectiveServiceId)), {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              credentials: "include",
                            })

                            let terminalStatus: "success" | "failed" | null = null
                            let terminalError: string | undefined
                            for (let attempt = 0; attempt < JOB_STATUS_MAX_ATTEMPTS; attempt++) {
                              let statusPayload: any
                              try {
                                statusPayload = await fetchJobStatus(effectiveServiceId)
                              } catch {
                                await sleep(JOB_STATUS_POLL_INTERVAL_MS)
                                continue
                              }
                              setJobStatusPanel({
                                total: Number(statusPayload?.total || 0),
                                queued: Number(statusPayload?.queued || 0),
                                running: Number(statusPayload?.running || 0),
                                success: Number(statusPayload?.success || 0),
                                failed: Number(statusPayload?.failed || 0),
                              })
                              const jobs = Array.isArray(statusPayload?.jobs) ? statusPayload.jobs : []
                              const sourceJob =
                                jobs.find((job: any) => job.id === jobId) ||
                                jobs.find((job: any) => job.source_id === source.id) ||
                                jobs.find((job: any) => job?.metadata?.source_id === source.id)
                              if (sourceJob) {
                                if (sourceJob.status === "running" || sourceJob.status === "queued") {
                                  updateSourceState(source.id, { status: sourceJob.status })
                                } else if (sourceJob.status === "success") {
                                  terminalStatus = "success"
                                  break
                                } else if (sourceJob.status === "failed") {
                                  terminalStatus = "failed"
                                  terminalError = sourceJob.error || "Job failed"
                                  break
                                }
                              }
                              await sleep(JOB_STATUS_POLL_INTERVAL_MS)
                            }

                            const executeResponse = await executePromise
                            if (!executeResponse.ok) {
                              throw new Error(await readApiError(executeResponse, "Failed to execute queued jobs"))
                            }

                            if (terminalStatus === "failed") {
                              throw new Error(terminalError || "Job failed")
                            }
                            if (terminalStatus !== "success") {
                              let statusPayload: any
                              try {
                                statusPayload = await fetchJobStatus(effectiveServiceId)
                              } catch {
                                statusPayload = null
                              }
                              const jobs = Array.isArray(statusPayload?.jobs) ? statusPayload.jobs : []
                              const sourceJob =
                                jobs.find((job: any) => job.id === jobId) ||
                                jobs.find((job: any) => job.source_id === source.id) ||
                                jobs.find((job: any) => job?.metadata?.source_id === source.id)

                              const queueDrained =
                                Number(statusPayload?.queued || 0) === 0 &&
                                Number(statusPayload?.running || 0) === 0 &&
                                Number(statusPayload?.failed || 0) === 0

                              if (!((sourceJob && sourceJob.status === "success") || queueDrained)) {
                                throw new Error(`Source ${source.id} did not complete successfully`)
                              }
                            }

                            updateSourceState(source.id, { status: "success", error: undefined, jobId, objectPaths })
                            setSourceProcessing({
                              active: true,
                              current: index + 1,
                              total: sourcesToProcess.length,
                              label: `Processed ${index + 1}/${sourcesToProcess.length}: ${source.type}`,
                            })
                            await persistDataSources(effectiveServiceId, sourcesToProcess)
                          } catch (error) {
                            updateSourceState(source.id, { status: "error", error: (error as Error).message })
                            await persistDataSources(effectiveServiceId, sourcesToProcess)
                            processingErrors.push(`Processing failed for ${source.type}: ${(error as Error).message}`)
                            continue
                          }
                        }

                        const hasFailures = sourcesToProcess.some((source) => source.status !== "success")
                        if (hasFailures) {
                          const detail = processingErrors.length > 0 ? `\n${processingErrors.join("\n")}` : ""
                          throw new Error(`Some data sources failed processing. Resolve errors before continuing.${detail}`)
                        }
                      } else if (step === 4) {
                        if (!serviceId) throw new Error("Service ID missing")
                        setOnboardingStatus("Saving channels...")
                        const res = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_CHANNELS_POST(serviceId)), {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          credentials: "include",
                          body: JSON.stringify({ channels: formData.channels })
                        })
                        if (!res.ok) throw new Error("Failed to save channels")
                      }
                      nextStep()
                    } catch (e) {
                      console.error("Save failed", e)
                      alert((e as Error).message || "Failed to save progress. Please check connection.")
                    } finally {
                      if (step === 3) {
                        setSourceProcessing({ active: false, current: 0, total: 0, label: "" })
                        setJobStatusPanel(null)
                      }
                      setIsSavingStep(false)
                    }
                  }} disabled={isSavingStep || (step === 3 && ((formData.dataSources.length === 0 && !isSourceInputValid()) || step3HasBlockingError))}>
                    {isSavingStep && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Next
                  </Button>
                ) : (
                  <Button type="button" onClick={async () => {
                    if (!serviceId) {
                      alert("Service ID missing")
                      return
                    }
                    const finishRes = await fetch(buildServiceGenApiUrl(ROUTES.SERVICE_FINISH(serviceId)), {
                      method: "POST",
                      credentials: "include",
                    })
                    if (!finishRes.ok) {
                      alert(await readApiError(finishRes, "Failed to mark flow as finished"))
                      return
                    }
                    await handleFormSubmit()
                  }} disabled={isOnboarding}>
                    {isOnboarding && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {isModifyMode ? "Finish & Redeploy" : "Finish"}
                  </Button>
                )}
              </div>
            </form>
          </Card>
        </div>
      </div>

      {renderOnboardingProgress()}

      <Dialog open={Boolean(sourceToDelete)} onOpenChange={(open) => !open && setSourceToDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete data source?</DialogTitle>
            <DialogDescription>
              This will remove the data source from the service and delete its stored objects from the knowledge bucket.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setSourceToDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!sourceToDelete) return
                try {
                  await handleRemoveSource(sourceToDelete)
                  setSourceToDelete(null)
                } catch (error) {
                  alert((error as Error).message || "Failed to delete data source")
                }
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
