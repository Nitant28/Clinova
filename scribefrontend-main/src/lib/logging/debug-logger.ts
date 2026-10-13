// Server-side debug log store — persists across requests in dev (single Node.js process).
// Uses global to survive Next.js hot-reload module re-evaluation.

export type LogType =
  | 'api-in'       // incoming request to our route
  | 'llm-request'  // outgoing LLM call (Groq / Gemini)
  | 'llm-response' // LLM response received
  | 'fda-fetch'    // openFDA call
  | 'db-query'     // Supabase query
  | 'error'

export interface DebugLog {
  id: string
  ts: number
  type: LogType
  label: string         // e.g. "POST /api/ai/comorbidity-check"
  data?: unknown        // request body, prompt, response, etc.
  durationMs?: number
  status?: number
}

declare global {
  // eslint-disable-next-line no-var
  var __debugLogs: DebugLog[] | undefined
}

if (!global.__debugLogs) global.__debugLogs = []
const store = global.__debugLogs

const MAX = 100

export function debugLog(entry: Omit<DebugLog, 'id' | 'ts'>): string {
  const id = Math.random().toString(36).slice(2, 9)
  store.unshift({ id, ts: Date.now(), ...entry })
  if (store.length > MAX) store.splice(MAX)
  return id
}

export function debugUpdate(id: string, patch: Partial<DebugLog>) {
  const idx = store.findIndex((e) => e.id === id)
  if (idx !== -1) Object.assign(store[idx], patch)
}

export function getLogs(): DebugLog[] {
  return store.slice()
}

export function clearLogs() {
  store.splice(0)
}
