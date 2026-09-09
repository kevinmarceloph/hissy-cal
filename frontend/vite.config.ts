import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// In production the SPA is served by Django/WhiteNoise from STATIC_ROOT, so built asset
// URLs must be prefixed with /static/. Dev (vite server) keeps the root base.
// PORT is honored so concurrent agents/worktrees can each run their own dev/preview
// server on a free port (assigned by the preview harness via launch.json `autoPort`);
// falls back to the Vite defaults when unset.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? '/static/classic/' : '/',
  server: { port: Number(process.env.PORT) || 5173 },
  preview: { port: Number(process.env.PORT) || 4173 },
}))
