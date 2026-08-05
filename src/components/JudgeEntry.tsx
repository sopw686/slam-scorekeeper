import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { fmtScore, fmtClock, parseClock, computeBreakdown } from '../engine'

export function JudgeEntry() {
  const { state } = useStore()
  const [mode, setMode] = useState<'pad' | 'grid'>('pad')

  return (
    <div>
      <div className="row" style={{ justifyContent: 'center', marginBottom: '1rem' }}>
        <button className={`btn ${mode === 'pad' ? '' : 'ghost'} small`} onClick={() => setMode('pad')}>
          Judge pad
        </button>
        <button className={`btn ${mode === 'grid' ? '' : 'ghost'} small`} onClick={() => setMode('grid')}>
          Score grid
        </button>
      </div>
      {mode === 'pad' ? <JudgePad /> : <ScoreGrid />}
      {mode === 'grid' && state.config.mode === 'team' && (
        <p className="hint" style={{ margin: '0.8rem auto 0', textAlign: 'center' }}>
          Rows are teams — one row per performance in this rotation.
        </p>
      )}
    </div>
  )
}

function judgeLabels(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `Judge ${String.fromCharCode(65 + i)}`)
}

/**
 * Pass-the-device score entry: one pad per judge seat. Seats are attribution
 * only — scores land in an unordered set, so entry order never matters.
 * Accepts both screen taps and keyboard typing (digits, '.', Backspace, Enter).
 */
function JudgePad() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)
  const [judgeIdx, setJudgeIdx] = useState(0)
  const [entry, setEntry] = useState('')
  const entryRef = useRef(entry)
  entryRef.current = entry

  const currentId = round?.readingOrder[round.currentIndex]
  const perf = round && currentId ? round.performances[currentId] : undefined
  const scoreable = round?.status === 'live' && perf && perf.status !== 'no-show'

  useEffect(() => {
    if (!scoreable) return
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (/^[0-9]$/.test(e.key) || e.key === '.') {
        e.preventDefault()
        press(e.key)
      } else if (e.key === 'Backspace') {
        e.preventDefault()
        press('⌫')
      } else if (e.key === 'Enter') {
        e.preventDefault()
        submitRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoreable])

  const press = (key: string) => {
    if (key === '⌫') {
      setEntry((e) => e.slice(0, -1))
      return
    }
    setEntry((e) => {
      if (key === '.' && e.includes('.')) return e
      const next = e + key
      const n = Number(next)
      return !Number.isNaN(n) && n <= 10 && next.length <= 4 ? next : e
    })
  }

  const submitRef = useRef(() => {})

  if (!round || round.status !== 'live') {
    return <div className="empty">No live round. Start a round in Round Control first.</div>
  }

  const poet = state.participants.find((p) => p.id === currentId)

  if (!currentId || !perf) {
    return <div className="empty">No one is up.</div>
  }
  if (perf.status === 'no-show') {
    return <div className="empty">{poet?.name} is marked no-show — nothing to score.</div>
  }

  const judges = judgeLabels(state.config.judgeCount)
  const judge = judges[judgeIdx]
  const existing = perf.scores[judge]

  const parsed = entry === '' ? null : Number(entry)
  const valid = parsed !== null && !Number.isNaN(parsed) && parsed >= 0 && parsed <= 10

  const submit = () => {
    const p = entryRef.current === '' ? null : Number(entryRef.current)
    if (p === null || Number.isNaN(p) || p < 0 || p > 10) return
    dispatch({
      type: 'submit-score',
      roundId: round.id,
      participantId: currentId,
      judge,
      score: Math.round(p * 10) / 10,
    })
    setEntry('')
    const nextUnscored = judges.findIndex((j, i) => i !== judgeIdx && perf.scores[j] === undefined && j !== judge)
    if (nextUnscored >= 0) setJudgeIdx(nextUnscored)
  }
  submitRef.current = submit

  return (
    <div className="judge-pad">
      <span className="kicker">Scoring</span>
      <h2>
        {poet?.name} <span style={{ color: 'var(--paper-dim)', fontWeight: 400 }}>· {round.name}</span>
      </h2>
      <p className="hint" style={{ margin: '0 auto 1.2rem' }}>
        Pass the device down the panel — any order works. Tap or type: 0.0 to 10.0, one decimal,
        Enter submits.
      </p>

      <div className="judge-chips">
        {judges.map((j, i) => (
          <button
            key={j}
            className={i === judgeIdx ? 'active' : perf.scores[j] !== undefined ? 'done' : ''}
            onClick={() => {
              setJudgeIdx(i)
              setEntry('')
            }}
          >
            {j}
            {perf.scores[j] !== undefined ? ` · ${perf.scores[j].toFixed(1)}` : ''}
          </button>
        ))}
      </div>

      <div className="score-display">{entry === '' ? (existing !== undefined ? fmtScore(existing) : '_._') : entry}</div>
      {existing !== undefined && entry === '' && (
        <p className="hint" style={{ margin: '0.3rem auto 0' }}>
          {judge} already scored — entering a new value logs a visible correction.
        </p>
      )}

      <div className="pad-grid">
        {['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', '⌫'].map((k) => (
          <button key={k} onClick={() => press(k)}>
            {k}
          </button>
        ))}
      </div>

      <button className="btn" disabled={!valid} onClick={submit} style={{ minWidth: '10rem' }}>
        Submit for {judge}
      </button>
    </div>
  )
}

/**
 * Spreadsheet-style entry: every poet × every judge for any round, editable
 * even after the round closes (corrections stay logged). Tab / Enter / arrow
 * keys move between cells.
 */
function ScoreGrid() {
  const { state, dispatch } = useStore()
  const [roundId, setRoundId] = useState(state.activeRoundId)
  const round = state.rounds.find((r) => r.id === roundId) ?? state.rounds.find((r) => r.id === state.activeRoundId)
  const gridRef = useRef<HTMLTableElement>(null)

  if (!round) return <div className="empty">No rounds yet.</div>

  const judges = judgeLabels(state.config.judgeCount)
  const cols = judges.length + 1 // + time column

  const focusCell = (row: number, col: number) => {
    const el = gridRef.current?.querySelector<HTMLInputElement>(
      `input[data-row="${row}"][data-col="${col}"]`,
    )
    el?.focus()
    el?.select()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => {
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
    // let left/right move the caret inside the text until it hits an edge
    if (e.key === 'ArrowLeft' && (input.selectionStart ?? 0) > 0) return
    if (e.key === 'ArrowRight' && (input.selectionStart ?? 0) < input.value.length) return
    e.preventDefault()
    if (e.key === 'Enter') input.blur()
    const [r, c] = target
    if (r >= 0 && r < round.readingOrder.length && c >= 0 && c < cols) focusCell(r, c)
  }

  return (
    <div>
      <div className="spread" style={{ marginBottom: '0.8rem' }}>
        <div>
          <span className="kicker">Score grid</span>
          <h2 style={{ fontSize: '1.3rem' }}>Type scores like a spreadsheet</h2>
        </div>
        <select
          value={round.id}
          onChange={(e) => setRoundId(e.target.value)}
          style={{ width: 'auto' }}
        >
          {state.rounds.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} ({r.status})
            </option>
          ))}
        </select>
      </div>
      <p className="hint">
        Every cell is editable at any point — even after the round closes — so late corrections are
        never locked out. Changed scores are logged as corrections. Time accepts m:ss or seconds.
      </p>
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="results score-grid" ref={gridRef}>
          <thead>
            <tr>
              <th>{state.config.mode === 'team' ? 'Team' : 'Poet'}</th>
              {judges.map((j) => (
                <th key={j} className="mono">
                  {j.replace('Judge ', 'J·')}
                </th>
              ))}
              <th className="mono">Time</th>
              <th className="mono">Final</th>
            </tr>
          </thead>
          <tbody>
            {round.readingOrder.map((pid, row) => {
              const poet = state.participants.find((p) => p.id === pid)
              const perf = round.performances[pid]
              const b = computeBreakdown(perf, state.config)
              return (
                <tr key={pid}>
                  <td style={{ opacity: perf.status === 'no-show' ? 0.4 : 1 }}>
                    {poet?.name ?? '?'}
                    {perf.status === 'no-show' && <span className="pill rose"> no-show</span>}
                  </td>
                  {judges.map((j, col) => (
                    <td key={j} className="mono">
                      <GridCell
                        row={row}
                        col={col}
                        value={perf.scores[j] !== undefined ? perf.scores[j].toFixed(1) : ''}
                        onKeyDown={onKeyDown}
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
                  <td className="mono">
                    <GridCell
                      row={row}
                      col={judges.length}
                      value={perf.elapsedSec !== null ? fmtClock(perf.elapsedSec) : ''}
                      onKeyDown={onKeyDown}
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
                  <td className="mono">{fmtScore(b.final)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function GridCell({
  row,
  col,
  value,
  commit,
  onKeyDown,
}: {
  row: number
  col: number
  value: string
  commit: (raw: string) => boolean
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>, row: number, col: number) => void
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
