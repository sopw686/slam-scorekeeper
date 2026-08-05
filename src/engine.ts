import type {
  AppliedViolation,
  EventConfig,
  Performance,
  Round,
  TimeRules,
  ViolationType,
} from './types'

export function timePenalty(elapsedSec: number | null, rules: TimeRules): number {
  if (elapsedSec === null) return 0
  const over = elapsedSec - rules.limitSec - rules.graceSec
  if (over <= 0) return 0
  return Math.ceil(over / rules.stepSec) * rules.penaltyPerStep
}

export interface DropResult {
  kept: number[]
  droppedHigh: number | null
  droppedLow: number | null
  dropped: boolean
}

/** Order-independent: sorts a copy, drops one high and one low when the panel is large enough. */
export function dropHighLow(
  scores: number[],
  enabled: boolean,
  minJudgesToDrop: number,
): DropResult {
  const sorted = [...scores].sort((a, b) => a - b)
  if (!enabled || sorted.length < minJudgesToDrop) {
    return { kept: sorted, droppedHigh: null, droppedLow: null, dropped: false }
  }
  return {
    kept: sorted.slice(1, -1),
    droppedHigh: sorted[sorted.length - 1],
    droppedLow: sorted[0],
    dropped: true,
  }
}

export interface ViolationLine {
  violation: AppliedViolation
  type: ViolationType
  deduction: number
  retroactive: boolean
}

export function violationLines(
  violations: AppliedViolation[],
  types: ViolationType[],
): ViolationLine[] {
  return violations.flatMap((v) => {
    const type = types.find((t) => t.id === v.typeId)
    if (!type) return []
    const retroactive = Boolean(type.retroactive && v.intentional)
    const deduction =
      v.intentional && type.intentionalDeduction !== undefined && !retroactive
        ? type.intentionalDeduction
        : type.deduction
    return [{ violation: v, type, deduction: retroactive ? 0 : deduction, retroactive }]
  })
}

export interface ScoreBreakdown {
  rawScores: number[]
  rawSum: number
  drop: DropResult
  keptSum: number
  timeDeduction: number
  violationDeductions: ViolationLine[]
  /** true when an intentional retroactive violation overrides the arithmetic */
  retroactive: boolean
  final: number | null
}

export function computeBreakdown(perf: Performance, config: EventConfig): ScoreBreakdown {
  const rawScores = Object.values(perf.scores)
  const rawSum = round1(rawScores.reduce((a, b) => a + b, 0))
  const drop = dropHighLow(rawScores, config.dropHighLow, config.minJudgesToDrop)
  const keptSum = round1(drop.kept.reduce((a, b) => a + b, 0))
  const timeDeduction = timePenalty(perf.elapsedSec, config.timeRules)
  const lines = violationLines(perf.violations, config.violationTypes)
  const retroactive = lines.some((l) => l.retroactive)
  const manualDeductions = lines.reduce((a, l) => a + l.deduction, 0)
  const final =
    perf.status === 'no-show'
      ? null
      : round1(keptSum - timeDeduction - manualDeductions)
  return {
    rawScores,
    rawSum,
    drop,
    keptSum,
    timeDeduction,
    violationDeductions: lines,
    retroactive,
    final,
  }
}

export interface RankedEntry {
  participantId: string
  breakdown: ScoreBreakdown
  /** final after retroactive rescoring, null for no-shows */
  final: number | null
  rank: number
  advancing: boolean
  tiedAtCutoff: boolean
}

/**
 * Ranks a round. Retroactive intentional violations rescore to two points
 * below the lowest non-retroactive final in the round.
 */
export function rankRound(round: Round, config: EventConfig): RankedEntry[] {
  const entries = round.readingOrder.map((pid) => {
    const perf = round.performances[pid]
    const breakdown = computeBreakdown(perf, config)
    return { participantId: pid, breakdown, final: breakdown.final }
  })

  const nonRetro = entries.filter((e) => !e.breakdown.retroactive && e.final !== null)
  const floor = nonRetro.length
    ? Math.min(...nonRetro.map((e) => e.final as number))
    : 0
  for (const e of entries) {
    if (e.breakdown.retroactive && e.final !== null) e.final = round1(floor - 2)
  }

  const sorted = [...entries].sort((a, b) => {
    if (a.final === null && b.final === null) return 0
    if (a.final === null) return 1
    if (b.final === null) return -1
    if (b.final !== a.final) return b.final - a.final
    if (config.tieBreak.useRawSum && b.breakdown.rawSum !== a.breakdown.rawSum) {
      return b.breakdown.rawSum - a.breakdown.rawSum
    }
    return 0
  })

  const ranked: RankedEntry[] = sorted.map((e, i) => ({
    ...e,
    rank: i + 1,
    advancing: false,
    tiedAtCutoff: false,
  }))

  // shared ranks for exact ties (post tie-break)
  for (let i = 1; i < ranked.length; i++) {
    const prev = ranked[i - 1]
    const cur = ranked[i]
    if (
      cur.final !== null &&
      cur.final === prev.final &&
      (!config.tieBreak.useRawSum || cur.breakdown.rawSum === prev.breakdown.rawSum)
    ) {
      cur.rank = prev.rank
    }
  }

  const n = Math.min(round.advanceCount, ranked.length)
  for (let i = 0; i < ranked.length; i++) {
    const e = ranked[i]
    if (e.final === null) continue
    if (i < n) {
      e.advancing = true
    } else if (config.tieBreak.advanceBothOnTie && n > 0) {
      const cutoff = ranked[n - 1]
      if (e.rank === cutoff.rank) {
        e.advancing = true
        e.tiedAtCutoff = true
        cutoff.tiedAtCutoff = true
      }
    }
  }
  return ranked
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10
}

export function fmtScore(n: number | null): string {
  return n === null ? '—' : n.toFixed(1)
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
