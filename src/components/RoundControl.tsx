import { useEffect, useRef, useState } from 'react'
import { useStore, uid } from '../store'
import { fmtClock, timePenalty, computeBreakdown, fmtScore } from '../engine'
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

function RoundControlInner({ goToJudges }: { goToJudges: () => void }) {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)!
  const { config } = state

  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const startRef = useRef<number | null>(null)

  const currentId = round.readingOrder[round.currentIndex]
  const current = currentId ? round.performances[currentId] : undefined
  const poet = state.participants.find((p) => p.id === currentId)

  useEffect(() => {
    if (!running) return
    const t = setInterval(() => {
      if (startRef.current !== null) {
        setElapsed((Date.now() - startRef.current) / 1000)
      }
    }, 200)
    return () => clearInterval(t)
  }, [running])

  if (!currentId || !current) {
    return (
      <div>
        <RoundHeader />
        <div className="empty">This round has no poets in its reading order.</div>
      </div>
    )
  }

  const shownElapsed = current.status === 'scored' || current.status === 'scoring'
    ? (current.elapsedSec ?? 0)
    : elapsed
  const penalty = timePenalty(shownElapsed, config.timeRules)
  const overLimit = shownElapsed > config.timeRules.limitSec
  const inGrace =
    overLimit && shownElapsed <= config.timeRules.limitSec + config.timeRules.graceSec
  const hardStop =
    config.timeRules.hardStopSec !== null && shownElapsed >= config.timeRules.hardStopSec

  const startTimer = () => {
    startRef.current = Date.now()
    setElapsed(0)
    setRunning(true)
    dispatch({ type: 'set-perf-status', roundId: round.id, participantId: currentId, status: 'performing' })
  }

  const stopTimer = () => {
    setRunning(false)
    const finalElapsed = startRef.current !== null ? (Date.now() - startRef.current) / 1000 : elapsed
    dispatch({ type: 'set-elapsed', roundId: round.id, participantId: currentId, elapsedSec: Math.round(finalElapsed) })
    dispatch({ type: 'set-perf-status', roundId: round.id, participantId: currentId, status: 'scoring' })
  }

  const scoresIn = Object.keys(current.scores).length
  const allScoresIn = scoresIn >= config.judgeCount
  const breakdown = computeBreakdown(current, config)

  const advance = (dir: 1 | -1) => {
    const next = round.currentIndex + dir
    if (next >= 0 && next < round.readingOrder.length) {
      setRunning(false)
      setElapsed(0)
      startRef.current = null
      dispatch({ type: 'set-current', roundId: round.id, index: next })
    }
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
            Reading order is set. An unscored sacrificial poet can perform before you start — just
            don&rsquo;t start the timer for them here.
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
              {penalty > 0 && (
                <span className="over"> · time penalty −{penalty.toFixed(1)}</span>
              )}
              {hardStop && <span className="over"> · HARD STOP</span>}
            </div>
            <div className="row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
              {!running && current.status !== 'scored' && (
                <button className="btn" onClick={startTimer}>
                  {current.elapsedSec !== null ? 'Restart timer' : 'Start timer'}
                </button>
              )}
              {running && (
                <button className="btn danger" onClick={stopTimer}>
                  Stop timer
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
              ← Previous poet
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
                Next poet →
              </button>
            )}
          </div>
        </>
      )}

      <div className="card" style={{ marginTop: '1.2rem' }}>
        <h3>Reading order</h3>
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
        <h2>{round.name}</h2>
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
  const manualTypes = config.violationTypes
  const [typeId, setTypeId] = useState(manualTypes[0]?.id ?? '')
  const [intentional, setIntentional] = useState(false)
  const [appliedBy, setAppliedBy] = useState('Host')

  return (
    <div className="card">
      <h3>Violations</h3>
      <p className="hint" style={{ marginBottom: '0.6rem' }}>
        Time penalties are automatic. Log prop or custom violations here — every entry records who
        applied it.
      </p>
      <div className="row" style={{ marginBottom: '0.6rem' }}>
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)} style={{ flex: 1, minWidth: '8rem' }}>
          {manualTypes.map((v) => (
            <option key={v.id} value={v.id}>
              {v.label} (−{v.deduction})
            </option>
          ))}
        </select>
        <input
          type="text"
          value={appliedBy}
          onChange={(e) => setAppliedBy(e.target.value)}
          style={{ width: '7rem' }}
          title="Applied by"
        />
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={intentional}
          onChange={(e) => setIntentional(e.target.checked)}
        />
        Intentional (harsher penalty)
      </label>
      <button
        className="btn danger small"
        disabled={!typeId}
        onClick={() =>
          dispatch({
            type: 'add-violation',
            roundId,
            participantId,
            violation: {
              id: uid('applied'),
              typeId,
              intentional,
              appliedBy: appliedBy.trim() || 'Host',
            },
          })
        }
      >
        Log violation
      </button>
      {perf.violations.length > 0 && (
        <ul className="violation-log">
          {perf.violations.map((v) => {
            const t = config.violationTypes.find((x) => x.id === v.typeId)
            return (
              <li key={v.id}>
                <span>
                  {t?.label ?? v.typeId}
                  {v.intentional ? ' · intentional' : ''}{' '}
                  <span className="who">by {v.appliedBy}</span>
                </span>
                <button
                  className="btn ghost small"
                  onClick={() =>
                    dispatch({ type: 'remove-violation', roundId, participantId, violationId: v.id })
                  }
                >
                  Undo
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
