import React from 'react'
import ReactDOM from 'react-dom/client'
import MapApp from './MapApp'
import '../index.css'

ReactDOM.createRoot(document.getElementById('map-root')!).render(
  <React.StrictMode>
    <MapApp />
  </React.StrictMode>,
)
