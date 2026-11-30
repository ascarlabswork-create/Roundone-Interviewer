import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClipboardList, Users } from 'lucide-react'
import { JoinInterviewControls, interviewConfirmedCopy } from '../components/interview/JoinInterviewControls.tsx'
import { Button } from '../components/ui/Button.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { MetricCard, Tabs } from '../components/ui/dashboard.tsx'
import { Avatar } from '../components/ui/identity.tsx'
import { Card, EmptyState, ErrorState, Skeleton } from '../components/ui/primitives.tsx'
import { formatDateShortInZone, formatTimeInZone } from '../lib/dates.ts'
import { useAsync } from '../lib/useAsync.ts'
import { acceptBookingForInterview } from '../services/bookingRealtime.ts'
import {
  BOOKING_ALREADY_UPDATED,
  bookingsForTab,
  interviewerBookingHref,
  isActionableBookingRequest,
  rejectBooking,
  type InterviewerBooking,
} from '../services/interviewerBookings.ts'
import { markBookingNotificationsRead } from '../services/interviewerNotifications.ts'
import { loadMyInterviewBoard } from '../services/interviewSessions.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

type HomeBookingFilter = 'all' | 'pending' | 'accepted' | 'completed'

const filters: Array<{ id: HomeBookingFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'completed', label: 'Completed' },
]

const emptyCopy: Record<HomeBookingFilter, { title: string; body: string }> = {
  all: {
    title: 'No candidate bookings yet',
    body: 'When candidates book you, their requests and sessions appear here.',
  },
  pending: {
    title: 'No pending requests',
    body: 'New booking requests from candidates show here until you accept or reject.',
  },
  accepted: {
    title: 'No accepted interviews',
    body: 'Confirmed and in-progress sessions from candidates appear here.',
  },
  completed: {
    title: 'No completed interviews',
    body: 'Finished sessions stay here for your records.',
  },
}

function filterBookings(bookings: InterviewerBooking[], filter: HomeBookingFilter) {
  if (filter === 'all') {
    return [...bookings].sort((a, b) => b.startsAtUtc.localeCompare(a.startsAtUtc))
  }
  if (filter === 'accepted') return bookingsForTab(bookings, 'upcoming')
  return bookingsForTab(bookings, filter)
}

function CandidateLine({ booking }: { booking: InterviewerBooking }) {
  const roleLine = [booking.candidate.targetRole, booking.candidate.candidateLevel].filter(Boolean).join(' · ')
  return (
    <div className="flex min-w-0 items-start gap-3">
      <Avatar src="" name={booking.candidate.name} size="sm" />
      <div className="min-w-0">
        <p className="font-medium text-navy-950">{booking.candidate.name}</p>
        {roleLine ? <p className="text-xs text-slate-500">{roleLine}</p> : null}
        {booking.candidate.skills.length > 0 ? (
          <p className="mt-1 line-clamp-2 text-xs text-slate-500">{booking.candidate.skills.join(', ')}</p>
        ) : null}
      </div>
    </div>
  )
}

export function InterviewerHomePage() {
  const { account } = useSession()
  const { pushToast } = useToast()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<HomeBookingFilter>('all')
  const [actingId, setActingId] = useState<string | null>(null)
  const board = useAsync(() => loadMyInterviewBoard(), [])

  const bookings = board.status === 'success' ? board.data.bookings : []
  const sessions = board.status === 'success' ? board.data.sessions : new Map()
  const rows = useMemo(() => filterBookings(bookings, filter), [bookings, filter])

  const counts = useMemo(
    () => ({
      all: bookings.length,
      pending: bookingsForTab(bookings, 'pending').length,
      accepted: bookingsForTab(bookings, 'upcoming').length,
      completed: bookingsForTab(bookings, 'completed').length,
    }),
    [bookings],
  )

  const firstName = account?.profile?.full_name?.split(' ')[0] ?? 'there'

  async function runBookingAction(id: string, action: () => Promise<unknown>, successMessage: string) {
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

  async function onAccept(id: string) {
    const accepted: { message: string } = { message: 'Booking accepted' }
    setActingId(id)
    try {
      const result = await acceptBookingForInterview(id)
      accepted.message = interviewConfirmedCopy(result.booking)
      void markBookingNotificationsRead(id).catch(() => {})
      pushToast(accepted.message)
      board.reload()
      if (result.lobbyOpen) navigate(result.callPath)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not update this booking.'
      pushToast(message)
      if (message === BOOKING_ALREADY_UPDATED) board.reload()
    } finally {
      setActingId(null)
    }
  }

  async function onReject(id: string) {
    await runBookingAction(id, () => rejectBooking(id), 'Booking rejected')
  }

  return (
    <div className="space-y-8">
      <ExpertsPageHero
        title={`Welcome home, ${firstName}`}
        subtitle="Candidate bookings in one place — pending requests, accepted sessions, and your full history."
        actions={
          <Link to="/interviewer/bookings">
            <Button variant="outline" size="sm">
              <ClipboardList className="h-4 w-4" />
              Open bookings inbox
            </Button>
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="All bookings"
          value={board.status === 'success' ? String(counts.all) : '—'}
          hint="Every candidate request and session"
          icon={<Users className="h-4 w-4" />}
          loading={board.status === 'loading'}
        />
        <MetricCard
          label="Pending"
          value={board.status === 'success' ? String(counts.pending) : '—'}
          hint="Awaiting your response"
          icon={<ClipboardList className="h-4 w-4" />}
          loading={board.status === 'loading'}
        />
        <MetricCard
          label="Accepted"
          value={board.status === 'success' ? String(counts.accepted) : '—'}
          hint="Confirmed & in progress"
          loading={board.status === 'loading'}
        />
        <MetricCard
          label="Completed"
          value={board.status === 'success' ? String(counts.completed) : '—'}
          hint="Wrapped sessions"
          loading={board.status === 'loading'}
        />
      </div>

      <section className="space-y-4">
        <Tabs
          value={filter}
          onChange={(id) => setFilter(id as HomeBookingFilter)}
          items={filters.map((item) => ({
            id: item.id,
            label: item.label,
            count: counts[item.id],
          }))}
        />

        {board.status === 'loading' ? <Skeleton className="h-48" /> : null}
        {board.status === 'error' ? <ErrorState body={board.error} onRetry={board.reload} /> : null}

        {board.status === 'success' && rows.length === 0 ? (
          <Card className="border-dashed bg-white/70 p-2">
            <EmptyState title={emptyCopy[filter].title} body={emptyCopy[filter].body} />
          </Card>
        ) : null}

        {board.status === 'success' && rows.length > 0 ? (
          <div className="grid gap-3">
            {rows.map((booking) => {
              const session = sessions.get(booking.id) ?? null
              const locked = actingId !== null
              const busy = actingId === booking.id
              return (
                <Card key={booking.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <CandidateLine booking={booking} />
                      <p className="text-sm text-slate-600">
                        {booking.serviceName} · {booking.interviewType} · {booking.durationMin} min
                      </p>
                      <p className="text-sm text-slate-600">
                        {formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}{' '}
                        {formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}
                      </p>
                      <LiveBookingStatusBadge status={booking.status} />
                    </div>
                    <div className="flex flex-wrap gap-2 lg:max-w-md lg:justify-end">
                      <Link to={interviewerBookingHref(booking.id, booking.status)}>
                        <Button size="sm" variant="ghost" disabled={locked}>
                          Details
                        </Button>
                      </Link>
                      {isActionableBookingRequest(booking) ? (
                        <>
                          <Button size="sm" onClick={() => void onAccept(booking.id)} disabled={locked}>
                            {busy ? 'Accepting…' : 'Accept'}
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => void onReject(booking.id)} disabled={locked}>
                            Reject
                          </Button>
                        </>
                      ) : (
                        <JoinInterviewControls booking={booking} session={session} showWaiting={false} />
                      )}
                    </div>
                  </div>
                </Card>
              )
            })}
          </div>
        ) : null}
      </section>
    </div>
  )
}