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

/** Order-independent: sorts a copy, drops one high and/or one low when the panel is large enough. */
export function dropScores(
  scores: number[],
  dropHigh: boolean,
  dropLow: boolean,
  minJudgesToDrop: number,
): DropResult {
  const sorted = [...scores].sort((a, b) => a - b)
  if ((!dropHigh && !dropLow) || sorted.length < minJudgesToDrop) {
    return { kept: sorted, droppedHigh: null, droppedLow: null, dropped: false }
  }
  const kept = sorted.slice(dropLow ? 1 : 0, dropHigh ? sorted.length - 1 : sorted.length)
  return {
    kept,
    droppedHigh: dropHigh ? sorted[sorted.length - 1] : null,
    droppedLow: dropLow ? sorted[0] : null,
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
  const drop = dropScores(rawScores, config.dropHigh, config.dropLow, config.minJudgesToDrop)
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

export interface CumulativeEntry {
  participantId: string
  /** roundId -> final for that round (undefined if not in the round) */
  perRound: Record<string, number | null>
  total: number
  rank: number
  tiedForFirst: boolean
}

/**
 * Team-mode standings: sums each participant's final across every
 * non-tiebreaker round. Tie-breaker rounds settle placement but never
 * add to the cumulative score.
 */
export function cumulativeStandings(rounds: Round[], config: EventConfig): CumulativeEntry[] {
  const scoring = rounds.filter((r) => !r.isTiebreaker)
  const ids = new Set<string>()
  for (const r of scoring) r.readingOrder.forEach((pid) => ids.add(pid))

  const entries = [...ids].map((pid) => {
    const perRound: Record<string, number | null> = {}
    let total = 0
    for (const r of scoring) {
      if (!r.readingOrder.includes(pid)) continue
      const ranked = rankRound(r, config)
      const e = ranked.find((x) => x.participantId === pid)
      perRound[r.id] = e?.final ?? null
      total += e?.final ?? 0
    }
    return { participantId: pid, perRound, total: round1(total), rank: 0, tiedForFirst: false }
  })

  entries.sort((a, b) => b.total - a.total)
  entries.forEach((e, i) => {
    e.rank = i > 0 && entries[i - 1].total === e.total ? entries[i - 1].rank : i + 1
  })
  const top = entries[0]?.total
  const firsts = entries.filter((e) => e.total === top)
  if (firsts.length > 1) firsts.forEach((e) => (e.tiedForFirst = true))
  return entries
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

/** accepts "3:13", "193", or "193.5" — returns whole seconds, or null if unparseable */
export function parseClock(input: string): number | null {
  const t = input.trim()
  if (!t) return null
  const m = t.match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/)
  if (m) return Math.round(Number(m[1]) * 60 + Number(m[2]))
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

export function timerElapsed(
  timer: { startedAt: number | null; accumulatedSec: number },
  now: number,
): number {
  return timer.accumulatedSec + (timer.startedAt !== null ? (now - timer.startedAt) / 1000 : 0)
}
