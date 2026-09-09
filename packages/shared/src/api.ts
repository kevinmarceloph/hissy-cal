// Platform-neutral sync client. The web app and the mobile app differ only in where
// the base URL and token come from (Vite env + localStorage vs. app settings), so the
// client is a factory over those two reads; everything else — document shape, the
// optimistic-concurrency contract, conflict error — is identical on every platform.
import type { AppState, CalendarItem } from './types'
import type { CategoryConfig } from './utils'
import type { DivisionConfig } from './types'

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

export interface ServerState {
  data: SyncDocument | null
  updated_at: string | null
}

// Thrown when the server rejects a PUT because another device wrote in between.
// Carries the current server state so the caller can offer "load latest".
export class SaveConflictError extends Error {
  server: ServerState
  constructor(server: ServerState) {
    super('saveState conflict')
    this.name = 'SaveConflictError'
    this.server = server
  }
}

export interface StateApi {
  fetchState(): Promise<ServerState>
  saveState(data: SyncDocument, baseUpdatedAt: string | null, force?: boolean): Promise<{ updated_at: string }>
}

// `baseUrl` / `token` are read at call time (not factory time) so settings changes and
// test stubs take effect without rebuilding the client.
export function createStateApi(cfg: { baseUrl: () => string; token: () => string }): StateApi {
  const endpoint = () => `${cfg.baseUrl().replace(/\/$/, '')}/api/state`
  const headers = (): Record<string, string> => ({
    'Content-Type': 'application/json',
    Authorization: `Token ${cfg.token()}`,
  })

  return {
    async fetchState(): Promise<ServerState> {
      const res = await fetch(endpoint(), { headers: headers() })
      if (!res.ok) throw new Error(`fetchState failed: ${res.status}`)
      return res.json()
    },

    // Accepts the content-only document (view-state stripped + synced settings); see
    // stripViewState in utils. `baseUpdatedAt` is the server timestamp this client last
    // saw — the server rejects (409 → SaveConflictError) if the stored row has advanced
    // past it. `force` skips the check to overwrite the server ("keep mine").
    async saveState(data: SyncDocument, baseUpdatedAt: string | null, force = false): Promise<{ updated_at: string }> {
      const res = await fetch(endpoint(), {
        method: 'PUT',
        headers: headers(),
        body: JSON.stringify({ data, base_updated_at: baseUpdatedAt, force }),
      })
      if (res.status === 409) throw new SaveConflictError(await res.json())
      if (!res.ok) throw new Error(`saveState failed: ${res.status}`)
      return res.json()
    },
  }
}
