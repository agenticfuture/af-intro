import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const ARTIFACTS_DIR = path.resolve(__dirname, "..", ".artifacts")

export const ARTIFACT_TTL_3_DAYS_MS = 3 * 24 * 60 * 60 * 1000

type StoredArtifact<T> = {
  updated_at: number
  data: T
}

function keyToFilename(key: string) {
  const safe = key.replace(/[^a-zA-Z0-9._-]/g, "_")
  return `${safe}.json`
}

async function ensureArtifactsDir() {
  await mkdir(ARTIFACTS_DIR, { recursive: true })
}

export async function getArtifact<T>(key: string): Promise<StoredArtifact<T> | null> {
  try {
    const filePath = path.join(ARTIFACTS_DIR, keyToFilename(key))
    const raw = await readFile(filePath, "utf-8")
    return JSON.parse(raw) as StoredArtifact<T>
  } catch {
    return null
  }
}

export async function getFreshArtifact<T>(key: string, ttlMs: number): Promise<T | null> {
  const artifact = await getArtifact<T>(key)
  if (!artifact) return null
  if (Date.now() - artifact.updated_at > ttlMs) return null
  return artifact.data
}

export async function setArtifact<T>(key: string, data: T) {
  await ensureArtifactsDir()
  const filePath = path.join(ARTIFACTS_DIR, keyToFilename(key))
  const payload: StoredArtifact<T> = {
    updated_at: Date.now(),
    data,
  }
  await writeFile(filePath, JSON.stringify(payload, null, 2), "utf-8")
}

