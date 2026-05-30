import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// In production the SPA is served by Django/WhiteNoise from STATIC_ROOT, so built asset
// URLs must be prefixed with /static/. Dev (vite server) keeps the root base.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? '/static/' : '/',
}))
