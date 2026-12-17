import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Host from './views/Host'
import Play from './views/Play'
import './style.css'

// Hash-routing (#/host, #/play) virker på GitHub Pages uden serveropsætning.
function App() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => setHash(location.hash)
    addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  const [path, query] = hash.slice(1).split('?')

  if (path === '/host') return <Host />
  if (path === '/play') {
    const code = new URLSearchParams(query).get('code')?.toUpperCase() ?? ''
    return <Play key={code} code={code} />
  }
  return (
    <main className="screen center">
      <h1>Quizspil</h1>
      <p>10 spørgsmål. Én vinder.</p>
      <a className="primary" href="#/play">Deltag med mobilen</a>
      <a className="secondary" href="#/host">Vær vært på storskærm</a>
    </main>
  )
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
