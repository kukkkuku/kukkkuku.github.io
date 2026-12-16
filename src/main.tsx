import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { initializeReportStorage } from './utils/reportStorage'
import AppErrorBoundary from './components/AppErrorBoundary'
import './theme.css'
import './index.css'
import { startUiFontScale } from './utils/uiFontScale'
import { startUiTheme } from './utils/uiTheme'

startUiTheme()
startUiFontScale()

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // installability is best-effort; a failed registration shouldn't block the app
    })
  })
}

async function start(){
try{await initializeReportStorage()}catch{/* Existing local originals remain readable; saving reports will show the storage error. */}
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
)

}
void start()
