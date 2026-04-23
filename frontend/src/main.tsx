import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './themes.css'
import App from './App.tsx'

// Apply saved theme before first render to avoid flash of unstyled content
try {
  const raw = localStorage.getItem('hissycal-prefs-v1')
  if (raw) {
    const { theme } = JSON.parse(raw)
    if (theme) document.documentElement.dataset.theme = theme
  }
} catch { /* ignore */ }

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
