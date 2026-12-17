import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '../components/ui/Button.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { SlideOver } from '../components/ui/dashboard.tsx'
import { Card, EmptyState, ErrorState, FieldLabel, Skeleton, TextInput } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { addedBookingServiceName, bookingOfferLabel } from '../lib/bookingOffer.ts'
import { interviewSkillsLabel, targetRoleLabel } from '../lib/bookingCandidateLabels.ts'
import { formatDateShortInZone, formatTimeInZone } from '../lib/dates.ts'
import { useAsync } from '../lib/useAsync.ts'
import { interviewConfirmedCopy, JoinInterviewControls } from '../components/interview/JoinInterviewControls.tsx'
import { acceptBookingForInterview, type AcceptedInterview } from '../services/bookingRealtime.ts'
import { loadMyInterviewBoard } from '../services/interviewSessions.ts'
import { pendingBookingRequests, upcomingInterviews } from '../services/interviewerDashboard.ts'
import {
  BOOKING_ALREADY_UPDATED,
  canRescheduleBooking,
  listMyBookableSlots,
  rejectBooking,
  rescheduleMyBooking,
  type BookableSlotRow,
  type InterviewerBooking,
} from '../services/interviewerBookings.ts'
import { markBookingNotificationsRead } from '../services/interviewerNotifications.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

function sortByStart(bookings: InterviewerBooking[]) {
  return bookings.slice().sort((a, b) => Date.parse(a.startsAtUtc) - Date.parse(b.startsAtUtc))
}

function CandidateLine({ booking }: { booking: InterviewerBooking }) {
  const roleLine = targetRoleLabel(booking.candidate.targetRole)
  const skillsLine = interviewSkillsLabel(booking.candidate.skills)
  return (
    <div>
      <p className="font-semibold text-navy-950">{booking.candidate.name}</p>
      {roleLine ? <p className="mt-0.5 text-sm text-slate-600">{roleLine}</p> : null}
      {skillsLine ? <p className="mt-0.5 text-sm text-slate-600">{skillsLine}</p> : null}
      <p className="mt-0.5 text-sm text-slate-600">
        {bookingOfferLabel(
          addedBookingServiceName(booking.serviceId, booking.serviceName) ?? '',
          booking.interviewType,
          booking.durationMin,
        )}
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
  const [rescheduleFor, setRescheduleFor] = useState<InterviewerBooking | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleSlots, setRescheduleSlots] = useState<BookableSlotRow[]>([])
  const [rescheduleLoading, setRescheduleLoading] = useState(false)

  const firstName = account?.profile?.full_name?.split(' ')[0] ?? 'there'
  const pending = useMemo(() => {
    if (board.status !== 'success') return []
    return sortByStart(pendingBookingRequests(board.data.bookings))
  }, [board])
  const upcoming = useMemo(() => {
    if (board.status !== 'success') return []
    return upcomingInterviews(board.data.bookings, board.data.bookings.length, board.data.sessions)
  }, [board])
  const sessions = board.status === 'success' ? board.data.sessions : undefined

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

  async function loadRescheduleSlots(booking: InterviewerBooking, date: string) {
    setRescheduleLoading(true)
    try {
      const slots = await listMyBookableSlots(booking.serviceId, `${date}T00:00:00.000Z`, `${date}T23:59:59.999Z`)
      setRescheduleSlots(slots)
    } catch {
      setRescheduleSlots([])
    } finally {
      setRescheduleLoading(false)
    }
  }

  function openReschedule(booking: InterviewerBooking) {
    const date = booking.startsAtUtc.slice(0, 10)
    setRescheduleFor(booking)
    setRescheduleDate(date)
    void loadRescheduleSlots(booking, date)
  }

  async function onReschedulePick(startsAtUtc: string) {
    if (!rescheduleFor) return
    const booking = rescheduleFor
    await runBookingAction(
      booking.id,
      () => rescheduleMyBooking(booking.id, startsAtUtc, booking.displayTimezone),
      'Booking rescheduled',
    )
    setRescheduleFor(null)
  }

  return (
    <div className="space-y-6">
      <ExpertsPageHero
        title={`Welcome, ${firstName}`}
        subtitle="Accept new requests here. Accepted interviews stay on this page as upcoming sessions."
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
              body="New candidate bookings appear here so you can accept, reject, or reschedule them."
            />
          </Card>
        ) : null}

        {board.status === 'success' && pending.length > 0 ? (
          <ul className="space-y-3">
            {pending.map((booking) => {
              const locked = actingId !== null
              const busy = actingId === booking.id
              const canReschedule = canRescheduleBooking(booking)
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
                      {canReschedule ? (
                        <Button size="md" variant="ghost" disabled={locked} onClick={() => openReschedule(booking)}>
                          Reschedule
                        </Button>
                      ) : null}
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        ) : null}
      </section>

      <section className="rounded-2xl border border-navy-950/8 bg-white/60 p-4 shadow-sm backdrop-blur sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-navy-950">Upcoming interviews</h2>
          <Link to="/interviewer/bookings?tab=upcoming" className="text-sm font-medium text-coral-700 hover:text-coral-800">
            All upcoming
          </Link>
        </div>

        {board.status === 'loading' ? <Skeleton className="h-32" /> : null}
        {board.status === 'error' ? <ErrorState body={board.error} onRetry={board.reload} /> : null}

        {board.status === 'success' && upcoming.length === 0 ? (
          <Card className="border-dashed bg-white/80 p-2">
            <EmptyState
              title="No upcoming interviews"
              body="After you accept a request, the confirmed interview appears here so you can join when it starts."
            />
          </Card>
        ) : null}

        {board.status === 'success' && upcoming.length > 0 ? (
          <ul className="space-y-3">
            {upcoming.map((booking) => {
              const locked = actingId !== null
              const canReschedule = canRescheduleBooking(booking)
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
                      <JoinInterviewControls booking={booking} session={sessions?.get(booking.id)} size="md" />
                      <Link to={`/interviewer/interview/${booking.id}`}>
                        <Button size="md">Open Interview</Button>
                      </Link>
                      <Link to="/interviewer/bookings?tab=upcoming">
                        <Button size="md" variant="outline">
                          View booking
                        </Button>
                      </Link>
                      {canReschedule ? (
                        <Button size="md" variant="ghost" disabled={locked} onClick={() => openReschedule(booking)}>
                          Reschedule
                        </Button>
                      ) : null}
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        ) : null}
      </section>

      <SlideOver
        title="Reschedule booking"
        open={Boolean(rescheduleFor)}
        onClose={() => {
          if (actingId) return
          setRescheduleFor(null)
        }}
      >
        <p className="text-sm text-slate-600">
          Choose an open slot. The previous booking becomes rescheduled and is no longer actionable.
        </p>
        {rescheduleFor ? (
          <p className="mt-2 text-sm font-medium text-navy-950">{rescheduleFor.candidate.name}</p>
        ) : null}
        <div className="mt-4">
          <FieldLabel htmlFor="home-reschedule-date">Date</FieldLabel>
          <TextInput
            id="home-reschedule-date"
            type="date"
            value={rescheduleDate}
            onChange={(event) => {
              const next = event.target.value
              setRescheduleDate(next)
              if (rescheduleFor && next) void loadRescheduleSlots(rescheduleFor, next)
            }}
          />
        </div>
        <div className="mt-4 space-y-2">
          {rescheduleLoading ? <p className="text-sm text-slate-500">Loading open slots…</p> : null}
          {!rescheduleLoading && rescheduleSlots.length === 0 ? (
            <p className="text-sm text-slate-500">No open slots on this date.</p>
          ) : null}
          {rescheduleSlots.map((slot) => (
            <Button
              key={slot.startsAtUtc}
              size="sm"
              variant="outline"
              fullWidth
              disabled={Boolean(actingId)}
              onClick={() => void onReschedulePick(slot.startsAtUtc)}
            >
              {rescheduleFor
                ? `${formatTimeInZone(slot.startsAtUtc, rescheduleFor.displayTimezone)} – ${formatTimeInZone(slot.endsAtUtc, rescheduleFor.displayTimezone)}`
                : slot.startsAtUtc}
            </Button>
          ))}
        </div>
      </SlideOver>
    </div>
  )
}
