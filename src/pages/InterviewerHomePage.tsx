import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { JoinInterviewControls } from '../components/interview/JoinInterviewControls.tsx'
import { Button } from '../components/ui/Button.tsx'
import { SlideOver } from '../components/ui/dashboard.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { Card, EmptyState, ErrorState, FieldLabel, Skeleton, TextInput } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { formatDateShortInZone, formatTimeInZone } from '../lib/dates.ts'
import { useAsync } from '../lib/useAsync.ts'
import { loadMyInterviewBoard } from '../services/interviewSessions.ts'
import {
  BOOKING_ALREADY_UPDATED,
  bookingsForTab,
  canRescheduleBooking,
  listMyBookableSlots,
  rescheduleMyBooking,
  type BookableSlotRow,
  type InterviewerBooking,
} from '../services/interviewerBookings.ts'
import { markBookingNotificationsRead } from '../services/interviewerNotifications.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

function sortUpcoming(bookings: InterviewerBooking[]) {
  return bookings
    .slice()
    .sort((a, b) => Date.parse(a.startsAtUtc) - Date.parse(b.startsAtUtc))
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
  const { pushToast } = useToast()
  const board = useAsync(() => loadMyInterviewBoard(), [])
  const [rescheduleFor, setRescheduleFor] = useState<InterviewerBooking | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleSlots, setRescheduleSlots] = useState<BookableSlotRow[]>([])
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  const [actingId, setActingId] = useState<string | null>(null)

  const firstName = account?.profile?.full_name?.split(' ')[0] ?? 'there'
  const upcoming = useMemo(() => {
    if (board.status !== 'success') return []
    return sortUpcoming(bookingsForTab(board.data.bookings, 'upcoming'))
  }, [board])
  const sessions = board.status === 'success' ? board.data.sessions : new Map()

  async function runRescheduleAction(id: string, action: () => Promise<unknown>, successMessage: string) {
    setActingId(id)
    try {
      await action()
      void markBookingNotificationsRead(id).catch(() => {})
      pushToast(successMessage)
      board.reload()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not update this booking.'
      pushToast(message)
      if (message === BOOKING_ALREADY_UPDATED) board.reload()
    } finally {
      setActingId(null)
    }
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
    await runRescheduleAction(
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
        subtitle="Upcoming interviews — join on time or reschedule to another open slot."
      />

      <section className="rounded-2xl border border-navy-950/8 bg-white/60 p-4 shadow-sm backdrop-blur sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-navy-950">Upcoming interviews</h2>
          <Link to="/interviewer/bookings?tab=upcoming" className="text-sm font-medium text-coral-700 hover:text-coral-800">
            All bookings
          </Link>
        </div>

        {board.status === 'loading' ? <Skeleton className="h-40" /> : null}
        {board.status === 'error' ? <ErrorState body={board.error} onRetry={board.reload} /> : null}

        {board.status === 'success' && upcoming.length === 0 ? (
          <Card className="border-dashed bg-white/80 p-2">
            <EmptyState
              title="No upcoming interviews"
              body="When a session is confirmed, it will show here with join and reschedule options."
            />
          </Card>
        ) : null}

        {board.status === 'success' && upcoming.length > 0 ? (
          <ul className="space-y-3">
            {upcoming.map((booking) => {
              const locked = actingId !== null
              const busy = actingId === booking.id
              const session = sessions.get(booking.id) ?? null
              const showReschedule = canRescheduleBooking(booking)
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
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                      <JoinInterviewControls booking={booking} session={session} size="md" />
                      {showReschedule ? (
                        <Button
                          size="md"
                          variant="outline"
                          disabled={locked}
                          onClick={() => openReschedule(booking)}
                        >
                          Reschedule
                        </Button>
                      ) : null}
                    </div>
                    {busy ? <p className="mt-2 text-xs text-slate-500">Updating…</p> : null}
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
          Pick another open slot from your calendar. The current time is replaced once you confirm.
        </p>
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