import { useStore } from '../store'
import { rankRound, cumulativeStandings, computeBreakdown, fmtScore } from '../engine'
import { AUDIENCE_BGS } from './EventSetup'
import type { AudienceBg, SlamEvent } from '../types'
import type { ReactNode } from 'react'

/**
 * Projector view. Open in a second window (it follows the host window live via
 * localStorage) or toggle in place. Shows the current poet, their revealed
 * score once posted, and standings when the round closes.
 */
function Shell({ state, onClose, children }: { state: SlamEvent; onClose?: () => void; children: ReactNode }) {
  const { dispatch } = useStore()
  return (
    <div className={`audience bg-${state.config.audienceBg}`}>
      <div className="bg-art" aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="blob b3" />
      </div>
      {onClose && <CloseBtn onClose={onClose} />}
      <select
        className="bg-picker"
        title="Background art"
        value={state.config.audienceBg}
        onChange={(e) =>
          dispatch({
            type: 'set-config',
            config: { ...state.config, audienceBg: e.target.value as AudienceBg },
          })
        }
      >
        {AUDIENCE_BGS.map((b) => (
          <option key={b.id} value={b.id}>
            {b.label}
          </option>
        ))}
      </select>
      <div className="audience-content">{children}</div>
    </div>
  )
}

export function AudienceDisplay({ onClose }: { onClose?: () => void }) {
  const { state } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)

  if (!round) {
    return (
      <Shell state={state} onClose={onClose}>
        <span className="kicker">{state.config.name}</span>
        <p className="poet-name">Slam Night</p>
      </Shell>
    )
  }

  if (round.status === 'closed') {
    const team = state.config.mode === 'team'
    if (team) {
      const standings = cumulativeStandings(state.rounds, state.config)
      return (
        <Shell state={state} onClose={onClose}>
          <span className="kicker">
            {state.config.name} · after {round.name} · Team standings
          </span>
          <table className="results" style={{ marginTop: '1.5rem' }}>
            <tbody>
              {standings.map((s) => {
                const poet = state.participants.find((p) => p.id === s.participantId)
                return (
                  <tr key={s.participantId} className={s.rank === 1 ? 'advancing' : ''}>
                    <td className="mono">{s.rank}</td>
                    <td style={{ textAlign: 'left' }}>{poet?.name ?? '?'}</td>
                    <td className="mono">{s.total.toFixed(1)}</td>
                    <td>{s.tiedForFirst ? 'tied for 1st' : ''}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Shell>
      )
    }
    const ranked = rankRound(round, state.config)
    return (
      <Shell state={state} onClose={onClose}>
        <span className="kicker">
          {state.config.name} · {round.name} · Final standings
        </span>
        <table className="results" style={{ marginTop: '1.5rem' }}>
          <tbody>
            {ranked.map((e) => {
              const poet = state.participants.find((p) => p.id === e.participantId)
              return (
                <tr key={e.participantId} className={e.advancing ? 'advancing' : ''}>
                  <td className="mono">{e.final === null ? '—' : e.rank}</td>
                  <td style={{ textAlign: 'left' }}>{poet?.name ?? '?'}</td>
                  <td className="mono">{fmtScore(e.final)}</td>
                  <td>{round.isTiebreaker ? (e.rank === 1 ? 'wins tie-break' : '') : e.advancing ? '→ advances' : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Shell>
    )
  }

  const currentId = round.readingOrder[round.currentIndex]
  const perf = currentId ? round.performances[currentId] : undefined
  const poet = state.participants.find((p) => p.id === currentId)
  const revealed = perf?.status === 'scored'
  const breakdown = perf && revealed ? computeBreakdown(perf, state.config) : null

  return (
    <Shell state={state} onClose={onClose}>
      <span className="kicker">
        {state.config.name} · {round.name}
      </span>
      <p className="poet-name">{poet?.name ?? '…'}</p>
      {revealed && breakdown ? (
        <div className="big-score" key={currentId}>
          {fmtScore(breakdown.final)}
        </div>
      ) : (
        <span className="kicker" style={{ color: 'var(--paper-dim)' }}>
          {perf?.status === 'performing' ? 'on the mic' : perf?.status === 'scoring' ? 'judges deliberating' : 'up next'}
        </span>
      )}
    </Shell>
  )
}

function CloseBtn({ onClose }: { onClose: () => void }) {
  return (
    <button className="btn ghost small close-btn" onClick={onClose}>
      ✕ exit
    </button>
  )
}
