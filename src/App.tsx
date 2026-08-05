import { useEffect, useState } from 'react'
import { useStore } from './store'
import { EventSetup } from './components/EventSetup'
import { LiveRound } from './components/LiveRound'
import { RoundResults } from './components/RoundResults'
import { AudienceDisplay } from './components/AudienceDisplay'
import { FloatingTimer } from './components/FloatingTimer'

type View = 'setup' | 'live' | 'results' | 'audience'

const TABS: { id: View; label: string }[] = [
  { id: 'setup', label: 'Setup' },
  { id: 'live', label: 'Score sheet' },
  { id: 'results', label: 'Results' },
  { id: 'audience', label: 'Audience screen' },
]

function viewFromHash(): View {
  const h = window.location.hash.replace(/^#\/?/, '')
  return (TABS.some((t) => t.id === h) ? h : 'setup') as View
}

export default function App() {
  const { state } = useStore()
  const [view, setView] = useState<View>(viewFromHash)

  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const nav = (v: View) => {
    window.location.hash = `/${v}`
    setView(v)
  }

  if (view === 'audience') {
    return <AudienceDisplay onClose={() => nav('live')} />
  }

  return (
    <div className="shell">
      <header className="masthead">
        <h1>
          Slam <em>Scorekeeper</em>
        </h1>
        <span className="event-name">{state.config.name}</span>
      </header>
      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={view === t.id ? 'active' : ''}
            onClick={() => {
              if (t.id === 'audience') {
                // projector: open in its own window; it follows this one live
                window.open(`${window.location.pathname}#/audience`, 'slam-audience')
              } else {
                nav(t.id)
              }
            }}
          >
            {t.label}
            {t.id === 'audience' ? ' ↗' : ''}
          </button>
        ))}
      </nav>
      <main>
        {view === 'setup' && <EventSetup />}
        {view === 'live' && <LiveRound />}
        {view === 'results' && <RoundResults />}
      </main>
      {view !== 'live' && <FloatingTimer />}
    </div>
  )
}
