import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { bootstrapAppPersistence } from './storage/bootstrap'

import { ToastProvider } from './contexts/ToastContext'

void bootstrapAppPersistence().catch((err) => {
  console.error('[AURA] Persistence bootstrap failed:', err);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </StrictMode>,
)
