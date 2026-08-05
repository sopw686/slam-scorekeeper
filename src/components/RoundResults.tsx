import { useState } from 'react'
import { useStore } from '../store'
import { rankRound, cumulativeStandings, fmtScore } from '../engine'
import { buildTextSummary, downloadCsv } from '../export'
import { Breakdown } from './Breakdown'
import type { RankedEntry } from '../engine'

export function RoundResults() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)
  const team = state.config.mode === 'team'
  const [copied, setCopied] = useState(false)

  if (!round) return <div className="empty">No round selected.</div>

  const ranked = rankRound(round, state.config)
  const anyScores = ranked.some((e) => Object.keys(round.performances[e.participantId].scores).length > 0)
  const live = round.status === 'live'

  const copySummary = async () => {
    await navigator.clipboard.writeText(buildTextSummary(state))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div>
      <div className="spread" style={{ marginBottom: '1.2rem' }}>
        <div>
          <span className="kicker">{live ? 'Live preview — finalizes when the round closes' : 'Results'}</span>
          <h2>
            {round.name}
            {round.isTiebreaker && <span className="pill amber" style={{ marginLeft: '0.6rem' }}>tie-breaker</span>}
          </h2>
        </div>
        <div className="row">
          <select
            value={round.id}
            onChange={(e) => dispatch({ type: 'set-active-round', roundId: e.target.value })}
            style={{ width: 'auto' }}
          >
            {state.rounds.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.status})
              </option>
            ))}
          </select>
          {!team && !round.isTiebreaker && (
            <label className="field" style={{ marginBottom: 0 }}>
              <span className="lbl">Advance count</span>
              <input
                type="number"
                min={0}
                max={round.readingOrder.length}
                value={round.advanceCount}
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
          )}
          {round.status === 'closed' && (
            <button className="btn ghost" onClick={() => dispatch({ type: 'reopen-round', roundId: round.id })}>
              Reopen round
            </button>
          )}
          <button className="btn ghost" onClick={() => downloadCsv(state)}>
            Export CSV
          </button>
          <button className="btn ghost" onClick={copySummary}>
            {copied ? 'Copied!' : 'Copy summary'}
          </button>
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
                <th>{team ? 'Team' : 'Poet'}</th>
                <th className="mono">Final</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((e) => {
                const poet = state.participants.find((p) => p.id === e.participantId)
                const perf = round.performances[e.participantId]
                const showAdvance = !team && !round.isTiebreaker
                return (
                  <tr key={e.participantId} className={showAdvance && e.advancing ? 'advancing' : ''}>
                    <td className="mono">{e.final === null ? '—' : e.rank}</td>
                    <td>{poet?.name ?? '?'}</td>
                    <td className="mono">{fmtScore(e.final)}</td>
                    <td>
                      {perf.status === 'no-show' && <span className="pill rose">no-show</span>}{' '}
                      {showAdvance && e.advancing && <span className="pill mint">advancing</span>}{' '}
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

      {team && <TeamStandings />}

      {round.status === 'closed' && !team && !round.isTiebreaker && (
        <TiebreakerBuilder ranked={ranked} advanceCount={round.advanceCount} />
      )}
      {round.status === 'closed' &&
        (team ? <NextRotationBuilder /> : !round.isTiebreaker && <NextRoundBuilder advancers={ranked.filter((e) => e.advancing)} />)}
    </div>
  )
}

/** Team mode: summed finals across every non-tiebreaker rotation. */
function TeamStandings() {
  const { state, dispatch } = useStore()
  const scoring = state.rounds.filter((r) => !r.isTiebreaker)
  if (scoring.length === 0) return null
  const standings = cumulativeStandings(state.rounds, state.config)
  const tied = standings.filter((s) => s.tiedForFirst)
  const allClosed = scoring.every((r) => r.status === 'closed')
  const hasTiebreaker = state.rounds.some((r) => r.isTiebreaker)

  return (
    <div className="card" style={{ marginTop: '1.2rem', padding: 0, overflowX: 'auto' }}>
      <h3 style={{ padding: '1rem 1.2rem 0' }}>Cumulative standings</h3>
      <table className="results">
        <thead>
          <tr>
            <th className="mono">#</th>
            <th>Team</th>
            {scoring.map((r) => (
              <th key={r.id} className="mono">
                {r.name.replace(/^Rotation \d+ · /, '')}
              </th>
            ))}
            <th className="mono">Total</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((s) => {
            const poet = state.participants.find((p) => p.id === s.participantId)
            return (
              <tr key={s.participantId} className={s.rank === 1 ? 'advancing' : ''}>
                <td className="mono">{s.rank}</td>
                <td>
                  {poet?.name ?? '?'} {s.tiedForFirst && <span className="pill amber">tied for 1st</span>}
                </td>
                {scoring.map((r) => (
                  <td key={r.id} className="mono">
                    {s.perRound[r.id] != null ? s.perRound[r.id]!.toFixed(1) : '—'}
                  </td>
                ))}
                <td className="mono">{s.total.toFixed(1)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {tied.length > 1 && allClosed && !hasTiebreaker && (
        <div className="spread" style={{ padding: '0.8rem 1.2rem' }}>
          <p style={{ margin: 0 }}>
            {tied.length} teams are tied for first. Per NorthBeast rules the tie is only broken if a
            tied team asks for it — each sends one more poem.
          </p>
          <button
            className="btn"
            onClick={() =>
              dispatch({
                type: 'add-round',
                name: 'Tie-breaker',
                participantIds: tied.map((s) => s.participantId),
                advanceCount: 1,
                isTiebreaker: true,
              })
            }
          >
            Add tie-breaker round
          </button>
        </div>
      )}
    </div>
  )
}

/** Individual mode: offer a tie-breaker round for an unresolved tie at the cutoff. */
function TiebreakerBuilder({ ranked, advanceCount }: { ranked: RankedEntry[]; advanceCount: number }) {
  const { state, dispatch } = useStore()
  const tied = ranked.filter((e) => e.tiedAtCutoff)
  const alreadyNext = state.rounds.some((r) => {
    const round = state.rounds.find((x) => x.id === state.activeRoundId)!
    return r.order > round.order
  })
  if (tied.length < 2 || alreadyNext) return null
  const lockedIn = ranked.filter((e) => e.advancing && !e.tiedAtCutoff).length
  const contested = Math.max(1, advanceCount - lockedIn)

  return (
    <div className="card spread" style={{ marginTop: '1.2rem' }}>
      <p style={{ margin: 0 }}>
        {tied.length} poets are tied at the cutoff for {contested} spot{contested > 1 ? 's' : ''}.
        Instead of advancing everyone, you can run a tie-breaker round — each tied poet performs
        once more.
      </p>
      <button
        className="btn"
        onClick={() =>
          dispatch({
            type: 'add-round',
            name: 'Tie-breaker',
            participantIds: tied.map((e) => e.participantId),
            advanceCount: contested,
            isTiebreaker: true,
          })
        }
      >
        Add tie-breaker round
      </button>
    </div>
  )
}

function NextRoundBuilder({ advancers }: { advancers: { participantId: string }[] }) {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)!
  const alreadyNext = state.rounds.some((r) => r.order > round.order)
  const [advance, setAdvance] = useState<number | null>(null)
  if (advancers.length === 0 || alreadyNext) return null

  const defaultAdvance = Math.max(1, Math.ceil(advancers.length / 2))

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
      advanceCount: Math.min(ids.length, advance ?? defaultAdvance),
    })
  }

  return (
    <div className="card spread" style={{ marginTop: '1.2rem' }}>
      <p style={{ margin: 0 }}>
        Seed the next round with the {advancers.length} advancing poet{advancers.length > 1 ? 's' : ''}:
      </p>
      <div className="row">
        <label className="lbl row" style={{ marginBottom: 0, gap: '0.4rem' }}>
          top
          <input
            type="number"
            min={0}
            max={advancers.length}
            placeholder={String(defaultAdvance)}
            value={advance ?? ''}
            style={{ width: '4rem' }}
            onChange={(e) => setAdvance(e.target.value === '' ? null : Math.max(0, Number(e.target.value)))}
          />
          advance
        </label>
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

/** Team mode: every team performs again next rotation; only the order changes. */
function NextRotationBuilder() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)!
  const alreadyNext = state.rounds.some((r) => r.order > round.order)
  if (alreadyNext || round.isTiebreaker) return null

  const ranked = rankRound(round, state.config)

  const seed = (order: 'previous' | 'high-to-low' | 'random') => {
    let ids = [...round.readingOrder]
    if (order === 'high-to-low') ids = ranked.map((e) => e.participantId)
    if (order === 'random') {
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
      }
    }
    const n = state.rounds.filter((r) => !r.isTiebreaker).length + 1
    dispatch({
      type: 'add-round',
      name: `Rotation ${n}`,
      participantIds: ids,
      advanceCount: ids.length,
    })
  }

  return (
    <div className="card spread" style={{ marginTop: '1.2rem' }}>
      <p style={{ margin: 0 }}>
        Seed the next rotation (finals-stage convention: high to low from the previous round):
      </p>
      <div className="row">
        <button className="btn" onClick={() => seed('high-to-low')}>
          High → low
        </button>
        <button className="btn ghost" onClick={() => seed('previous')}>
          Same order
        </button>
        <button className="btn ghost" onClick={() => seed('random')}>
          Random draw
        </button>
      </div>
    </div>
  )
}
