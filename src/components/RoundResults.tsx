import { useStore } from '../store'
import { rankRound, fmtScore } from '../engine'
import { Breakdown } from './Breakdown'

export function RoundResults() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)

  if (!round) return <div className="empty">No round selected.</div>

  const ranked = rankRound(round, state.config)
  const anyScores = ranked.some((e) => Object.keys(round.performances[e.participantId].scores).length > 0)
  const live = round.status === 'live'

  return (
    <div>
      <div className="spread" style={{ marginBottom: '1.2rem' }}>
        <div>
          <span className="kicker">{live ? 'Live preview — finalizes when the round closes' : 'Results'}</span>
          <h2>{round.name}</h2>
        </div>
        <div className="row">
          <label className="field" style={{ marginBottom: 0 }}>
            <span className="lbl">Advance count</span>
            <input
              type="number"
              min={0}
              max={round.readingOrder.length}
              value={round.advanceCount}
              disabled={round.status === 'closed'}
              onChange={(e) =>
                dispatch({
                  type: 'update-round',
                  roundId: round.id,
                  patch: { advanceCount: Math.max(0, Number(e.target.value) || 0) },
                })
              }
              style={{ width: '5.5rem' }}
            />
          </label>
          {round.status === 'closed' && (
            <button className="btn ghost" onClick={() => dispatch({ type: 'reopen-round', roundId: round.id })}>
              Reopen round
            </button>
          )}
        </div>
      </div>

      {!anyScores ? (
        <div className="empty">No scores yet — the standings will build here as judges submit.</div>
      ) : (
        <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="results">
            <thead>
              <tr>
                <th className="mono">#</th>
                <th>Poet</th>
                <th className="mono">Final</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((e) => {
                const poet = state.participants.find((p) => p.id === e.participantId)
                const perf = round.performances[e.participantId]
                return (
                  <tr key={e.participantId} className={e.advancing ? 'advancing' : ''}>
                    <td className="mono">{e.final === null ? '—' : e.rank}</td>
                    <td>{poet?.name ?? '?'}</td>
                    <td className="mono">{fmtScore(e.final)}</td>
                    <td>
                      {perf.status === 'no-show' && <span className="pill rose">no-show</span>}{' '}
                      {e.advancing && <span className="pill mint">advancing</span>}{' '}
                      {e.tiedAtCutoff && <span className="pill amber">tie at cutoff</span>}{' '}
                      {e.breakdown.retroactive && <span className="pill rose">rescored</span>}
                    </td>
                    <td>
                      {Object.keys(perf.scores).length > 0 && (
                        <details className="breakdown-toggle">
                          <summary>math</summary>
                          <Breakdown perf={perf} config={state.config} finalOverride={e.final} />
                        </details>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {round.status === 'closed' && <NextRoundBuilder advancers={ranked.filter((e) => e.advancing)} />}
    </div>
  )
}

function NextRoundBuilder({ advancers }: { advancers: { participantId: string }[] }) {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)!
  const alreadyNext = state.rounds.some((r) => r.order > round.order)
  if (advancers.length === 0 || alreadyNext) return null

  const seed = (order: 'results' | 'reversed' | 'random') => {
    let ids = advancers.map((a) => a.participantId)
    if (order === 'reversed') ids = [...ids].reverse()
    if (order === 'random') {
      ids = [...ids]
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
      }
    }
    dispatch({
      type: 'add-round',
      name: `Round ${state.rounds.length + 1}`,
      participantIds: ids,
      advanceCount: Math.max(1, Math.ceil(ids.length / 2)),
    })
  }

  return (
    <div className="card spread" style={{ marginTop: '1.2rem' }}>
      <p style={{ margin: 0 }}>
        Seed the next round with the {advancers.length} advancing poet{advancers.length > 1 ? 's' : ''}:
      </p>
      <div className="row">
        <button className="btn ghost" onClick={() => seed('results')}>
          Results order
        </button>
        <button className="btn ghost" onClick={() => seed('reversed')}>
          Reversed
        </button>
        <button className="btn" onClick={() => seed('random')}>
          Random draw
        </button>
      </div>
    </div>
  )
}
