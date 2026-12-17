import { describe, expect, it } from 'vitest'
import { hideBookingForInterviewer, isHiddenBooking, readHiddenBookingIds } from './hiddenBookings.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    getItem(key: string) {
      return values.get(key) ?? null
    },
    setItem(key: string, value: string) {
      values.set(key, value)
    },
  }
}

describe('hidden bookings', () => {
  it('remembers a deleted booking for that interviewer only', () => {
    const storage = memoryStorage()
    hideBookingForInterviewer('interviewer-a', 'booking-1', storage)
    expect(isHiddenBooking('interviewer-a', 'booking-1', storage)).toBe(true)
    expect(isHiddenBooking('interviewer-b', 'booking-1', storage)).toBe(false)
    expect([...readHiddenBookingIds('interviewer-a', storage)]).toEqual(['booking-1'])
  })

  it('ignores broken stored values', () => {
    const storage = memoryStorage()
    storage.setItem('jobround.interviewer.hiddenBookings.interviewer-a', '{')
    expect(readHiddenBookingIds('interviewer-a', storage).size).toBe(0)
  })
})
