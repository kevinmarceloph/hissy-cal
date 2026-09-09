// Web binding of the shared sync client (packages/shared/src/api.ts). The client itself
// — document shape, optimistic-concurrency PUT, SaveConflictError — is shared with the
// mobile app; this module supplies the web's base URL (Vite env) and token (localStorage)
// and re-exports the same call surface the app has always used.
import { createStateApi } from 'hissycal-shared'

export { SaveConflictError } from 'hissycal-shared'
export type { SyncedSettings, SyncDocument } from 'hissycal-shared'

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

const api = createStateApi({
  baseUrl: () => import.meta.env.VITE_API_URL!,
  token: getApiToken,
})

export const fetchState = api.fetchState
export const saveState = api.saveState
