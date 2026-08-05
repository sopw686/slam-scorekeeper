import { computeBreakdown, cumulativeStandings, fmtClock, fmtScore, rankRound, violationLines } from './engine'
import type { SlamEvent } from './types'

function csvEscape(v: string | number): string {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function csvRow(cells: (string | number)[]): string {
  return cells.map(csvEscape).join(',')
}

/** Full event export: one section per round plus team cumulative standings. */
export function buildCsv(state: SlamEvent): string {
  const { config } = state
  const name = (pid: string) => state.participants.find((p) => p.id === pid)?.name ?? pid
  const judges = Array.from({ length: config.judgeCount }, (_, i) => `Judge ${String.fromCharCode(65 + i)}`)
  const lines: string[] = [
    csvRow(['Event', config.name]),
    csvRow(['Mode', config.mode === 'team' ? 'Team slam' : 'Individual slam']),
    '',
  ]

  for (const round of state.rounds) {
    const ranked = rankRound(round, config)
    lines.push(csvRow([`${round.name}${round.isTiebreaker ? ' (tie-breaker)' : ''}`, `status: ${round.status}`]))
    lines.push(
      csvRow([
        'Rank',
        config.mode === 'team' ? 'Team' : 'Poet',
        ...judges,
        'Raw sum',
        'Kept sum',
        'Time',
        'Time penalty',
        'Violations',
        'Final',
        ...(config.mode === 'individual' && !round.isTiebreaker ? ['Advancing'] : []),
      ]),
    )
    for (const e of ranked) {
      const perf = round.performances[e.participantId]
      const b = computeBreakdown(perf, config)
      const vio = violationLines(perf.violations, config.violationTypes)
        .map((l) => `${l.type.label}${l.violation.intentional ? ' (intentional)' : ''} −${l.retroactive ? 'rescored' : l.deduction.toFixed(1)}`)
        .join('; ')
      lines.push(
        csvRow([
          e.final === null ? '—' : e.rank,
          name(e.participantId),
          ...judges.map((j) => (perf.scores[j] !== undefined ? perf.scores[j].toFixed(1) : '')),
          b.rawSum.toFixed(1),
          b.keptSum.toFixed(1),
          perf.elapsedSec !== null ? fmtClock(perf.elapsedSec) : '',
          b.timeDeduction > 0 ? `−${b.timeDeduction.toFixed(1)}` : '',
          vio,
          perf.status === 'no-show' ? 'no-show' : fmtScore(e.final),
          ...(config.mode === 'individual' && !round.isTiebreaker
            ? [e.advancing ? (e.tiedAtCutoff ? 'yes (tie at cutoff)' : 'yes') : '']
            : []),
        ]),
      )
    }
    lines.push('')
  }

  if (config.mode === 'team' && state.rounds.length > 0) {
    const scoring = state.rounds.filter((r) => !r.isTiebreaker)
    const standings = cumulativeStandings(state.rounds, config)
    lines.push(csvRow(['Cumulative standings (tie-breaker rounds excluded)']))
    lines.push(csvRow(['Rank', 'Team', ...scoring.map((r) => r.name), 'Total']))
    for (const s of standings) {
      lines.push(
        csvRow([
          s.rank,
          name(s.participantId),
          ...scoring.map((r) => (s.perRound[r.id] != null ? s.perRound[r.id]!.toFixed(1) : '')),
          s.total.toFixed(1),
        ]),
      )
    }
    lines.push('')
  }

  return lines.join('\n')
}

/** Compact plain-text summary, ready to paste into a group chat. */
export function buildTextSummary(state: SlamEvent): string {
  const { config } = state
  const name = (pid: string) => state.participants.find((p) => p.id === pid)?.name ?? pid
  const out: string[] = [`${config.name} — results`, '']

  for (const round of state.rounds) {
    const ranked = rankRound(round, config)
    out.push(`${round.name}${round.isTiebreaker ? ' (tie-breaker)' : ''}:`)
    for (const e of ranked) {
      const perf = round.performances[e.participantId]
      const tag =
        perf.status === 'no-show'
          ? ' (no-show)'
          : config.mode === 'individual' && !round.isTiebreaker && e.advancing
            ? ' ✓ advancing'
            : ''
      out.push(`  ${e.final === null ? '—' : e.rank}. ${name(e.participantId)} — ${fmtScore(e.final)}${tag}`)
    }
    out.push('')
  }

  if (config.mode === 'team' && state.rounds.length > 0) {
    out.push('Cumulative standings:')
    for (const s of cumulativeStandings(state.rounds, config)) {
      out.push(`  ${s.rank}. ${name(s.participantId)} — ${s.total.toFixed(1)}`)
    }
    out.push('')
  }

  return out.join('\n')
}

export function downloadCsv(state: SlamEvent): void {
  const blob = new Blob([buildCsv(state)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${state.config.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'slam'}-scores.csv`
  a.click()
  URL.revokeObjectURL(url)
}
