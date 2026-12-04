import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { initializeLanguage } from './lib/i18n'
import './style.css'

void initializeLanguage()
  .catch(() => {})
  .then(() =>
    createRoot(document.getElementById('root')!).render(
      <React.StrictMode>
        <App />
      </React.StrictMode>,
    ),
  )
