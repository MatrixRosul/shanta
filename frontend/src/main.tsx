import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './lib/fonts.css' // Nunito: cyrillic + latin subsets only
import './index.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
