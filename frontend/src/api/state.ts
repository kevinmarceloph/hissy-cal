import type { AppState, CalendarItem } from '../types'
import type { DivisionConfig, CategoryConfig } from '../utils'

// User settings that sync across devices (theme is intentionally excluded — kept device-local).
export interface SyncedSettings {
  divisions: DivisionConfig[]
  categories: CategoryConfig[]
  dayStartHour: number
}

// The content-only document exchanged with the backend: item content (view-state stripped)
// plus the synced settings block. `settings` is optional for back-compat with blobs written
// before settings sync existed. `inboxes` is the current shape (Phase 19); `holdingItems` is
// accepted for one release as the legacy shape a not-yet-migrated server blob may still carry
// — never written (see `stripViewState`), only read (via `normalizeInboxes` at the call site).
export interface SyncDocument {
  days: AppState['days']
  inboxes?: AppState['inboxes']
  holdingItems?: CalendarItem[]
  settings?: SyncedSettings
}

// Backend sync is opt-in: only active when VITE_API_URL is set at build time. Env is read
// at call time (not module load) so tests can stub it. When unset, the app is local-only.
export function isBackendEnabled(): boolean {
  return Boolean(import.meta.env.VITE_API_URL)
}

const TOKEN_KEY = 'hissycal-api-token'

// The shared token is entered in the UI (stored here), NOT baked into the bundle. A
// build-time VITE_API_TOKEN is supported as a fallback but discouraged (it'd be public).
export function getApiToken(): string {
  return import.meta.env.VITE_API_TOKEN ?? localStorage.getItem(TOKEN_KEY) ?? ''
}

export function setApiToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

function endpoint(): string {
  return `${import.meta.env.VITE_API_URL!.replace(/\/$/, '')}/api/state`
}

function headers(): Record<string, string> {
  return { 'Content-Type': 'application/json', Authorization: `Token ${getApiToken()}` }
}

export async function fetchState(): Promise<{ data: SyncDocument | null; updated_at: string | null }> {
  const res = await fetch(endpoint(), { headers: headers() })
  if (!res.ok) throw new Error(`fetchState failed: ${res.status}`)
  return res.json()
}

// Thrown when the server rejects a PUT because another device wrote in between.
// Carries the current server state so the caller can offer "load latest".
export class SaveConflictError extends Error {
  server: { data: SyncDocument | null; updated_at: string | null }
  constructor(server: { data: SyncDocument | null; updated_at: string | null }) {
    super('saveState conflict')
    this.name = 'SaveConflictError'
    this.server = server
  }
}

// Accepts the content-only document (view-state stripped + synced settings); see stripViewState
// in utils. `baseUpdatedAt` is the server timestamp this client last saw — the server rejects
// (409 → SaveConflictError) if the stored row has advanced past it. `force` skips the
// check to overwrite the server with this client's state ("keep mine").
export async function saveState(
  data: SyncDocument,
  baseUpdatedAt: string | null,
  force = false,
): Promise<{ updated_at: string }> {
  const res = await fetch(endpoint(), {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ data, base_updated_at: baseUpdatedAt, force }),
  })
  if (res.status === 409) throw new SaveConflictError(await res.json())
  if (!res.ok) throw new Error(`saveState failed: ${res.status}`)
  return res.json()
}
