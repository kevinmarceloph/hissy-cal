import type { AppState } from '../types'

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

export async function fetchState(): Promise<{ data: AppState | null; updated_at: string | null }> {
  const res = await fetch(endpoint(), { headers: headers() })
  if (!res.ok) throw new Error(`fetchState failed: ${res.status}`)
  return res.json()
}

export async function saveState(state: AppState): Promise<{ updated_at: string }> {
  const res = await fetch(endpoint(), {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify({ data: state }),
  })
  if (!res.ok) throw new Error(`saveState failed: ${res.status}`)
  return res.json()
}
