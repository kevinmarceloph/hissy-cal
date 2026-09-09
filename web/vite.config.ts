import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev proxy: same-origin '/api' calls land on a local backend (run
// `API_TOKEN=devtoken backend/.venv/bin/python backend/manage.py runserver`).
// In production Django serves this app same-origin, so no proxy is involved.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
})
