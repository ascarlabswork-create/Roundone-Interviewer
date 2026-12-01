import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { Card, EmptyState, ErrorState, Skeleton } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { formatDateShortInZone, formatTimeInZone } from '../lib/dates.ts'
import { useAsync } from '../lib/useAsync.ts'
import { interviewConfirmedCopy } from '../components/interview/JoinInterviewControls.tsx'
import { acceptBookingForInterview, type AcceptedInterview } from '../services/bookingRealtime.ts'
import { loadMyInterviewBoard } from '../services/interviewSessions.ts'
import { pendingBookingRequests } from '../services/interviewerDashboard.ts'
import {
  BOOKING_ALREADY_UPDATED,
  rejectBooking,
  type InterviewerBooking,
} from '../services/interviewerBookings.ts'
import { markBookingNotificationsRead } from '../services/interviewerNotifications.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

function sortByStart(bookings: InterviewerBooking[]) {
  return bookings.slice().sort((a, b) => Date.parse(a.startsAtUtc) - Date.parse(b.startsAtUtc))
}

function CandidateLine({ booking }: { booking: InterviewerBooking }) {
  return (
    <div>
      <p className="font-semibold text-navy-950">{booking.candidate.name}</p>
      <p className="mt-0.5 text-sm text-slate-600">
        {booking.serviceName} · {booking.interviewType} · {booking.durationMin} min
      </p>
    </div>
  )
}

export function InterviewerHomePage() {
  const { account } = useSession()
  const navigate = useNavigate()
  const { pushToast } = useToast()
  const board = useAsync(() => loadMyInterviewBoard(), [])
  const [actingId, setActingId] = useState<string | null>(null)

  const firstName = account?.profile?.full_name?.split(' ')[0] ?? 'there'
  const pending = useMemo(() => {
    if (board.status !== 'success') return []
    return sortByStart(pendingBookingRequests(board.data.bookings))
  }, [board])

  async function runBookingAction(id: string, action: () => Promise<unknown>, successMessage: string | (() => string)) {
    setActingId(id)
    try {
      await action()
      void markBookingNotificationsRead(id).catch(() => {})
      pushToast(typeof successMessage === 'function' ? successMessage() : successMessage)
      board.reload()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not update this booking.'
      pushToast(message)
      if (message === BOOKING_ALREADY_UPDATED) board.reload()
    } finally {
      setActingId(null)
    }
  }

  async function onConfirm(id: string) {
    const accepted: { result: AcceptedInterview | null } = { result: null }
    await runBookingAction(
      id,
      async () => {
        accepted.result = await acceptBookingForInterview(id)
      },
      () => (accepted.result ? interviewConfirmedCopy(accepted.result.booking) : 'Interview confirmed'),
    )
    if (accepted.result?.lobbyOpen) navigate(accepted.result.callPath)
  }

  async function onReject(id: string) {
    await runBookingAction(id, () => rejectBooking(id), 'Booking rejected')
  }

  return (
    <div className="space-y-6">
      <ExpertsPageHero
        title={`Welcome, ${firstName}`}
        subtitle="When a candidate books, accept or reject the request here."
      />

      <section className="rounded-2xl border border-navy-950/8 bg-white/60 p-4 shadow-sm backdrop-blur sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-navy-950">Booking requests</h2>
          <Link to="/interviewer/bookings?tab=pending" className="text-sm font-medium text-coral-700 hover:text-coral-800">
            All bookings
          </Link>
        </div>

        {board.status === 'loading' ? <Skeleton className="h-40" /> : null}
        {board.status === 'error' ? <ErrorState body={board.error} onRetry={board.reload} /> : null}

        {board.status === 'success' && pending.length === 0 ? (
          <Card className="border-dashed bg-white/80 p-2">
            <EmptyState
              title="No booking requests"
              body="New candidate bookings appear here so you can accept or reject them."
            />
          </Card>
        ) : null}

        {board.status === 'success' && pending.length > 0 ? (
          <ul className="space-y-3">
            {pending.map((booking) => {
              const locked = actingId !== null
              const busy = actingId === booking.id
              return (
                <li key={booking.id}>
                  <Card className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <CandidateLine booking={booking} />
                      <LiveBookingStatusBadge status={booking.status} />
                    </div>
                    <p className="mt-3 text-sm text-slate-600">
                      {formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)} ·{' '}
                      {formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}
                    </p>
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                      <Button size="md" disabled={locked} onClick={() => void onConfirm(booking.id)}>
                        {busy ? 'Accepting…' : 'Accept'}
                      </Button>
                      <Button size="md" variant="outline" disabled={locked} onClick={() => void onReject(booking.id)}>
                        Reject
                      </Button>
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        ) : null}
      </section>
    </div>
  )
}
