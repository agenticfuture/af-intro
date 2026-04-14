export async function withStepTimeout<T>(label: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const started = Date.now()
  let timeoutId: NodeJS.Timeout | null = null
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`[watchdog] step "${label}" timed out after ${ms}ms`))
    }, ms)
  })

  try {
    // eslint-disable-next-line no-console
    console.log(`[watchdog] step:start ${label}`)
    const result = await Promise.race([fn(), timeout])
    // eslint-disable-next-line no-console
    console.log(`[watchdog] step:done ${label} (${Date.now() - started}ms)`)
    return result as T
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}
