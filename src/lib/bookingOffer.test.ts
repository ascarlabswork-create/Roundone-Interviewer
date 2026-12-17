import { describe, expect, it } from 'vitest'
import { addedBookingServiceName, bookingOfferLabel, bookingSessionName } from './bookingOffer.ts'

describe('addedBookingServiceName', () => {
  it('hides the fallback Interview name when no service was added', () => {
    expect(addedBookingServiceName('', 'Interview')).toBeNull()
    expect(addedBookingServiceName(null, 'Interview')).toBeNull()
  })

  it('keeps a service that was added, including one named Interview', () => {
    expect(addedBookingServiceName('svc-1', 'Interview')).toBe('Interview')
    expect(addedBookingServiceName('svc-2', 'Mock interview')).toBe('Mock interview')
  })
})

describe('bookingSessionName', () => {
  it('uses the interview type when no service was added', () => {
    expect(
      bookingSessionName({ serviceId: '', serviceName: 'Interview', interviewType: 'Behavioral' }),
    ).toBe('Behavioral')
  })
})

describe('bookingOfferLabel', () => {
  it('shows Interview once when the service name and type are the same', () => {
    expect(bookingOfferLabel('Interview', 'Interview', 45)).toBe('Interview · 45 min')
  })

  it('keeps a distinct interview type next to the service name', () => {
    expect(bookingOfferLabel('Mock interview', 'Behavioral', 45)).toBe('Mock interview · Behavioral · 45 min')
  })

  it('does not invent a service name when none was added', () => {
    expect(bookingOfferLabel('', 'Interview', 45)).toBe('Interview · 45 min')
    expect(bookingOfferLabel('', 'Behavioral', 45)).toBe('Behavioral · 45 min')
  })
})
