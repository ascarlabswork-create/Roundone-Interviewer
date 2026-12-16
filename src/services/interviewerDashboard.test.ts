import { describe, expect, it } from 'vitest'
import type { InterviewerBooking } from './interviewerBookings.ts'
import { upcomingInterviewCount, upcomingInterviews } from './interviewerDashboard.ts'

const NOW = new Date('2026-12-16T08:00:00.000Z')

function booking(id: string, overrides: Partial<InterviewerBooking> = {}): InterviewerBooking {
  return {
    id,
    candidateProfileId: 'cand',
    interviewerProfileId: 'intv',
    serviceId: 'svc',
    status: 'confirmed',
    startsAtUtc: '2026-12-20T03:30:00.000Z',
    endsAtUtc: '2026-12-20T04:15:00.000Z',
    displayTimezone: 'Asia/Kolkata',
    interviewerTimezone: 'Asia/Kolkata',
    durationMin: 45,
    sessionFeePaise: 0,
    platformFeePaise: 0,
    totalPaise: 0,
    currency: 'INR',
    mode: 'video',
    rejectionReason: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    serviceName: 'Interview',
    interviewType: 'Interview',
    candidate: {
      candidateProfileId: 'cand',
      name: 'Madhan',
      targetRole: 'Backend Engineer',
      candidateLevel: null,
      skills: [],
    },
    ...overrides,
  }
}

describe('upcomingInterviews', () => {
  it('keeps a future confirmed interview and drops a past confirmed one', () => {
    const past = booking('madhan', {
      startsAtUtc: '2026-12-09T03:30:00.000Z',
      endsAtUtc: '2026-12-09T04:15:00.000Z',
    })
    const future = booking('next')
    expect(upcomingInterviews([past, future], 10, undefined, NOW).map((item) => item.id)).toEqual(['next'])
    expect(upcomingInterviewCount([past, future], undefined, NOW)).toBe(1)
  })

  it('drops a confirmed interview whose session already ended', () => {
    const liveStatus = booking('ended-session')
    const sessions = new Map([[liveStatus.id, { endedAt: '2026-12-16T07:00:00.000Z' }]])
    expect(upcomingInterviews([liveStatus], 10, sessions, NOW)).toEqual([])
  })

  it('keeps an in-progress interview that has not reached its end time', () => {
    const live = booking('live', {
      status: 'in_progress',
      startsAtUtc: '2026-12-16T07:45:00.000Z',
      endsAtUtc: '2026-12-16T08:30:00.000Z',
    })
    expect(upcomingInterviews([live], 10, undefined, NOW).map((item) => item.id)).toEqual(['live'])
  })
})
