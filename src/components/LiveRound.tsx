import { useEffect, useRef, useState } from 'react'
import { useStore, uid } from '../store'
import {
  computeBreakdown,
  cumulativeStandings,
  fmtClock,
  fmtScore,
  parseClock,
  rankRound,
  timePenalty,
  timerElapsed,
} from '../engine'
import type { Round } from '../types'

export function useTimerNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(t)
  }, [running])
  return running ? now : Date.now()
}

export function judgeLabels(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `Judge ${String.fromCharCode(65 + i)}`)
}

/**
 * The one live view: timer, reading order, score entry, times, and violations
 * all on a single score sheet. Rows drag to reorder; cells type like a
 * spreadsheet.
 */
export function LiveRound() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)

  if (!round) {
    return (
      <div className="empty">
        <p style={{ marginTop: 0 }}>No round yet. Add your roster and a round in Setup first.</p>
        {state.rounds.length > 0 && (
          <div className="row" style={{ justifyContent: 'center' }}>
            {state.rounds.map((r) => (
              <button
                key={r.id}
                className="btn ghost"
                onClick={() => dispatch({ type: 'set-active-round', roundId: r.id })}
              >
                {r.name}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return <LiveRoundInner key={round.id} round={round} />
}

function LiveRoundInner({ round }: { round: Round }) {
  const { state, dispatch } = useStore()
  const { config, timer } = state
  const team = config.mode === 'team'
  const noun = team ? 'team' : 'poet'

  const currentId = round.readingOrder[round.currentIndex]
  const current = currentId ? round.performances[currentId] : undefined
  const poet = state.participants.find((p) => p.id === currentId)

  const timerIsCurrent = timer.roundId === round.id && timer.participantId === currentId
  const running = timerIsCurrent && timer.startedAt !== null
  const now = useTimerNow(running)

  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)
  const gridRef = useRef<HTMLTableElement>(null)

  const judges = judgeLabels(config.judgeCount)
  const cols = judges.length + 1 // + time column

  const liveElapsed = timerIsCurrent ? timerElapsed(timer, now) : 0
  const shownElapsed =
    timerIsCurrent && (running || timer.accumulatedSec > 0)
      ? liveElapsed
      : (current?.elapsedSec ?? 0)
  const penalty = timePenalty(shownElapsed, config.timeRules)
  const overLimit = shownElapsed > config.timeRules.limitSec
  const inGrace =
    overLimit && shownElapsed <= config.timeRules.limitSec + config.timeRules.graceSec
  const hardStop =
    config.timeRules.hardStopSec !== null && shownElapsed >= config.timeRules.hardStopSec

  const saveTime = () => {
    if (!currentId || !current) return
    const sec = Math.round(timerElapsed(timer, Date.now()))
    dispatch({ type: 'timer-stop', at: Date.now() })
    dispatch({ type: 'set-elapsed', roundId: round.id, participantId: currentId, elapsedSec: sec })
    if (current.status === 'performing' || current.status === 'pending') {
      dispatch({ type: 'set-perf-status', roundId: round.id, participantId: currentId, status: 'scoring' })
    }
    dispatch({ type: 'timer-reset' })
  }

  const advance = (dir: 1 | -1) => {
    const next = round.currentIndex + dir
    if (next >= 0 && next < round.readingOrder.length) {
      dispatch({ type: 'timer-reset' })
      dispatch({ type: 'set-current', roundId: round.id, index: next })
    }
  }

  const reorder = (from: number, to: number) => {
    if (from === to) return
    const order = [...round.readingOrder]
    const [moved] = order.splice(from, 1)
    order.splice(to, 0, moved)
    dispatch({ type: 'update-round', roundId: round.id, patch: { readingOrder: order } })
  }

  const allScored = round.readingOrder.every((pid) => {
    const p = round.performances[pid]
    return p.status === 'scored' || p.status === 'no-show'
  })

  const focusCell = (row: number, col: number) => {
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-row="${row}"][data-col="${col}"]`,
    )
    el?.focus()
    el?.select()
  }

  const onCellKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => {
    const nav: Record<string, [number, number]> = {
      ArrowUp: [row - 1, col],
      ArrowDown: [row + 1, col],
      Enter: [row + 1, col],
      ArrowLeft: [row, col - 1],
      ArrowRight: [row, col + 1],
    }
    const target = nav[e.key]
    if (!target) return
    const input = e.currentTarget
    if (e.key === 'ArrowLeft' && (input.selectionStart ?? 0) > 0) return
    if (e.key === 'ArrowRight' && (input.selectionStart ?? 0) < input.value.length) return
    e.preventDefault()
    if (e.key === 'Enter') input.blur()
    const [r, c] = target
    if (r >= 0 && r < round.readingOrder.length && c >= 0 && c < cols) focusCell(r, c)
  }

  return (
    <div>
      <div className="spread" style={{ marginBottom: '1rem' }}>
        <div className="row">
          <select
            value={round.id}
            onChange={(e) => dispatch({ type: 'set-active-round', roundId: e.target.value })}
            style={{ width: 'auto', fontSize: '1rem' }}
          >
            {state.rounds.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.status})
              </option>
            ))}
          </select>
          {round.isTiebreaker && <span className="pill amber">tie-breaker</span>}
          <span className={`pill ${round.status === 'closed' ? 'dim' : round.status === 'live' ? 'amber' : 'mint'}`}>
            {round.status}
          </span>
        </div>
        <div className="row">
          {round.status === 'setup' && (
            <button className="btn" onClick={() => dispatch({ type: 'start-round', roundId: round.id })}>
              Start round
            </button>
          )}
          {round.status === 'live' && (
            <button
              className="btn"
              disabled={!allScored}
              title={allScored ? undefined : `Every ${noun} needs a posted score (or no-show) first`}
              onClick={() => dispatch({ type: 'close-round', roundId: round.id })}
            >
              Close round
            </button>
          )}
          {round.status === 'closed' && (
            <button className="btn ghost" onClick={() => dispatch({ type: 'reopen-round', roundId: round.id })}>
              Reopen round
            </button>
          )}
        </div>
      </div>

      {round.status === 'setup' && (
        <p className="hint" style={{ maxWidth: 'none' }}>
          Drag rows to set the reading order. A sacrificial {noun} can perform before you press
          Start round — just don&rsquo;t time or score them.
        </p>
      )}

      {round.status !== 'setup' && current && (
        <div className="timer-strip card">
          <div className="ts-poet">
            <span className="lbl" style={{ marginBottom: '0.1rem' }}>
              Now performing · {round.currentIndex + 1} of {round.readingOrder.length}
            </span>
            <strong>{poet?.name ?? '—'}</strong>
          </div>
          <div className={`ts-clock ${penalty > 0 || hardStop ? 'penalty' : inGrace ? 'grace' : ''}`}>
            {fmtClock(shownElapsed)}
          </div>
          <div className="ts-meta">
            limit {fmtClock(config.timeRules.limitSec)} + {config.timeRules.graceSec}s grace
            {penalty > 0 && <span className="over"> · penalty −{penalty.toFixed(1)}</span>}
            {hardStop && <span className="over"> · HARD STOP</span>}
          </div>
          <div className="row" style={{ gap: '0.45rem' }}>
            {!running ? (
              <button
                className="btn"
                onClick={() =>
                  dispatch({ type: 'timer-start', roundId: round.id, participantId: currentId, at: Date.now() })
                }
              >
                {timerIsCurrent && timer.accumulatedSec > 0 ? 'Resume' : 'Start timer'}
              </button>
            ) : (
              <button className="btn danger" onClick={() => dispatch({ type: 'timer-stop', at: Date.now() })}>
                Stop
              </button>
            )}
            {timerIsCurrent && (running || timer.accumulatedSec > 0) && (
              <button className="btn ghost" onClick={saveTime}>
                Save time
              </button>
            )}
            <span className="ts-nav">
              <button className="btn ghost small" disabled={round.currentIndex === 0} onClick={() => advance(-1)}>
                ← Prev
              </button>
              <button
                className="btn ghost small"
                disabled={round.currentIndex >= round.readingOrder.length - 1}
                onClick={() => advance(1)}
              >
                Next →
              </button>
            </span>
          </div>
        </div>
      )}

      <div className="live-layout">
        <div className="card sheet-card">
          <table className="results score-sheet" ref={gridRef}>
            <thead>
              <tr>
                <th className="drag-col"></th>
                <th className="mono">#</th>
                <th>{team ? 'Team' : 'Poet'}</th>
                {judges.map((j) => (
                  <th key={j} className="mono score-col" title={j}>
                    {j.replace('Judge ', '')}
                  </th>
                ))}
                <th className="mono">Time</th>
                <th>Deductions</th>
                <th className="mono">Final</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {round.readingOrder.map((pid, i) => (
                <SheetRow
                  key={pid}
                  round={round}
                  pid={pid}
                  index={i}
                  judges={judges}
                  isCurrent={i === round.currentIndex}
                  dragging={dragIndex === i}
                  dropTarget={overIndex === i && dragIndex !== null && dragIndex !== i}
                  onDragStart={() => setDragIndex(i)}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setOverIndex(i)
                  }}
                  onDrop={() => {
                    if (dragIndex !== null) reorder(dragIndex, i)
                    setDragIndex(null)
                    setOverIndex(null)
                  }}
                  onDragEnd={() => {
                    setDragIndex(null)
                    setOverIndex(null)
                  }}
                  onCellKeyDown={onCellKeyDown}
                />
              ))}
            </tbody>
          </table>
          <p className="sheet-footnote">
            Type scores straight into the cells (0–10, one decimal) — Enter or arrow keys move
            around like a spreadsheet. Time accepts 3:07 or seconds. Drag the ⠿ handle to reorder.
            Edited scores stay logged as corrections.
          </p>
        </div>

        <ReferencePanel round={round} />
      </div>
    </div>
  )
}

function SheetRow({
  round,
  pid,
  index,
  judges,
  isCurrent,
  dragging,
  dropTarget,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onCellKeyDown,
}: {
  round: Round
  pid: string
  index: number
  judges: string[]
  isCurrent: boolean
  dragging: boolean
  dropTarget: boolean
  onDragStart: () => void
  onDragOver: (e: React.DragEvent) => void
  onDrop: () => void
  onDragEnd: () => void
  onCellKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => void
}) {
  const { state, dispatch } = useStore()
  const { config } = state
  const perf = round.performances[pid]
  const person = state.participants.find((p) => p.id === pid)
  const b = computeBreakdown(perf, config)
  const noShow = perf.status === 'no-show'
  const scoresIn = Object.keys(perf.scores).length
  const allIn = scoresIn >= config.judgeCount

  const toggleViolation = (typeId: string) => {
    const applied = perf.violations.filter((v) => v.typeId === typeId)
    const type = config.violationTypes.find((t) => t.id === typeId)
    if (applied.length === 0) {
      dispatch({
        type: 'add-violation',
        roundId: round.id,
        participantId: pid,
        violation: { id: uid('applied'), typeId, intentional: false, appliedBy: 'Host' },
      })
      return
    }
    const v = applied[0]
    const supportsIntentional = Boolean(type?.retroactive || type?.intentionalDeduction !== undefined)
    if (supportsIntentional && !v.intentional) {
      // cycle: on -> intentional -> off
      dispatch({ type: 'remove-violation', roundId: round.id, participantId: pid, violationId: v.id })
      dispatch({
        type: 'add-violation',
        roundId: round.id,
        participantId: pid,
        violation: { ...v, intentional: true },
      })
    } else {
      for (const x of applied) {
        dispatch({ type: 'remove-violation', roundId: round.id, participantId: pid, violationId: x.id })
      }
    }
  }

  return (
    <tr
      className={[
        isCurrent && round.status === 'live' ? 'current' : '',
        dragging ? 'dragging' : '',
        dropTarget ? 'drop-target' : '',
        noShow ? 'no-show' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <td
        className="drag-col"
        draggable={round.status !== 'closed'}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        title="Drag to reorder"
      >
        {round.status !== 'closed' ? '⠿' : ''}
      </td>
      <td className="mono num-col">{index + 1}</td>
      <td className="name-col">
        {round.status === 'live' && !isCurrent ? (
          <button className="linkish" title="Make this the current performer" onClick={() => dispatch({ type: 'set-current', roundId: round.id, index })}>
            {person?.name ?? '?'}
          </button>
        ) : (
          <span>{person?.name ?? '?'}</span>
        )}
        {isCurrent && round.status === 'live' && <span className="pill amber">on mic</span>}
        {perf.status === 'scored' && <span className="pill mint">posted</span>}
      </td>
      {judges.map((j, col) => (
        <td key={j} className="mono cell-col">
          <GridCell
            row={index}
            col={col}
            disabled={noShow}
            value={perf.scores[j] !== undefined ? perf.scores[j].toFixed(1) : ''}
            onKeyDown={onCellKeyDown}
            commit={(raw) => {
              const t = raw.trim()
              if (t === '') {
                if (perf.scores[j] !== undefined) {
                  dispatch({ type: 'clear-score', roundId: round.id, participantId: pid, judge: j })
                }
                return true
              }
              const n = Number(t)
              if (Number.isNaN(n) || n < 0 || n > 10) return false
              dispatch({
                type: 'submit-score',
                roundId: round.id,
                participantId: pid,
                judge: j,
                score: Math.round(n * 10) / 10,
              })
              return true
            }}
          />
        </td>
      ))}
      <td className="mono cell-col">
        <GridCell
          row={index}
          col={judges.length}
          disabled={noShow}
          value={perf.elapsedSec !== null ? fmtClock(perf.elapsedSec) : ''}
          onKeyDown={onCellKeyDown}
          commit={(raw) => {
            if (raw.trim() === '') {
              dispatch({ type: 'set-elapsed', roundId: round.id, participantId: pid, elapsedSec: null })
              return true
            }
            const sec = parseClock(raw)
            if (sec === null) return false
            dispatch({ type: 'set-elapsed', roundId: round.id, participantId: pid, elapsedSec: sec })
            return true
          }}
        />
      </td>
      <td className="ded-col">
        {b.timeDeduction > 0 && (
          <span className="pill rose" title="Automatic time penalty">
            time −{b.timeDeduction.toFixed(1)}
          </span>
        )}
        {config.violationTypes.map((t) => {
          const applied = perf.violations.filter((v) => v.typeId === t.id)
          const on = applied.length > 0
          const intentional = on && applied[0].intentional
          const retro = intentional && t.retroactive
          return (
            <button
              key={t.id}
              className={`vio-chip ${on ? 'on' : ''} ${intentional ? 'intent' : ''}`}
              disabled={noShow}
              title={
                retro
                  ? `${t.label}: intentional — rescores to lowest in round − 2. Click to clear.`
                  : intentional
                    ? `${t.label} (intentional). Click to clear.`
                    : on
                      ? `${t.label} −${t.deduction.toFixed(1)} applied.${t.retroactive || t.intentionalDeduction !== undefined ? ' Click again if it was intentional,' : ' Click'} click to clear.`
                      : `Apply ${t.label} (−${t.deduction.toFixed(1)})`
              }
              onClick={() => toggleViolation(t.id)}
            >
              {t.label}
              {on && !retro && ` −${(intentional && t.intentionalDeduction !== undefined ? t.intentionalDeduction : t.deduction).toFixed(1)}`}
              {retro && ' !'}
            </button>
          )
        })}
      </td>
      <td className={`mono final-col ${perf.status === 'scored' ? 'posted' : ''}`}>
        {scoresIn > 0 ? fmtScore(b.final) : '—'}
      </td>
      <td className="action-col">
        {round.status !== 'closed' && (
          <>
            {!noShow && allIn && perf.status !== 'scored' && (
              <button
                className="btn small"
                title="Reveal this score on the audience screen"
                onClick={() => dispatch({ type: 'set-perf-status', roundId: round.id, participantId: pid, status: 'scored' })}
              >
                Post
              </button>
            )}
            <button
              className="btn ghost small"
              onClick={() =>
                dispatch({
                  type: 'set-perf-status',
                  roundId: round.id,
                  participantId: pid,
                  status: noShow ? 'pending' : 'no-show',
                })
              }
            >
              {noShow ? 'undo' : 'no-show'}
            </button>
          </>
        )}
      </td>
    </tr>
  )
}

function GridCell({
  row,
  col,
  value,
  commit,
  onKeyDown,
  disabled,
}: {
  row: number
  col: number
  value: string
  commit: (raw: string) => boolean
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => void
  disabled?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  return (
    <input
      type="text"
      inputMode="decimal"
      className={`grid-cell ${invalid ? 'invalid' : ''}`}
      data-row={row}
      data-col={col}
      disabled={disabled}
      value={draft ?? value}
      onFocus={(e) => {
        setDraft(value)
        e.currentTarget.select()
      }}
      onChange={(e) => {
        setDraft(e.target.value)
        setInvalid(false)
      }}
      onBlur={() => {
        if (draft !== null && draft !== value) setInvalid(!commit(draft))
        setDraft(null)
      }}
      onKeyDown={(e) => onKeyDown(e, row, col)}
    />
  )
}

/**
 * Sits beside the sheet: the previous round's finals (individual) or the
 * running cumulative totals (team) — the numbers a host keeps glancing at.
 */
function ReferencePanel({ round }: { round: Round }) {
  const { state } = useStore()
  const { config } = state
  const team = config.mode === 'team'

  if (team) {
    const scoring = state.rounds.filter((r) => !r.isTiebreaker)
    const standings = cumulativeStandings(state.rounds, config)
    if (standings.length === 0) return null
    return (
      <div className="card ref-panel">
        <h3>Bout totals so far</h3>
        <table className="results ref-table">
          <thead>
            <tr>
              <th className="mono">#</th>
              <th>Team</th>
              {scoring.map((r, i) => (
                <th key={r.id} className="mono" title={r.name}>
                  R{i + 1}
                </th>
              ))}
              <th className="mono">Total</th>
            </tr>
          </thead>
          <tbody>
            {standings.map((s) => {
              const p = state.participants.find((x) => x.id === s.participantId)
              return (
                <tr key={s.participantId}>
                  <td className="mono">{s.rank}</td>
                  <td>{p?.name ?? '?'}</td>
                  {scoring.map((r) => (
                    <td key={r.id} className="mono">
                      {s.perRound[r.id] != null ? s.perRound[r.id]!.toFixed(1) : '·'}
                    </td>
                  ))}
                  <td className="mono strong">{s.total.toFixed(1)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  const prev = [...state.rounds]
    .filter((r) => r.order < round.order && !r.isTiebreaker)
    .sort((a, b) => b.order - a.order)[0]
  if (!prev) return null
  const ranked = rankRound(prev, config)
  const anyScores = ranked.some((e) => Object.keys(prev.performances[e.participantId].scores).length > 0)
  if (!anyScores) return null

  return (
    <div className="card ref-panel">
      <h3>{prev.name} scores</h3>
      <table className="results ref-table">
        <thead>
          <tr>
            <th className="mono">#</th>
            <th>Poet</th>
            <th className="mono">Final</th>
          </tr>
        </thead>
        <tbody>
          {ranked.map((e) => {
            const p = state.participants.find((x) => x.id === e.participantId)
            return (
              <tr key={e.participantId} className={e.advancing ? 'advancing' : ''}>
                <td className="mono">{e.final === null ? '—' : e.rank}</td>
                <td>{p?.name ?? '?'}</td>
                <td className="mono">{fmtScore(e.final)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="sheet-footnote" style={{ padding: '0.5rem 0 0' }}>
        Highlighted poets advanced into this round.
      </p>
    </div>
  )
}
