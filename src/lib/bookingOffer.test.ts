import { describe, expect, it } from 'vitest'
import { bookingOfferLabel } from './bookingOffer.ts'

describe('bookingOfferLabel', () => {
  it('shows Interview once when the service name and type are the same', () => {
    expect(bookingOfferLabel('Interview', 'Interview', 45)).toBe('Interview · 45 min')
  })

  it('keeps a distinct interview type next to the service name', () => {
    expect(bookingOfferLabel('Mock interview', 'Behavioral', 45)).toBe('Mock interview · Behavioral · 45 min')
  })
})
