import { useEffect, useState } from 'react'
import { useStore } from './store'
import { EventSetup } from './components/EventSetup'
import { RoundControl } from './components/RoundControl'
import { JudgeEntry } from './components/JudgeEntry'
import { RoundResults } from './components/RoundResults'
import { AudienceDisplay } from './components/AudienceDisplay'
import { FloatingTimer } from './components/FloatingTimer'

type View = 'setup' | 'round' | 'judges' | 'results' | 'audience'

const TABS: { id: View; label: string }[] = [
  { id: 'setup', label: 'Event Setup' },
  { id: 'round', label: 'Round Control' },
  { id: 'judges', label: 'Judge Entry' },
  { id: 'results', label: 'Results' },
  { id: 'audience', label: 'Audience' },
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
    return <AudienceDisplay onClose={() => nav('round')} />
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
        {view === 'round' && <RoundControl goToJudges={() => nav('judges')} />}
        {view === 'judges' && <JudgeEntry />}
        {view === 'results' && <RoundResults />}
      </main>
      {view !== 'round' && <FloatingTimer />}
    </div>
  )
}
