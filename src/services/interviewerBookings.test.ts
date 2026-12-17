import { describe, expect, it } from 'vitest'
import {
  bookingsForTab,
  canDeleteBooking,
  canRescheduleBooking,
  isUpcomingInterview,
  parseBooking,
  tabForBooking,
  type InterviewerBooking,
} from './interviewerBookings.ts'

function row(id: string, status: InterviewerBooking['status']) {
  return { id, status } as InterviewerBooking
}

const DB_ROW = {
  id: '7c2e29cb-0f2b-4791-b7e9-f8bda486bd68',
  candidate_profile_id: '1164f563-b0ef-435b-848a-26bd144e4ac8',
  interviewer_profile_id: '45d0e041-3a84-4fa6-8c43-7b7d2febc5c2',
  service_id: null,
  status: 'requested',
  starts_at: '2026-11-04T12:50:00+00',
  ends_at: '2026-11-04T13:35:00+00',
  display_timezone: 'Asia/Kolkata',
  interviewer_timezone: 'Asia/Kolkata',
  duration_min: 45,
  session_fee_paise: 0,
  platform_fee_paise: 4900,
  total_paise: 4900,
  currency: 'INR',
  mode: 'video',
  created_at: '2026-11-04T12:38:10Z',
  updated_at: '2026-11-04T12:38:19Z',
}

describe('tabForBooking', () => {
  it('puts unpaid and requested bookings on pending', () => {
    expect(tabForBooking('pending_payment')).toBe('pending')
    expect(tabForBooking('requested')).toBe('pending')
  })

  it('keeps confirmed sessions on upcoming', () => {
    expect(tabForBooking('confirmed')).toBe('upcoming')
    expect(tabForBooking('in_progress')).toBe('upcoming')
  })
})

describe('bookingsForTab', () => {
  it('includes payment-hold rows in pending', () => {
    const rows = [row('a', 'pending_payment'), row('b', 'requested'), row('c', 'confirmed')]
    expect(bookingsForTab(rows, 'pending').map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('returns every booking on all, newest session first', () => {
    const rows = [
      { ...row('old', 'completed'), startsAtUtc: '2026-01-01T10:00:00Z' } as InterviewerBooking,
      { ...row('new', 'requested'), startsAtUtc: '2026-06-01T10:00:00Z' } as InterviewerBooking,
    ]
    expect(bookingsForTab(rows, 'all').map((item) => item.id)).toEqual(['new', 'old'])
  })

  it('drops past confirmed interviews from the upcoming tab', () => {
    const now = new Date('2026-12-16T08:00:00.000Z')
    const past = {
      ...row('madhan', 'confirmed'),
      startsAtUtc: '2026-12-09T03:30:00.000Z',
      endsAtUtc: '2026-12-09T04:15:00.000Z',
      durationMin: 45,
    } as InterviewerBooking
    const future = {
      ...row('next', 'confirmed'),
      startsAtUtc: '2026-12-20T03:30:00.000Z',
      endsAtUtc: '2026-12-20T04:15:00.000Z',
      durationMin: 45,
    } as InterviewerBooking
    expect(bookingsForTab([past, future], 'upcoming', undefined, now).map((item) => item.id)).toEqual(['next'])
    expect(bookingsForTab([past, future], 'completed', undefined, now).map((item) => item.id)).toEqual(['madhan'])
  })
})

describe('isUpcomingInterview', () => {
  const now = new Date('2026-12-16T08:00:00.000Z')

  function scheduled(status: InterviewerBooking['status'], endsAtUtc: string) {
    return {
      ...row('booking', status),
      startsAtUtc: '2026-12-09T03:30:00.000Z',
      endsAtUtc,
      durationMin: 45,
    } as InterviewerBooking
  }

  it('keeps a future confirmed interview on upcoming', () => {
    expect(isUpcomingInterview(scheduled('confirmed', '2026-12-20T04:15:00.000Z'), null, now)).toBe(true)
  })

  it('hides a confirmed interview after its end time, even if status stays confirmed', () => {
    expect(isUpcomingInterview(scheduled('confirmed', '2026-12-09T04:15:00.000Z'), null, now)).toBe(false)
  })

  it('keeps a live interview that has not reached its end time', () => {
    expect(
      isUpcomingInterview(
        {
          ...scheduled('in_progress', '2026-12-16T09:00:00.000Z'),
          startsAtUtc: '2026-12-16T08:00:00.000Z',
        },
        null,
        now,
      ),
    ).toBe(true)
  })

  it('hides interviews whose session already ended', () => {
    expect(
      isUpcomingInterview(scheduled('confirmed', '2026-12-20T04:15:00.000Z'), { endedAt: '2026-12-16T07:00:00.000Z' }, now),
    ).toBe(false)
  })

  it('hides completed, cancelled, and no-show interviews', () => {
    const futureEnd = '2026-12-20T04:15:00.000Z'
    expect(isUpcomingInterview(scheduled('completed', futureEnd), null, now)).toBe(false)
    expect(isUpcomingInterview(scheduled('cancelled', futureEnd), null, now)).toBe(false)
    expect(isUpcomingInterview(scheduled('no_show', futureEnd), null, now)).toBe(false)
  })
})

describe('parseBooking', () => {
  it('keeps a booking that has no service_id so it still shows for the interviewer', () => {
    const booking = parseBooking(DB_ROW)
    expect(booking).not.toBeNull()
    expect(booking?.serviceId).toBe('')
    expect(booking?.status).toBe('requested')
    expect(booking?.durationMin).toBe(45)
    expect(booking?.serviceName).toBe('Interview')
  })

  it('offers reschedule for requested bookings even without a service', () => {
    const booking = parseBooking(DB_ROW)
    expect(booking && canRescheduleBooking(booking)).toBe(true)
  })

  it('does not offer reschedule after reject or cancel', () => {
    const rejected = parseBooking({ ...DB_ROW, status: 'rejected' })
    const cancelled = parseBooking({ ...DB_ROW, status: 'cancelled' })
    expect(rejected && canRescheduleBooking(rejected)).toBe(false)
    expect(cancelled && canRescheduleBooking(cancelled)).toBe(false)
  })

  it('offers delete for closed bookings and keeps active bookings', () => {
    expect(canDeleteBooking({ status: 'expired' })).toBe(true)
    expect(canDeleteBooking({ status: 'cancelled' })).toBe(true)
    expect(canDeleteBooking({ status: 'rejected' })).toBe(true)
    expect(canDeleteBooking({ status: 'confirmed' })).toBe(false)
    expect(canDeleteBooking({ status: 'requested' })).toBe(false)
    expect(canDeleteBooking({ status: 'completed' })).toBe(false)
  })

  it('still rejects rows missing required identifiers', () => {
    expect(parseBooking({ ...DB_ROW, id: null })).toBeNull()
    expect(parseBooking({ ...DB_ROW, interviewer_profile_id: null })).toBeNull()
  })

  it('reads the candidate name from the embedded profile when present', () => {
    const booking = parseBooking({
      ...DB_ROW,
      candidate_profiles: {
        target_role: 'Backend Engineer',
        candidate_level: 'Mid',
        profiles: { full_name: 'Asha Verma' },
        candidate_skills: [{ skill: 'TypeScript' }, { skill: 'Postgres' }],
      },
    })
    expect(booking?.candidate.name).toBe('Asha Verma')
    expect(booking?.candidate.targetRole).toBe('Backend Engineer')
    expect(booking?.candidate.candidateLevel).toBe('Mid')
    expect(booking?.candidate.skills).toEqual([])
  })

  it('does not guess skills from Find preferences or the full profile list', () => {
    const booking = parseBooking({
      ...DB_ROW,
      candidate_profiles: {
        target_role: 'AI Engineer',
        candidate_level: 'Mid',
        profiles: { full_name: 'harithaathmakuri' },
        candidate_skills: [
          { skill: 'data base' },
          { skill: 'database' },
          { skill: 'Java' },
          { skill: 'Python' },
        ],
        candidate_preferences: { skills: ['Python', 'Java'] },
      },
    })
    expect(booking?.candidate.skills).toEqual([])
  })

  it('shows the booking match skills even when the profile lists extra skills', () => {
    const booking = parseBooking({
      ...DB_ROW,
      match_skills: ['Python'],
      candidate_profiles: {
        target_role: 'Product Manager',
        candidate_level: 'Mid',
        profiles: { full_name: 'Duddelhy Srimadhan' },
        candidate_skills: [
          { skill: 'Python' },
          { skill: 'SQL' },
          { skill: 'Machine Learning' },
        ],
        candidate_preferences: { skills: ['SQL'] },
      },
    })
    expect(booking?.candidate.targetRole).toBe('Product Manager')
    expect(booking?.candidate.skills).toEqual(['Python'])
  })

  it('keeps a Python booking after a later SQL Find search', () => {
    const booking = parseBooking({
      ...DB_ROW,
      match_skills: ['Python'],
      candidate_profiles: {
        target_role: 'Backend Developer',
        profiles: { full_name: 'Duddelly Srimadhan' },
        candidate_skills: [{ skill: 'Python' }, { skill: 'SQL' }],
        candidate_preferences: { skills: ['SQL'] },
      },
    })
    expect(booking?.candidate.targetRole).toBe('Backend Developer')
    expect(booking?.candidate.skills).toEqual(['Python'])
  })
})
