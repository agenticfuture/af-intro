import { ROUTES } from "@/shared/routes"

export type ServiceDetailsPayload = {
  id: string
  service_name: string
  description?: string | null
  department?: string | null
  bot_name?: string | null
  prompt?: string | null
  chatbot_id?: string | null
  tenant_id?: string
  org_id?: string
  channels?: Array<{ id?: string; type: string; status?: string; config?: Record<string, unknown> }>
  data_sources?: Array<Record<string, unknown>>
}

async function fetchFirstOk<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

export async function getServiceDetails(serviceId: string): Promise<ServiceDetailsPayload> {
  return fetchFirstOk<ServiceDetailsPayload>(ROUTES.SERVICE_DETAILS(serviceId), {
    method: "GET",
    cache: "no-store",
  })
}

export async function saveServiceDetails(serviceId: string, payload: { service_name: string; description?: string; department: string }) {
  return fetchFirstOk(ROUTES.SERVICE_DETAILS(serviceId), {
    method: "PUT",
    body: JSON.stringify(payload),
  })
}

export async function saveBotDetails(serviceId: string, chatbotId: string, payload: { bot_name: string; prompt: string; description?: string; language?: string }) {
  return fetchFirstOk(ROUTES.SERVICE_UPDATE_BOT(serviceId, chatbotId), {
    method: "PUT",
    body: JSON.stringify(payload),
  })
}

export async function createBot(serviceId: string, payload: { name: string; persona: Record<string, unknown>; language?: string }) {
  return fetchFirstOk<{ chatbot_id: string }>(ROUTES.SERVICE_CREATE_BOT(serviceId), {
    method: "POST",
    body: JSON.stringify(payload),
  })
}

export async function saveDataSources(serviceId: string, data_sources: Array<Record<string, unknown>>) {
  return fetchFirstOk(ROUTES.SERVICE_DATA_SOURCES(serviceId), {
    method: "PUT",
    body: JSON.stringify({ data_sources }),
  })
}

export async function saveChannels(serviceId: string, channels: Array<{ id?: string; type: string; status?: string; config?: Record<string, unknown> }>) {
  return fetchFirstOk(ROUTES.SERVICE_CHANNELS(serviceId), {
    method: "PUT",
    body: JSON.stringify({ channels }),
  })
}

export async function redeployService(serviceId: string, chatbotId: string) {
  return fetchFirstOk(ROUTES.SERVICE_DEPLOY(serviceId), {
    method: "POST",
    body: JSON.stringify({ chatbot_id: chatbotId }),
  })
}
