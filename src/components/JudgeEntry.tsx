import { useState } from 'react'
import { useStore } from '../store'
import { fmtScore } from '../engine'

/**
 * Pass-the-device score entry: one pad per judge seat. Seats are attribution
 * only — scores land in an unordered set, so entry order never matters.
 */
export function JudgeEntry() {
  const { state, dispatch } = useStore()
  const round = state.rounds.find((r) => r.id === state.activeRoundId)
  const [judgeIdx, setJudgeIdx] = useState(0)
  const [entry, setEntry] = useState('')

  if (!round || round.status !== 'live') {
    return <div className="empty">No live round. Start a round in Round Control first.</div>
  }

  const currentId = round.readingOrder[round.currentIndex]
  const perf = currentId ? round.performances[currentId] : undefined
  const poet = state.participants.find((p) => p.id === currentId)

  if (!currentId || !perf) {
    return <div className="empty">No poet is up.</div>
  }
  if (perf.status === 'no-show') {
    return <div className="empty">{poet?.name} is marked no-show — nothing to score.</div>
  }

  const judges = Array.from({ length: state.config.judgeCount }, (_, i) => `Judge ${String.fromCharCode(65 + i)}`)
  const judge = judges[judgeIdx]
  const existing = perf.scores[judge]

  const parsed = entry === '' ? null : Number(entry)
  const valid = parsed !== null && !Number.isNaN(parsed) && parsed >= 0 && parsed <= 10

  const press = (key: string) => {
    if (key === '⌫') {
      setEntry((e) => e.slice(0, -1))
      return
    }
    if (key === '.' && entry.includes('.')) return
    const next = entry + key
    const n = Number(next)
    if (!Number.isNaN(n) && n <= 10 && next.length <= 4) setEntry(next)
  }

  const submit = () => {
    if (!valid || parsed === null) return
    dispatch({
      type: 'submit-score',
      roundId: round.id,
      participantId: currentId,
      judge,
      score: Math.round(parsed * 10) / 10,
    })
    setEntry('')
    const nextUnscored = judges.findIndex((j, i) => i !== judgeIdx && perf.scores[j] === undefined && j !== judge)
    if (nextUnscored >= 0) setJudgeIdx(nextUnscored)
  }

  return (
    <div className="judge-pad">
      <span className="kicker">Scoring</span>
      <h2>
        {poet?.name} <span style={{ color: 'var(--paper-dim)', fontWeight: 400 }}>· {round.name}</span>
      </h2>
      <p className="hint" style={{ margin: '0 auto 1.2rem' }}>
        Pass the device down the panel — any order works. 0.0 to 10.0, one decimal.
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
