import { createRoot } from 'react-dom/client'
import { useState } from 'react'

function Counter() {
  const [clicks, setClicks] = useState(0)
  return (
    <button id="cta" data-testid="cta" onClick={() => setClicks(count => count + 1)}>
      Clicks:
      {' '}
      {clicks}
    </button>
  )
}

function App() {
  // A capture-phase listener one level up, which a naive picker would trip.
  return (
    <div id="root" onClickCapture={() => {}}>
      <h1>React fixture</h1>
      <Counter />
    </div>
  )
}

createRoot(document.getElementById('root')).render(<App />)

// The page script is served by the playground host, not bundled: load it after
// the app so the fixture page looks like any other app with a dock script on it.
const pageScript = document.createElement('script')
pageScript.type = 'module'
pageScript.src = '/__df-inject/index.mjs'
document.head.append(pageScript)

