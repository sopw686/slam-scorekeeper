import { describe, expect, it } from 'vitest'
import {
  computeBreakdown,
  cumulativeStandings,
  dropScores,
  parseClock,
  rankRound,
  timePenalty,
} from './engine'
import { defaultConfig, migrate } from './store'
import type { Performance, Round } from './types'

const config = defaultConfig()

function perf(scores: number[], overrides: Partial<Performance> = {}): Performance {
  return {
    participantId: 'p',
    status: 'scored',
    elapsedSec: 120,
    scores: Object.fromEntries(scores.map((s, i) => [`Judge ${i}`, s])),
    violations: [],
    corrections: [],
    ...overrides,
  }
}

function makeRound(
  perfs: Record<string, Performance>,
  advanceCount = 2,
  overrides: Partial<Round> = {},
): Round {
  return {
    id: overrides.id ?? 'r1',
    name: 'Round 1',
    order: 0,
    readingOrder: Object.keys(perfs),
    advanceCount,
    status: 'closed',
    performances: perfs,
    currentIndex: 0,
    ...overrides,
  }
}

describe('timePenalty', () => {
  const rules = config.timeRules
  it('no penalty within limit + grace', () => {
    expect(timePenalty(190, rules)).toBe(0)
    expect(timePenalty(null, rules)).toBe(0)
  })
  it('0.5 per 10s step, fractions round up', () => {
    expect(timePenalty(191, rules)).toBe(0.5)
    expect(timePenalty(200, rules)).toBe(0.5)
    expect(timePenalty(201, rules)).toBe(1.0)
    expect(timePenalty(230, rules)).toBe(2.0)
  })
})

describe('dropScores', () => {
  it('is order-independent', () => {
    const a = dropScores([9.9, 7.0, 8.5, 8.0, 9.0], true, true, 5)
    const b = dropScores([7.0, 9.9, 9.0, 8.0, 8.5], true, true, 5)
    expect(a.kept).toEqual(b.kept)
    expect(a.droppedHigh).toBe(9.9)
    expect(a.droppedLow).toBe(7.0)
  })
  it('drops nothing below the minimum panel size', () => {
    const r = dropScores([8, 9, 7], true, true, 5)
    expect(r.dropped).toBe(false)
    expect(r.kept).toHaveLength(3)
  })
  it('drops only one of each even with duplicates', () => {
    const r = dropScores([10, 10, 8, 6, 6], true, true, 5)
    expect(r.kept).toEqual([6, 8, 10])
  })
  it('can drop only the high or only the low', () => {
    const highOnly = dropScores([9, 7, 8, 8.5, 6], true, false, 5)
    expect(highOnly.kept).toEqual([6, 7, 8, 8.5])
    expect(highOnly.droppedHigh).toBe(9)
    expect(highOnly.droppedLow).toBeNull()
    const lowOnly = dropScores([9, 7, 8, 8.5, 6], false, true, 5)
    expect(lowOnly.kept).toEqual([7, 8, 8.5, 9])
    expect(lowOnly.droppedLow).toBe(6)
    expect(lowOnly.droppedHigh).toBeNull()
  })
})

describe('computeBreakdown', () => {
  it('drops high and low, sums the rest', () => {
    const b = computeBreakdown(perf([9.9, 7.0, 8.5, 8.0, 9.0]), config)
    expect(b.keptSum).toBe(25.5)
    expect(b.final).toBe(25.5)
  })
  it('applies time deduction', () => {
    const b = computeBreakdown(perf([8, 8, 8, 8, 8], { elapsedSec: 205 }), config)
    expect(b.timeDeduction).toBe(1.0)
    expect(b.final).toBe(23.0)
  })
  it('applies violation deductions per type (NorthBeast values)', () => {
    const base = perf([8, 8, 8, 8, 8])
    const propped = computeBreakdown(
      { ...base, violations: [{ id: 'v', typeId: 'prop', intentional: false, appliedBy: 'Host' }] },
      config,
    )
    expect(propped.final).toBe(23.0)
    const noMic = computeBreakdown(
      { ...base, violations: [{ id: 'v', typeId: 'access', intentional: false, appliedBy: 'Host' }] },
      config,
    )
    expect(noMic.final).toBe(23.5)
    const both = computeBreakdown(
      {
        ...base,
        violations: [
          { id: 'v1', typeId: 'costume', intentional: false, appliedBy: 'Host' },
          { id: 'v2', typeId: 'music', intentional: false, appliedBy: 'Host' },
        ],
      },
      config,
    )
    expect(both.final).toBe(22.0)
  })
  it('supports a harsher intentional deduction when configured', () => {
    const harsh = {
      ...config,
      violationTypes: [
        { id: 'prop', kind: 'prop' as const, label: 'Prop', deduction: 1, intentionalDeduction: 3 },
      ],
    }
    const b = computeBreakdown(
      perf([8, 8, 8, 8, 8], {
        violations: [{ id: 'v', typeId: 'prop', intentional: true, appliedBy: 'Host' }],
      }),
      harsh,
    )
    expect(b.final).toBe(21.0)
  })
  it('no-show scores null', () => {
    expect(computeBreakdown(perf([], { status: 'no-show', scores: {} }), config).final).toBeNull()
  })
})

describe('rankRound', () => {
  it('ranks descending and marks advancers', () => {
    const round = makeRound({
      a: perf([8, 8, 8, 8, 8]),
      b: perf([9, 9, 9, 9, 9]),
      c: perf([7, 7, 7, 7, 7]),
    })
    const r = rankRound(round, config)
    expect(r.map((e) => e.participantId)).toEqual(['b', 'a', 'c'])
    expect(r[0].advancing).toBe(true)
    expect(r[1].advancing).toBe(true)
    expect(r[2].advancing).toBe(false)
  })

  it('breaks ties by raw (un-dropped) sum', () => {
    // same kept sum 24, different extremes
    const highRaw = perf([8, 8, 8, 8, 10]) // raw 42
    const lowRaw = perf([8, 8, 8, 8, 6]) // raw 38
    const r = rankRound(makeRound({ a: lowRaw, b: highRaw }, 1), config)
    expect(r[0].participantId).toBe('b')
    expect(r[0].advancing).toBe(true)
    expect(r[1].advancing).toBe(false)
  })

  it('advances both on an unbreakable tie at the cutoff', () => {
    const r = rankRound(
      makeRound({ a: perf([9, 9, 9, 9, 9]), b: perf([8, 8, 8, 8, 8]), c: perf([8, 8, 8, 8, 8]) }, 2),
      config,
    )
    expect(r.filter((e) => e.advancing)).toHaveLength(3)
    expect(r.filter((e) => e.tiedAtCutoff)).toHaveLength(2)
  })

  it('rescoring: intentional retroactive violation lands 2 below the round low', () => {
    const retroConfig = {
      ...config,
      violationTypes: config.violationTypes.map((v) =>
        v.id === 'prop' ? { ...v, retroactive: true } : v,
      ),
    }
    const round = makeRound({
      a: perf([9, 9, 9, 9, 9]),
      b: perf([7, 7, 7, 7, 7]),
      cheat: perf([10, 10, 10, 10, 10], {
        violations: [{ id: 'v', typeId: 'prop', intentional: true, appliedBy: 'Host' }],
      }),
    })
    const r = rankRound(round, retroConfig)
    const cheat = r.find((e) => e.participantId === 'cheat')!
    expect(cheat.final).toBe(19.0) // lowest (21) − 2
    expect(r[r.length - 1].participantId).toBe('cheat')
  })

  it('no-shows sort last and never advance', () => {
    const r = rankRound(
      makeRound({ a: perf([], { status: 'no-show', scores: {} }), b: perf([7, 7, 7, 7, 7]) }, 2),
      config,
    )
    expect(r[1].participantId).toBe('a')
    expect(r[1].advancing).toBe(false)
  })
})

describe('cumulativeStandings (team mode)', () => {
  it('sums finals across rounds and ranks by total', () => {
    const r1 = makeRound({ a: perf([8, 8, 8, 8, 8]), b: perf([9, 9, 9, 9, 9]) }, 2, { id: 'r1' })
    const r2 = makeRound({ a: perf([10, 10, 10, 10, 10]), b: perf([7, 7, 7, 7, 7]) }, 2, { id: 'r2' })
    const s = cumulativeStandings([r1, r2], config)
    expect(s[0].participantId).toBe('a') // 24 + 30 = 54
    expect(s[0].total).toBe(54)
    expect(s[1].total).toBe(48)
    expect(s[0].tiedForFirst).toBe(false)
  })
  it('excludes tie-breaker rounds from totals and flags ties for first', () => {
    const r1 = makeRound({ a: perf([8, 8, 8, 8, 8]), b: perf([8, 8, 8, 8, 8]) }, 2, { id: 'r1' })
    const tb = makeRound({ a: perf([9, 9, 9, 9, 9]), b: perf([7, 7, 7, 7, 7]) }, 2, {
      id: 'tb',
      isTiebreaker: true,
    })
    const s = cumulativeStandings([r1, tb], config)
    expect(s[0].total).toBe(24)
    expect(s[1].total).toBe(24)
    expect(s.every((e) => e.tiedForFirst)).toBe(true)
  })
})

describe('parseClock', () => {
  it('parses m:ss and plain seconds', () => {
    expect(parseClock('3:13')).toBe(193)
    expect(parseClock('193')).toBe(193)
    expect(parseClock('193.4')).toBe(193)
    expect(parseClock('')).toBeNull()
    expect(parseClock('abc')).toBeNull()
    expect(parseClock('3:75')).toBeNull()
  })
})

describe('migrate', () => {
  it('upgrades v1 dropHighLow and the old prop-only violation list', () => {
    const old = {
      config: {
        name: 'Old Night',
        judgeCount: 5,
        dropHighLow: false,
        minJudgesToDrop: 5,
        timeRules: defaultConfig().timeRules,
        violationTypes: [
          { id: 'prop', kind: 'prop', label: 'Prop / staging', deduction: 2, intentionalDeduction: 4 },
        ],
        tieBreak: { useRawSum: true, advanceBothOnTie: true },
      },
      participants: [],
      rounds: [],
      activeRoundId: null,
    }
    const e = migrate(old)
    expect(e.config.dropHigh).toBe(false)
    expect(e.config.dropLow).toBe(false)
    expect(e.config.mode).toBe('individual')
    expect(e.config.violationTypes.map((v) => v.id)).toEqual(['prop', 'costume', 'music', 'access'])
    expect(e.timer.startedAt).toBeNull()
  })
})
