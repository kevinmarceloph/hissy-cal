import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev proxy: same-origin '/api' calls land on a local backend (run
// `API_TOKEN=devtoken backend/.venv/bin/python backend/manage.py runserver`).
// In production Django serves this app same-origin, so no proxy is involved.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // Served by Django/WhiteNoise in production under /static/app/ (W4); the old
  // interface lives at /static/classic/ and is reachable at /classic.
  base: command === 'build' ? '/static/app/' : '/',
  // PORT is honored so concurrent agents/worktrees can each run their own dev server
  // on a free port (assigned by the preview harness via launch.json `autoPort`).
  server: {
    port: Number(process.env.PORT) || 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
}))
