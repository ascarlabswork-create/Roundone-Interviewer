import { describe, expect, it } from 'vitest'
import { clock24hFromParts, clockPartsFrom24h } from './dates.ts'
import { commonWindowOrderError, validateCommonWindows } from './interviewSchedule.ts'

describe('wall clock conversion', () => {
  it.each([
    ['00:00', 12, 0, 'AM', '00:00'],
    ['00:30', 12, 30, 'AM', '00:30'],
    ['09:15', 9, 15, 'AM', '09:15'],
    ['11:59', 11, 59, 'AM', '11:59'],
    ['12:00', 12, 0, 'PM', '12:00'],
    ['13:00', 1, 0, 'PM', '13:00'],
    ['18:30', 6, 30, 'PM', '18:30'],
    ['23:00', 11, 0, 'PM', '23:00'],
  ] as const)('round-trips %s as %s %s:%s', (stored, hour12, minute, period, back) => {
    expect(clockPartsFrom24h(stored)).toEqual({ hour12, minute, period })
    expect(clock24hFromParts(hour12, minute, period)).toBe(back)
  })
})

describe('common window order', () => {
  it('accepts same-day morning to evening', () => {
    expect(commonWindowOrderError({ id: null, startTime: '09:00', endTime: '22:00' }, 1)).toBeNull()
  })

  it('rejects 11 PM → 12 PM with an AM/PM hint', () => {
    const message = commonWindowOrderError({ id: null, startTime: '23:00', endTime: '12:00' }, 2)
    expect(message).toMatch(/Slot 2/)
    expect(message).toMatch(/noon|AM\/PM|AM for midnight/i)
  })

  it('lists the bad slot when applying common hours', () => {
    const errors = validateCommonWindows([
      { id: null, startTime: '09:00', endTime: '22:00' },
      { id: null, startTime: '23:00', endTime: '12:00' },
    ])
    expect(errors.some((error) => error.includes('Slot 2'))).toBe(true)
  })
})
