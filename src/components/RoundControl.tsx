import { useEffect, useState } from 'react'
import { useStore, uid } from '../store'
import { fmtClock, timePenalty, timerElapsed, computeBreakdown, fmtScore } from '../engine'
import { Breakdown } from './Breakdown'

export function RoundControl({ goToJudges }: { goToJudges: () => void }) {
  const { state } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)

  if (!round) {
    return (
      <div className="empty">
        No round selected. Create one in Event Setup, then pick it here.
        <RoundPicker />
      </div>
    )
  }

  return <RoundControlInner key={round.id} goToJudges={goToJudges} />
}

function RoundPicker() {
  const { state, dispatch } = useStore()
  if (state.rounds.length === 0) return null
  return (
    <div className="row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
      {state.rounds.map((r) => (
        <button
          key={r.id}
          className={`btn ${state.activeRoundId === r.id ? '' : 'ghost'}`}
          onClick={() => dispatch({ type: 'set-active-round', roundId: r.id })}
        >
          {r.name}
        </button>
      ))}
    </div>
  )
}

/** re-renders on an interval while the store timer is running */
export function useTimerNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(t)
  }, [running])
  return running ? now : Date.now()
}

function RoundControlInner({ goToJudges }: { goToJudges: () => void }) {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)!
  const { config, timer } = state
  const team = config.mode === 'team'

  const currentId = round.readingOrder[round.currentIndex]
  const current = currentId ? round.performances[currentId] : undefined
  const poet = state.participants.find((p) => p.id === currentId)

  const timerIsCurrent = timer.roundId === round.id && timer.participantId === currentId
  const running = timerIsCurrent && timer.startedAt !== null
  const now = useTimerNow(running)

  if (!currentId || !current) {
    return (
      <div>
        <RoundHeader />
        <div className="empty">This round has no {team ? 'teams' : 'poets'} in its reading order.</div>
      </div>
    )
  }

  const liveElapsed = timerIsCurrent ? timerElapsed(timer, now) : 0
  const shownElapsed =
    timerIsCurrent && (running || timer.accumulatedSec > 0)
      ? liveElapsed
      : (current.elapsedSec ?? 0)
  const penalty = timePenalty(shownElapsed, config.timeRules)
  const overLimit = shownElapsed > config.timeRules.limitSec
  const inGrace =
    overLimit && shownElapsed <= config.timeRules.limitSec + config.timeRules.graceSec
  const hardStop =
    config.timeRules.hardStopSec !== null && shownElapsed >= config.timeRules.hardStopSec

  const saveTime = () => {
    const sec = Math.round(timerElapsed(timer, Date.now()))
    dispatch({ type: 'timer-stop', at: Date.now() })
    dispatch({ type: 'set-elapsed', roundId: round.id, participantId: currentId, elapsedSec: sec })
    if (current.status === 'performing' || current.status === 'pending') {
      dispatch({ type: 'set-perf-status', roundId: round.id, participantId: currentId, status: 'scoring' })
    }
    dispatch({ type: 'timer-reset' })
  }

  const scoresIn = Object.keys(current.scores).length
  const allScoresIn = scoresIn >= config.judgeCount
  const breakdown = computeBreakdown(current, config)

  const advance = (dir: 1 | -1) => {
    const next = round.currentIndex + dir
    if (next >= 0 && next < round.readingOrder.length) {
      dispatch({ type: 'timer-reset' })
      dispatch({ type: 'set-current', roundId: round.id, index: next })
    }
  }

  const move = (from: number, to: number) => {
    if (to < 0 || to >= round.readingOrder.length) return
    const order = [...round.readingOrder]
    ;[order[from], order[to]] = [order[to], order[from]]
    dispatch({ type: 'update-round', roundId: round.id, patch: { readingOrder: order } })
  }

  const allScored = round.readingOrder.every((pid) => {
    const p = round.performances[pid]
    return p.status === 'scored' || p.status === 'no-show'
  })

  return (
    <div>
      <RoundHeader />

      {round.status === 'setup' && (
        <div className="card spread">
          <p style={{ margin: 0 }}>
            Reading order is set (reorder it below any time). An unscored sacrificial{' '}
            {team ? 'piece' : 'poet'} can perform before you start — just don&rsquo;t start the
            timer for them here.
          </p>
          <button className="btn" onClick={() => dispatch({ type: 'start-round', roundId: round.id })}>
            Go live
          </button>
        </div>
      )}

      {round.status !== 'setup' && (
        <>
          <div className="card timer-block">
            <span className="kicker">
              Now performing · {round.currentIndex + 1} of {round.readingOrder.length}
            </span>
            <p className="now-performing">
              <em>{poet?.name ?? 'Unknown'}</em>
            </p>
            <div
              className={`timer-clock ${penalty > 0 || hardStop ? 'penalty' : inGrace ? 'grace' : ''}`}
            >
              {fmtClock(shownElapsed)}
            </div>
            <div className="timer-status">
              limit {fmtClock(config.timeRules.limitSec)} · grace{' '}
              {config.timeRules.graceSec}s
              {current.elapsedSec !== null && !running && (
                <span> · saved {fmtClock(current.elapsedSec)}</span>
              )}
              {penalty > 0 && (
                <span className="over"> · time penalty −{penalty.toFixed(1)}</span>
              )}
              {hardStop && <span className="over"> · HARD STOP</span>}
            </div>
            <div className="row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
              {!running && (
                <button
                  className="btn"
                  onClick={() =>
                    dispatch({ type: 'timer-start', roundId: round.id, participantId: currentId, at: Date.now() })
                  }
                >
                  {timerIsCurrent && timer.accumulatedSec > 0 ? 'Resume timer' : 'Start timer'}
                </button>
              )}
              {running && (
                <button className="btn danger" onClick={() => dispatch({ type: 'timer-stop', at: Date.now() })}>
                  Stop timer
                </button>
              )}
              {timerIsCurrent && (running || timer.accumulatedSec > 0) && (
                <button className="btn" onClick={saveTime}>
                  Save time
                </button>
              )}
              {!running && current.status !== 'scored' && (
                <button
                  className="btn ghost"
                  onClick={() =>
                    dispatch({
                      type: 'set-perf-status',
                      roundId: round.id,
                      participantId: currentId,
                      status: current.status === 'no-show' ? 'pending' : 'no-show',
                    })
                  }
                >
                  {current.status === 'no-show' ? 'Undo no-show' : 'Mark no-show'}
                </button>
              )}
            </div>
          </div>

          <div className="grid-2">
            <ViolationPanel roundId={round.id} participantId={currentId} />

            <div className="card">
              <h3>Scores</h3>
              <p className="hint" style={{ marginBottom: '0.6rem' }}>
                {scoresIn} of {config.judgeCount} judges in
                {allScoresIn ? ' — all scores received.' : '.'}
              </p>
              <div className="row" style={{ marginBottom: '0.8rem' }}>
                <button className="btn" onClick={goToJudges}>
                  Open judge entry
                </button>
                {allScoresIn && current.status !== 'scored' && (
                  <button
                    className="btn ghost"
                    onClick={() =>
                      dispatch({
                        type: 'set-perf-status',
                        roundId: round.id,
                        participantId: currentId,
                        status: 'scored',
                      })
                    }
                  >
                    Post score · {fmtScore(breakdown.final)}
                  </button>
                )}
              </div>
              {scoresIn > 0 && (
                <details className="breakdown-toggle" open={current.status === 'scored'}>
                  <summary>Score breakdown</summary>
                  <Breakdown perf={current} config={config} />
                </details>
              )}
            </div>
          </div>

          <div className="spread" style={{ marginTop: '0.5rem' }}>
            <button className="btn ghost" disabled={round.currentIndex === 0} onClick={() => advance(-1)}>
              ← Previous {team ? 'team' : 'poet'}
            </button>
            {allScored && round.status === 'live' ? (
              <button className="btn" onClick={() => dispatch({ type: 'close-round', roundId: round.id })}>
                Close round &amp; rank
              </button>
            ) : (
              <button
                className="btn ghost"
                disabled={round.currentIndex >= round.readingOrder.length - 1}
                onClick={() => advance(1)}
              >
                Next {team ? 'team' : 'poet'} →
              </button>
            )}
          </div>
        </>
      )}

      <div className="card" style={{ marginTop: '1.2rem' }}>
        <h3>Reading order</h3>
        <p className="hint" style={{ marginBottom: '0.4rem' }}>
          Use ↑↓ to reorder — scores stay with the {team ? 'team' : 'poet'}.
        </p>
        <ul className="roster">
          {round.readingOrder.map((pid, i) => {
            const p = state.participants.find((x) => x.id === pid)
            const perf = round.performances[pid]
            const b = computeBreakdown(perf, config)
            return (
              <li key={pid}>
                <span className="num">{i + 1}</span>
                <span className="name" style={{ opacity: perf.status === 'no-show' ? 0.4 : 1 }}>
                  {p?.name ?? '?'}
                </span>
                {i === round.currentIndex && round.status === 'live' && (
                  <span className="pill amber">on deck</span>
                )}
                {perf.status === 'no-show' && <span className="pill rose">no-show</span>}
                {perf.status === 'scored' && (
                  <span className="pill mint">{fmtScore(b.final)}</span>
                )}
                {round.status !== 'closed' && (
                  <span className="row" style={{ gap: '0.25rem' }}>
                    <button className="btn ghost small" disabled={i === 0} onClick={() => move(i, i - 1)}>
                      ↑
                    </button>
                    <button
                      className="btn ghost small"
                      disabled={i === round.readingOrder.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      ↓
                    </button>
                  </span>
                )}
                {round.status === 'live' && i !== round.currentIndex && (
                  <button
                    className="btn ghost small"
                    onClick={() => dispatch({ type: 'set-current', roundId: round.id, index: i })}
                  >
                    Jump
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

function RoundHeader() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)!
  return (
    <div className="spread" style={{ marginBottom: '1.2rem' }}>
      <div>
        <span className="kicker">Round control</span>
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
        <span className={`pill ${round.status === 'closed' ? 'dim' : round.status === 'live' ? 'amber' : 'mint'}`}>
          {round.status}
        </span>
      </div>
    </div>
  )
}

function ViolationPanel({ roundId, participantId }: { roundId: string; participantId: string }) {
  const { state, dispatch } = useStore()
  const { config } = state
  const round = state.rounds.find((r) => r.id === roundId)!
  const perf = round.performances[participantId]
  const [appliedBy, setAppliedBy] = useState('Host')

  const toggleType = (typeId: string, on: boolean) => {
    if (on) {
      dispatch({
        type: 'add-violation',
        roundId,
        participantId,
        violation: { id: uid('applied'), typeId, intentional: false, appliedBy: appliedBy.trim() || 'Host' },
      })
    } else {
      for (const v of perf.violations.filter((x) => x.typeId === typeId)) {
        dispatch({ type: 'remove-violation', roundId, participantId, violationId: v.id })
      }
    }
  }

  const setIntentional = (violationId: string, intentional: boolean) => {
    const v = perf.violations.find((x) => x.id === violationId)
    if (!v) return
    dispatch({ type: 'remove-violation', roundId, participantId, violationId })
    dispatch({ type: 'add-violation', roundId, participantId, violation: { ...v, intentional } })
  }

  return (
    <div className="card">
      <h3>Violations</h3>
      <p className="hint" style={{ marginBottom: '0.6rem' }}>
        Time penalties are automatic. Check each violation that applies to this performance — every
        entry records who applied it.
      </p>
      <div className="violation-checks">
        {config.violationTypes.map((t) => {
          const applied = perf.violations.filter((v) => v.typeId === t.id)
          const on = applied.length > 0
          return (
            <div key={t.id} className="violation-check-row">
              <label className="check" style={{ marginBottom: 0 }}>
                <input type="checkbox" checked={on} onChange={(e) => toggleType(t.id, e.target.checked)} />
                {t.label} <span className="ded-tag">−{t.deduction.toFixed(1)}</span>
              </label>
              {on &&
                applied.map((v) => (
                  <span key={v.id} className="row" style={{ gap: '0.5rem', paddingLeft: '1.6rem' }}>
                    {(t.intentionalDeduction !== undefined || t.retroactive) && (
                      <label className="check" style={{ marginBottom: 0, fontSize: '0.8rem' }}>
                        <input
                          type="checkbox"
                          checked={v.intentional}
                          onChange={(e) => setIntentional(v.id, e.target.checked)}
                        />
                        intentional{t.retroactive ? ' (rescores to lowest − 2)' : ''}
                      </label>
                    )}
                    <span className="who">by {v.appliedBy}</span>
                  </span>
                ))}
            </div>
          )
        })}
      </div>
      <label className="field" style={{ marginTop: '0.7rem', marginBottom: 0 }}>
        <span className="lbl">Applied by</span>
        <input
          type="text"
          value={appliedBy}
          onChange={(e) => setAppliedBy(e.target.value)}
          style={{ width: '9rem' }}
        />
      </label>
    </div>
  )
}
