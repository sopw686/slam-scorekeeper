import { useStore } from '../store'
import { rankRound, cumulativeStandings, computeBreakdown, fmtScore } from '../engine'

/**
 * Projector view. Open in a second window (it follows the host window live via
 * localStorage) or toggle in place. Shows the current poet, their revealed
 * score once posted, and standings when the round closes.
 */
export function AudienceDisplay({ onClose }: { onClose?: () => void }) {
  const { state } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)

  if (!round) {
    return (
      <div className="audience">
        {onClose && <CloseBtn onClose={onClose} />}
        <span className="kicker">{state.config.name}</span>
        <p className="poet-name">Slam Night</p>
      </div>
    )
  }

  if (round.status === 'closed') {
    const team = state.config.mode === 'team'
    if (team) {
      const standings = cumulativeStandings(state.rounds, state.config)
      return (
        <div className="audience">
          {onClose && <CloseBtn onClose={onClose} />}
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
        </div>
      )
    }
    const ranked = rankRound(round, state.config)
    return (
      <div className="audience">
        {onClose && <CloseBtn onClose={onClose} />}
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
      </div>
    )
  }

  const currentId = round.readingOrder[round.currentIndex]
  const perf = currentId ? round.performances[currentId] : undefined
  const poet = state.participants.find((p) => p.id === currentId)
  const revealed = perf?.status === 'scored'
  const breakdown = perf && revealed ? computeBreakdown(perf, state.config) : null

  return (
    <div className="audience">
      {onClose && <CloseBtn onClose={onClose} />}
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
    </div>
  )
}

function CloseBtn({ onClose }: { onClose: () => void }) {
  return (
    <button className="btn ghost small close-btn" onClick={onClose}>
      ✕ exit
    </button>
  )
}
