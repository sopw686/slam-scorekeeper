import type { EventConfig, Performance } from '../types'
import { computeBreakdown, fmtScore } from '../engine'

export function Breakdown({
  perf,
  config,
  finalOverride,
}: {
  perf: Performance
  config: EventConfig
  finalOverride?: number | null
}) {
  const b = computeBreakdown(perf, config)
  const shown = finalOverride !== undefined ? finalOverride : b.final
  const sortedRaw = [...b.rawScores].sort((a, x) => x - a)
  let highUsed = false
  let lowUsed = false

  return (
    <div className="breakdown">
      <div className="line">
        <span>Judge scores (high &amp; low struck)</span>
        <span>
          {sortedRaw.map((s, i) => {
            let struck = false
            if (b.drop.dropped) {
              if (!highUsed && s === b.drop.droppedHigh) {
                struck = true
                highUsed = true
              } else if (!lowUsed && s === b.drop.droppedLow) {
                struck = true
                lowUsed = true
              }
            }
            return (
              <span key={i} className={struck ? 'dropped' : undefined}>
                {s.toFixed(1)}
                {i < sortedRaw.length - 1 ? '  ' : ''}
              </span>
            )
          })}
        </span>
      </div>
      <div className="line">
        <span>Kept sum</span>
        <span>{b.keptSum.toFixed(1)}</span>
      </div>
      {b.timeDeduction > 0 && (
        <div className="line">
          <span>Time penalty</span>
          <span className="ded">−{b.timeDeduction.toFixed(1)}</span>
        </div>
      )}
      {b.violationDeductions.map((l) => (
        <div className="line" key={l.violation.id}>
          <span>
            {l.type.label}
            {l.violation.intentional ? ' (intentional)' : ''}
          </span>
          <span className="ded">
            {l.retroactive ? 'rescored: lowest − 2' : `−${l.deduction.toFixed(1)}`}
          </span>
        </div>
      ))}
      <div className="line total">
        <span>Final</span>
        <span>{fmtScore(shown)}</span>
      </div>
      {perf.corrections.length > 0 && (
        <p className="corrections-note">
          {perf.corrections.length} score correction{perf.corrections.length > 1 ? 's' : ''} logged:{' '}
          {perf.corrections
            .map((c) => `${c.judge} ${c.from.toFixed(1)} → ${c.to.toFixed(1)}`)
            .join(', ')}
        </p>
      )}
    </div>
  )
}
