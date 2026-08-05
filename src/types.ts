export type ViolationKind = 'time' | 'prop' | 'costume' | 'music' | 'access' | 'custom'

export interface ViolationType {
  id: string
  kind: ViolationKind
  label: string
  deduction: number
  intentionalDeduction?: number
  /** intentional prop violations rescore to (lowest final in round − 2) */
  retroactive?: boolean
}

export interface AppliedViolation {
  id: string
  typeId: string
  intentional: boolean
  appliedBy: string
  note?: string
}

export interface TimeRules {
  limitSec: number
  graceSec: number
  penaltyPerStep: number
  stepSec: number
  hardStopSec: number | null
}

export interface TieBreakConfig {
  /** compare un-dropped sum of all judge scores first */
  useRawSum: boolean
  /** if still tied at the cutoff, advance everyone tied */
  advanceBothOnTie: boolean
}

/** 'individual' ranks each round and advances a cutoff; 'team' sums finals across all rotations */
export type EventMode = 'individual' | 'team'

export type AudienceBg = 'classic' | 'aurora' | 'ember' | 'tidal' | 'violet' | 'meadow'

export interface EventConfig {
  name: string
  mode: EventMode
  judgeCount: number
  dropHigh: boolean
  dropLow: boolean
  minJudgesToDrop: number
  timeRules: TimeRules
  violationTypes: ViolationType[]
  tieBreak: TieBreakConfig
  audienceBg: AudienceBg
}

export interface Participant {
  id: string
  name: string
}

export type PerformanceStatus = 'pending' | 'performing' | 'scoring' | 'scored' | 'no-show'

export interface Performance {
  participantId: string
  status: PerformanceStatus
  elapsedSec: number | null
  /** judge seat label -> score; unordered set semantics, seat is attribution only */
  scores: Record<string, number>
  violations: AppliedViolation[]
  /** audit trail of score corrections, visible, never silently rewritten */
  corrections: { judge: string; from: number; to: number; at: string }[]
}

export type RoundStatus = 'setup' | 'live' | 'closed'

export interface Round {
  id: string
  name: string
  order: number
  /** participant ids in reading order */
  readingOrder: string[]
  advanceCount: number
  status: RoundStatus
  performances: Record<string, Performance>
  currentIndex: number
  /** extra round to settle a tie; excluded from team cumulative totals */
  isTiebreaker?: boolean
}

/** Timer lives in the store so it survives tab switches and reloads. */
export interface TimerState {
  roundId: string | null
  participantId: string | null
  /** epoch ms while running, null while stopped */
  startedAt: number | null
  accumulatedSec: number
}

export interface SlamEvent {
  config: EventConfig
  participants: Participant[]
  rounds: Round[]
  activeRoundId: string | null
  timer: TimerState
}
