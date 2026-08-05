import { createContext, useContext, useEffect, useReducer } from 'react'
import type { ReactNode } from 'react'
import type {
  AppliedViolation,
  EventConfig,
  Participant,
  Round,
  SlamEvent,
  ViolationType,
} from './types'

const STORAGE_KEY = 'slam-scorekeeper-v1'

export const defaultViolationTypes: ViolationType[] = [
  {
    id: 'prop',
    kind: 'prop',
    label: 'Prop / staging',
    deduction: 2,
    intentionalDeduction: 4,
    retroactive: false,
  },
]

export function defaultConfig(): EventConfig {
  return {
    name: 'Slam Night',
    judgeCount: 5,
    dropHighLow: true,
    minJudgesToDrop: 5,
    timeRules: {
      limitSec: 180,
      graceSec: 10,
      penaltyPerStep: 0.5,
      stepSec: 10,
      hardStopSec: 240,
    },
    violationTypes: defaultViolationTypes,
    tieBreak: { useRawSum: true, advanceBothOnTie: true },
  }
}

export function emptyEvent(): SlamEvent {
  return {
    config: defaultConfig(),
    participants: [],
    rounds: [],
    activeRoundId: null,
  }
}

let idCounter = 0
export function uid(prefix: string): string {
  idCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`
}

function freshPerformances(order: string[]): Round['performances'] {
  return Object.fromEntries(
    order.map((pid) => [
      pid,
      {
        participantId: pid,
        status: 'pending' as const,
        elapsedSec: null,
        scores: {},
        violations: [],
        corrections: [],
      },
    ]),
  )
}

export type Action =
  | { type: 'set-config'; config: EventConfig }
  | { type: 'add-participant'; name: string }
  | { type: 'remove-participant'; id: string }
  | { type: 'rename-participant'; id: string; name: string }
  | { type: 'add-round'; name: string; participantIds: string[]; advanceCount: number }
  | { type: 'update-round'; roundId: string; patch: Partial<Pick<Round, 'name' | 'advanceCount' | 'readingOrder'>> }
  | { type: 'delete-round'; roundId: string }
  | { type: 'set-active-round'; roundId: string | null }
  | { type: 'start-round'; roundId: string }
  | { type: 'set-current'; roundId: string; index: number }
  | { type: 'set-perf-status'; roundId: string; participantId: string; status: Round['performances'][string]['status'] }
  | { type: 'set-elapsed'; roundId: string; participantId: string; elapsedSec: number }
  | { type: 'submit-score'; roundId: string; participantId: string; judge: string; score: number }
  | { type: 'clear-score'; roundId: string; participantId: string; judge: string }
  | { type: 'add-violation'; roundId: string; participantId: string; violation: AppliedViolation }
  | { type: 'remove-violation'; roundId: string; participantId: string; violationId: string }
  | { type: 'close-round'; roundId: string }
  | { type: 'reopen-round'; roundId: string }
  | { type: 'reset-event' }
  | { type: 'load'; event: SlamEvent }

function patchPerf(
  state: SlamEvent,
  roundId: string,
  participantId: string,
  fn: (p: Round['performances'][string]) => Round['performances'][string],
): SlamEvent {
  return {
    ...state,
    rounds: state.rounds.map((r) =>
      r.id !== roundId
        ? r
        : {
            ...r,
            performances: {
              ...r.performances,
              [participantId]: fn(r.performances[participantId]),
            },
          },
    ),
  }
}

export function reducer(state: SlamEvent, action: Action): SlamEvent {
  switch (action.type) {
    case 'set-config':
      return { ...state, config: action.config }
    case 'add-participant': {
      const p: Participant = { id: uid('poet'), name: action.name }
      return { ...state, participants: [...state.participants, p] }
    }
    case 'remove-participant':
      return {
        ...state,
        participants: state.participants.filter((p) => p.id !== action.id),
        rounds: state.rounds.map((r) =>
          r.status === 'setup'
            ? {
                ...r,
                readingOrder: r.readingOrder.filter((id) => id !== action.id),
                performances: Object.fromEntries(
                  Object.entries(r.performances).filter(([id]) => id !== action.id),
                ),
              }
            : r,
        ),
      }
    case 'rename-participant':
      return {
        ...state,
        participants: state.participants.map((p) =>
          p.id === action.id ? { ...p, name: action.name } : p,
        ),
      }
    case 'add-round': {
      const round: Round = {
        id: uid('round'),
        name: action.name,
        order: state.rounds.length,
        readingOrder: action.participantIds,
        advanceCount: action.advanceCount,
        status: 'setup',
        performances: freshPerformances(action.participantIds),
        currentIndex: 0,
      }
      return {
        ...state,
        rounds: [...state.rounds, round],
        activeRoundId: state.activeRoundId ?? round.id,
      }
    }
    case 'update-round':
      return {
        ...state,
        rounds: state.rounds.map((r) => {
          if (r.id !== action.roundId) return r
          const next = { ...r, ...action.patch }
          if (action.patch.readingOrder && r.status === 'setup') {
            const existing = r.performances
            next.performances = Object.fromEntries(
              action.patch.readingOrder.map((pid) => [
                pid,
                existing[pid] ?? freshPerformances([pid])[pid],
              ]),
            )
          }
          return next
        }),
      }
    case 'delete-round': {
      const rounds = state.rounds.filter((r) => r.id !== action.roundId)
      return {
        ...state,
        rounds,
        activeRoundId:
          state.activeRoundId === action.roundId
            ? (rounds[0]?.id ?? null)
            : state.activeRoundId,
      }
    }
    case 'set-active-round':
      return { ...state, activeRoundId: action.roundId }
    case 'start-round':
      return {
        ...state,
        activeRoundId: action.roundId,
        rounds: state.rounds.map((r) =>
          r.id === action.roundId ? { ...r, status: 'live' } : r,
        ),
      }
    case 'set-current':
      return {
        ...state,
        rounds: state.rounds.map((r) =>
          r.id === action.roundId ? { ...r, currentIndex: action.index } : r,
        ),
      }
    case 'set-perf-status':
      return patchPerf(state, action.roundId, action.participantId, (p) => ({
        ...p,
        status: action.status,
      }))
    case 'set-elapsed':
      return patchPerf(state, action.roundId, action.participantId, (p) => ({
        ...p,
        elapsedSec: action.elapsedSec,
      }))
    case 'submit-score':
      return patchPerf(state, action.roundId, action.participantId, (p) => {
        const prev = p.scores[action.judge]
        const corrections =
          prev !== undefined && prev !== action.score
            ? [
                ...p.corrections,
                { judge: action.judge, from: prev, to: action.score, at: new Date().toISOString() },
              ]
            : p.corrections
        return {
          ...p,
          scores: { ...p.scores, [action.judge]: action.score },
          corrections,
        }
      })
    case 'clear-score':
      return patchPerf(state, action.roundId, action.participantId, (p) => {
        const scores = { ...p.scores }
        delete scores[action.judge]
        return { ...p, scores }
      })
    case 'add-violation':
      return patchPerf(state, action.roundId, action.participantId, (p) => ({
        ...p,
        violations: [...p.violations, action.violation],
      }))
    case 'remove-violation':
      return patchPerf(state, action.roundId, action.participantId, (p) => ({
        ...p,
        violations: p.violations.filter((v) => v.id !== action.violationId),
      }))
    case 'close-round':
      return {
        ...state,
        rounds: state.rounds.map((r) =>
          r.id === action.roundId ? { ...r, status: 'closed' } : r,
        ),
      }
    case 'reopen-round':
      return {
        ...state,
        rounds: state.rounds.map((r) =>
          r.id === action.roundId ? { ...r, status: 'live' } : r,
        ),
      }
    case 'reset-event':
      return emptyEvent()
    case 'load':
      return action.event
    default:
      return state
  }
}

function loadInitial(): SlamEvent {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as SlamEvent
  } catch {
    // corrupted storage falls through to a fresh event
  }
  return emptyEvent()
}

interface StoreValue {
  state: SlamEvent
  dispatch: React.Dispatch<Action>
}

const StoreContext = createContext<StoreValue | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadInitial)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  // second window (audience projector) follows the host window via storage events
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          dispatch({ type: 'load', event: JSON.parse(e.newValue) as SlamEvent })
        } catch {
          // ignore malformed writes
        }
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  return <StoreContext.Provider value={{ state, dispatch }}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore outside provider')
  return ctx
}
