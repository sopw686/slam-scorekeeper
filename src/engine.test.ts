import { describe, expect, it } from 'vitest'
import { computeBreakdown, dropHighLow, rankRound, timePenalty } from './engine'
import { defaultConfig } from './store'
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

function makeRound(perfs: Record<string, Performance>, advanceCount = 2): Round {
  return {
    id: 'r1',
    name: 'Round 1',
    order: 0,
    readingOrder: Object.keys(perfs),
    advanceCount,
    status: 'closed',
    performances: perfs,
    currentIndex: 0,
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

describe('dropHighLow', () => {
  it('is order-independent', () => {
    const a = dropHighLow([9.9, 7.0, 8.5, 8.0, 9.0], true, 5)
    const b = dropHighLow([7.0, 9.9, 9.0, 8.0, 8.5], true, 5)
    expect(a.kept).toEqual(b.kept)
    expect(a.droppedHigh).toBe(9.9)
    expect(a.droppedLow).toBe(7.0)
  })
  it('drops nothing below the minimum panel size', () => {
    const r = dropHighLow([8, 9, 7], true, 5)
    expect(r.dropped).toBe(false)
    expect(r.kept).toHaveLength(3)
  })
  it('drops only one of each even with duplicates', () => {
    const r = dropHighLow([10, 10, 8, 6, 6], true, 5)
    expect(r.kept).toEqual([6, 8, 10])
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
  it('applies prop violation deductions, intentional harsher', () => {
    const base = perf([8, 8, 8, 8, 8])
    const flat = computeBreakdown(
      { ...base, violations: [{ id: 'v', typeId: 'prop', intentional: false, appliedBy: 'Host' }] },
      config,
    )
    expect(flat.final).toBe(22.0)
    const intent = computeBreakdown(
      { ...base, violations: [{ id: 'v', typeId: 'prop', intentional: true, appliedBy: 'Host' }] },
      config,
    )
    expect(intent.final).toBe(20.0)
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
