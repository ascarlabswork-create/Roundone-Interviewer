import { useState } from 'react'
import {
  Bell,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  IndianRupee,
  Star,
  Video,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { FeedbackAction } from '../components/interview/FeedbackAction.tsx'
import { NotificationListItem } from '../components/notifications/NotificationListItem.tsx'
import { ReadinessCard } from '../components/profile/ReadinessCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { DataTable, TableRow, Td } from '../components/ui/DataTable.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { VisibilityLabel } from '../components/ui/VisibilityLabel.tsx'
import { MetricCard } from '../components/ui/dashboard.tsx'
import { Avatar, StarRating } from '../components/ui/identity.tsx'
import { Badge, Card, Skeleton } from '../components/ui/primitives.tsx'
import { addedBookingServiceName, bookingOfferLabel } from '../lib/bookingOffer.ts'
import { completedWhenLabel, formatDateShortInZone, formatTimeInZone } from '../lib/dates.ts'
import { formatCount, formatINR } from '../lib/format.ts'
import { useAsync } from '../lib/useAsync.ts'
import { acceptBookingForInterview, type AcceptedInterview } from '../services/bookingRealtime.ts'
import { interviewConfirmedCopy } from '../components/interview/JoinInterviewControls.tsx'
import { loadMyAvailabilityBoard } from '../services/interviewerAvailability.ts'
import {
  BOOKING_ALREADY_UPDATED,
  interviewerBookingHref,
  rejectBooking,
  type InterviewerBooking,
} from '../services/interviewerBookings.ts'
import {
  activeServiceCount,
  buildDashboardAttentionItems,
  completedInterviewCount,
  interviewSessionStatusLabel,
  isAvailabilityConfigured,
  pendingBookingRequests,
  recentCompletedInterviews,
  upcomingInterviewCount,
  upcomingInterviews,
  verificationSummary,
} from '../services/interviewerDashboard.ts'
import { loadMyEarnings } from '../services/interviewerEarnings.ts'
import { isProfileSetupComplete } from '../services/interviewerProfile.ts'
import {
  loadMyNotificationBoard,
  markBookingNotificationsRead,
  markNotificationRead,
  notificationBookingId,
  notificationHref,
} from '../services/interviewerNotifications.ts'
import { getMyServices } from '../services/interviewerServices.ts'
import { loadMyInterviewBoard } from '../services/interviewSessions.ts'
import { loadMyPublicReviewSummary } from '../services/interviewerReviews.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

function upcomingHeaders(showService: boolean) {
  return showService
    ? ['Candidate', 'Role', 'Service', 'Type', 'Date', 'Time', 'Duration', 'Session', '']
    : ['Candidate', 'Role', 'Type', 'Date', 'Time', 'Duration', 'Session', '']
}

function completedHeaders(showService: boolean) {
  return showService
    ? ['Candidate', 'Service', 'Interview date', 'Status', 'Feedback', '']
    : ['Candidate', 'Interview date', 'Status', 'Feedback', '']
}

function addedServiceLabel(booking: InterviewerBooking) {
  return addedBookingServiceName(booking.serviceId, booking.serviceName)
}

function offerLabel(booking: InterviewerBooking) {
  return bookingOfferLabel(addedServiceLabel(booking) ?? '', booking.interviewType, booking.durationMin)
}

function formatPaise(paise: number) {
  return formatINR(Math.trunc(paise / 100))
}

function SectionError({ body, onRetry }: { body: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {body}{' '}
      <button type="button" className="font-semibold underline" onClick={onRetry}>
        Try again
      </button>
    </div>
  )
}

function CandidateBlock({ booking }: { booking: InterviewerBooking }) {
  const roleLine = [booking.candidate.targetRole, booking.candidate.candidateLevel].filter(Boolean).join(' · ')
  return (
    <div>
      <p className="font-medium text-navy-950">{booking.candidate.name}</p>
      {roleLine ? <p className="text-xs text-slate-500">{roleLine}</p> : null}
      {booking.candidate.skills.length > 0 ? (
        <p className="mt-1 text-xs text-slate-500">{booking.candidate.skills.join(', ')}</p>
      ) : null}
    </div>
  )
}

function dashboardSectionError(fallback: string) {
  return (caught: unknown): never => {
    if (caught instanceof Error && /sign in/i.test(caught.message)) throw caught
    throw new Error(fallback)
  }
}

export function DashboardPage() {
  const { account } = useSession()
  const { pushToast } = useToast()
  const navigate = useNavigate()
  const board = useAsync(() => loadMyInterviewBoard(), [])
  const earnings = useAsync(() => loadMyEarnings('all'), [])
  const services = useAsync(
    () =>
      getMyServices().catch(
        dashboardSectionError('Could not load services. Check your connection and try again.'),
      ),
    [],
  )
  const availability = useAsync(
    () =>
      loadMyAvailabilityBoard().catch(
        dashboardSectionError('Could not load availability. Check your connection and try again.'),
      ),
    [],
  )
  const reviews = useAsync(() => loadMyPublicReviewSummary(), [])
  const notifications = useAsync(() => loadMyNotificationBoard(4), [])
  const [actingId, setActingId] = useState<string | null>(null)

  const bookings = board.status === 'success' ? board.data.bookings : []
  const sessions = board.status === 'success' ? board.data.sessions : undefined
  const feedbackBookingIds = board.status === 'success' ? board.data.feedbackBookingIds : undefined
  const upcoming = board.status === 'success' ? upcomingInterviews(bookings, undefined, sessions) : []
  const pending = board.status === 'success' ? pendingBookingRequests(bookings) : []
  const completed = board.status === 'success' ? recentCompletedInterviews(bookings) : []
  const completedCount = board.status === 'success' ? completedInterviewCount(bookings) : null
  const showUpcomingService = upcoming.some((booking) => addedServiceLabel(booking))
  const showCompletedService = completed.some((booking) => addedServiceLabel(booking))

  const attention =
    account &&
    buildDashboardAttentionItems({
      account,
      bookings: board.status === 'success' ? bookings : undefined,
      sessions,
      feedbackBookingIds,
      services: services.status === 'success' ? services.data : undefined,
      availability: availability.status === 'success' ? availability.data : undefined,
    })

  async function runBookingAction(id: string, action: () => Promise<unknown>, successMessage: string | (() => string)) {
    setActingId(id)
    try {
      await action()
      void markBookingNotificationsRead(id).catch(() => {})
      pushToast(typeof successMessage === 'function' ? successMessage() : successMessage)
      board.reload()
      earnings.reload()
      notifications.reload()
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

  const firstName = account?.profile?.full_name?.split(' ')[0] ?? 'there'
  const verification = account ? verificationSummary(account.verifications) : null
  const profileComplete = account ? isProfileSetupComplete(account) : false

  return (
    <div className="space-y-8">
      <div className="experts-rise relative overflow-hidden rounded-2xl border border-navy-950/8 bg-gradient-to-br from-white via-coral-50/70 to-paper-deep/80 px-5 py-6 text-navy-950 shadow-[0_18px_44px_-30px_rgba(7,16,31,0.28)] sm:px-7 sm:py-7">
        <div
          aria-hidden
          className="experts-orb pointer-events-none absolute -right-8 -top-10 h-40 w-40 rounded-full bg-coral-500/18 blur-2xl"
        />
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-coral-700">Interviewer workspace</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Welcome back, {firstName}</h1>
        <p className="mt-1 max-w-xl text-sm text-slate-600">Your interview operations for today.</p>
      </div>

      {attention && attention.length > 0 ? (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-navy-950">Needs Attention</h2>
          <div className="grid gap-3">
            {attention.map((item) => (
              <Card
                key={item.id}
                className="border-l-4 border-l-coral-600 p-4 sm:flex sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-medium text-navy-950">{item.title}</p>
                  <p className="mt-1 text-sm text-slate-600">{item.detail}</p>
                </div>
                <Link to={item.href} className="mt-3 inline-block sm:mt-0">
                  <Button size="sm">{item.actionLabel}</Button>
                </Link>
              </Card>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Upcoming Interviews"
          value={board.status === 'success' ? String(upcomingInterviewCount(bookings, sessions)) : '—'}
          hint={board.status === 'error' ? 'Could not load' : 'Confirmed'}
          icon={<Video className="h-4 w-4" />}
          loading={board.status === 'loading'}
        />
        <MetricCard
          label="Pending Booking Requests"
          value={board.status === 'success' ? String(pending.length) : '—'}
          hint={board.status === 'error' ? 'Could not load' : 'Awaiting confirmation'}
          icon={<ClipboardList className="h-4 w-4" />}
          loading={board.status === 'loading'}
        />
        <MetricCard
          label="Completed Interviews"
          value={
            completedCount !== null
              ? formatCount(completedCount)
              : earnings.status === 'success'
                ? formatCount(earnings.data.completedCount)
                : '—'
          }
          hint={board.status === 'error' && earnings.status === 'error' ? 'Could not load' : undefined}
          icon={<CalendarCheck className="h-4 w-4" />}
          loading={board.status === 'loading' && earnings.status === 'loading'}
        />
        <MetricCard
          label="Total Earnings"
          value={earnings.status === 'success' ? formatPaise(earnings.data.totalNetPaise) : '—'}
          hint={
            earnings.status === 'error'
              ? 'Could not load'
              : earnings.status === 'success'
                ? `This month ${formatPaise(earnings.data.thisMonthNetPaise)}`
                : undefined
          }
          icon={<IndianRupee className="h-4 w-4" />}
          loading={earnings.status === 'loading'}
        />
        <MetricCard
          label="Average Public Rating"
          value={
            reviews.status === 'success'
              ? reviews.data.averageRating
                ? reviews.data.averageRating.toFixed(1)
                : '—'
              : '—'
          }
          hint={
            reviews.status === 'error'
              ? 'Could not load'
              : reviews.status === 'success'
                ? `${formatCount(reviews.data.count)} public review${reviews.data.count === 1 ? '' : 's'}`
                : undefined
          }
          icon={<Star className="h-4 w-4" />}
          loading={reviews.status === 'loading'}
        />
      </div>

      <section className="rounded-2xl border border-navy-950/8 bg-white/60 p-4 shadow-sm backdrop-blur sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-navy-950">Pending booking requests</h2>
          <Link to="/interviewer/bookings?tab=pending" className="text-sm font-medium text-coral-700 hover:text-coral-800">
            View Bookings
          </Link>
        </div>
        {board.status === 'loading' && !board.data ? <Skeleton className="h-28" /> : null}
        {board.status === 'error' ? <SectionError body={board.error} onRetry={board.reload} /> : null}
        {board.status === 'success' && pending.length === 0 ? (
          <p className="text-sm text-slate-500">No pending booking requests</p>
        ) : null}
        {board.status === 'success' && pending.length > 0 ? (
          <div className="grid gap-3">
            {pending.map((booking) => (
              <Card key={booking.id} className="p-4 sm:flex sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <Avatar src="" name={booking.candidate.name} size="sm" />
                  <div>
                    <CandidateBlock booking={booking} />
                    <p className="mt-1 text-sm text-slate-600">
                      {offerLabel(booking)}
                    </p>
                    <p className="text-sm text-slate-600">
                      {formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}{' '}
                      {formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}
                    </p>
                    <div className="mt-2">
                      <LiveBookingStatusBadge status={booking.status} />
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 sm:mt-0">
                  <Button size="sm" onClick={() => void onConfirm(booking.id)} disabled={actingId !== null}>
                    {actingId === booking.id ? 'Confirming…' : 'Confirm Booking'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void onReject(booking.id)}
                    disabled={actingId !== null}
                  >
                    Reject Booking
                  </Button>
                  <Link to={interviewerBookingHref(booking.id, booking.status)}>
                    <Button size="sm" variant="ghost">
                      Review Booking
                    </Button>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-navy-950/8 bg-white/60 p-4 shadow-sm backdrop-blur sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-navy-950">Upcoming interviews</h2>
          <Link to="/interviewer/bookings?tab=upcoming" className="text-sm font-medium text-coral-700 hover:text-coral-800">
            View all
          </Link>
        </div>
        {board.status === 'loading' && !board.data ? <Skeleton className="h-40" /> : null}
        {board.status === 'error' ? <SectionError body={board.error} onRetry={board.reload} /> : null}
        {board.status === 'success' && upcoming.length === 0 ? (
          <p className="text-sm text-slate-500">No upcoming interviews</p>
        ) : null}
        {board.status === 'success' && upcoming.length > 0 ? (
          <>
            <DataTable headers={upcomingHeaders(showUpcomingService)}>
              {upcoming.map((booking) => {
                const session = sessions?.get(booking.id)
                const sessionLabel = interviewSessionStatusLabel(booking, session)
                return (
                  <TableRow key={booking.id}>
                    <Td>
                      <CandidateBlock booking={booking} />
                    </Td>
                    <Td>{booking.candidate.targetRole ?? '—'}</Td>
                    {showUpcomingService ? <Td>{addedServiceLabel(booking) ?? '—'}</Td> : null}
                    <Td>{booking.interviewType}</Td>
                    <Td>{formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}</Td>
                    <Td>{formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}</Td>
                    <Td>{booking.durationMin} min</Td>
                    <Td>{sessionLabel ?? '—'}</Td>
                    <Td>
                      <div className="flex justify-end">
                        <Link to={`/interviewer/interview/${booking.id}`}>
                          <Button size="sm">Open Interview</Button>
                        </Link>
                      </div>
                    </Td>
                  </TableRow>
                )
              })}
            </DataTable>
            <div className="mt-4 space-y-3 lg:hidden">
              {upcoming.map((booking) => {
                const session = sessions?.get(booking.id)
                const sessionLabel = interviewSessionStatusLabel(booking, session)
                return (
                  <Card key={booking.id} className="p-4">
                    <CandidateBlock booking={booking} />
                    <p className="mt-1 text-sm text-slate-600">
                      {offerLabel(booking)}
                    </p>
                    <p className="text-sm text-slate-600">
                      {formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)} ·{' '}
                      {formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}
                    </p>
                    {sessionLabel ? <p className="mt-1 text-xs text-slate-500">{sessionLabel}</p> : null}
                    <div className="mt-3">
                      <Link to={`/interviewer/interview/${booking.id}`}>
                        <Button size="sm">Open Interview</Button>
                      </Link>
                    </div>
                  </Card>
                )
              })}
            </div>
          </>
        ) : null}
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-navy-950">Recent completed interviews</h2>
            <div className="mt-1">
              <VisibilityLabel visibility="private" topic="Candidate Performance Feedback" />
            </div>
          </div>
          <Link to="/interviewer/bookings?tab=completed" className="text-sm font-medium text-coral-700 hover:text-coral-800">
            View all
          </Link>
        </div>
        {board.status === 'loading' && !board.data ? <Skeleton className="h-28" /> : null}
        {board.status === 'error' ? <SectionError body={board.error} onRetry={board.reload} /> : null}
        {board.status === 'success' && completed.length === 0 ? (
          <p className="text-sm text-slate-500">No completed interviews yet</p>
        ) : null}
        {board.status === 'success' && completed.length > 0 ? (
          <>
            <DataTable headers={completedHeaders(showCompletedService)}>
              {completed.map((booking) => (
                <TableRow key={booking.id}>
                  <Td>
                    <p className="font-medium text-navy-950">{booking.candidate.name}</p>
                  </Td>
                  {showCompletedService ? <Td>{addedServiceLabel(booking) ?? '—'}</Td> : null}
                  <Td>{formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}</Td>
                  <Td>
                    <LiveBookingStatusBadge status={booking.status} />
                  </Td>
                  <Td>
                    {feedbackBookingIds?.has(booking.id) ? 'Submitted' : 'Not submitted'}
                  </Td>
                  <Td>
                    <div className="flex justify-end">
                      <FeedbackAction
                        booking={booking}
                        hasFeedback={Boolean(feedbackBookingIds?.has(booking.id))}
                      />
                    </div>
                  </Td>
                </TableRow>
              ))}
            </DataTable>
            <div className="mt-4 space-y-3 lg:hidden">
              {completed.map((booking) => (
                <Card key={booking.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-navy-950">{booking.candidate.name}</p>
                    {addedServiceLabel(booking) ? (
                      <p className="mt-1 text-sm text-slate-600">{addedServiceLabel(booking)}</p>
                    ) : null}
                    <p className="mt-1 text-xs text-slate-500">{completedWhenLabel(booking.startsAtUtc)}</p>
                    <div className="mt-2">
                      <LiveBookingStatusBadge status={booking.status} />
                    </div>
                  </div>
                  <FeedbackAction
                    booking={booking}
                    hasFeedback={Boolean(feedbackBookingIds?.has(booking.id))}
                  />
                </Card>
              ))}
            </div>
          </>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-navy-950">Earnings</h2>
              <p className="mt-1 text-sm text-slate-600">Completed session fees minus the stored platform fee.</p>
            </div>
            <Link to="/interviewer/earnings">
              <Button size="sm" variant="outline">
                View Earnings
              </Button>
            </Link>
          </div>
          {earnings.status === 'loading' && !earnings.data ? <Skeleton className="mt-4 h-24" /> : null}
          {earnings.status === 'error' ? <div className="mt-4"><SectionError body={earnings.error} onRetry={earnings.reload} /></div> : null}
          {earnings.status === 'success' && earnings.data.completedCount === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No earnings yet</p>
          ) : null}
          {earnings.status === 'success' && earnings.data.completedCount > 0 ? (
            <dl className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Total Earnings</dt>
                <dd className="mt-1 text-xl font-semibold text-navy-950">{formatPaise(earnings.data.totalNetPaise)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">This Month</dt>
                <dd className="mt-1 text-xl font-semibold text-navy-950">{formatPaise(earnings.data.thisMonthNetPaise)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Completed Interviews</dt>
                <dd className="mt-1 text-xl font-semibold text-navy-950">{formatCount(earnings.data.completedCount)}</dd>
              </div>
            </dl>
          ) : null}
        </Card>

        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-navy-950">Reviews</h2>
              <div className="mt-1">
                <VisibilityLabel visibility="public" topic="Candidate Review" />
              </div>
            </div>
            <Link to="/interviewer/reviews">
              <Button size="sm" variant="outline">
                View Reviews
              </Button>
            </Link>
          </div>
          {reviews.status === 'loading' && !reviews.data ? <Skeleton className="mt-4 h-24" /> : null}
          {reviews.status === 'error' ? <div className="mt-4"><SectionError body={reviews.error} onRetry={reviews.reload} /></div> : null}
          {reviews.status === 'success' && reviews.data.count === 0 ? (
            <p className="mt-4 text-sm text-slate-500">No public reviews yet</p>
          ) : null}
          {reviews.status === 'success' && reviews.data.count > 0 ? (
            <div className="mt-4 space-y-4">
              <div className="flex items-center gap-3">
                <p className="text-2xl font-semibold text-navy-950">{reviews.data.averageRating?.toFixed(1)}</p>
                <div>
                  <StarRating value={reviews.data.averageRating ?? 0} />
                  <p className="text-xs text-slate-500">
                    {formatCount(reviews.data.count)} approved public review{reviews.data.count === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              {reviews.data.recent.map((review) => (
                <div key={review.id} className="border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-navy-950">{review.displayName}</p>
                    <StarRating value={review.overallRating} />
                  </div>
                  {review.writtenReview ? (
                    <p className="mt-1 line-clamp-3 text-sm text-slate-600">“{review.writtenReview}”</p>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold text-navy-950">Setup status</h2>
        {account && services.status === 'success' && availability.status === 'success' ? (
          <div className="mb-3">
            <ReadinessCard account={account} services={services.data} board={availability.data} />
          </div>
        ) : null}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <Card className="p-4">
            <p className="text-sm text-slate-500">Profile</p>
            <p className="mt-2 font-semibold text-navy-950">{profileComplete ? 'Completed' : 'Incomplete'}</p>
            <Link to="/interviewer/profile" className="mt-3 inline-block">
              <Button size="sm" variant="outline">
                Edit Profile
              </Button>
            </Link>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-slate-500">Services</p>
            {services.status === 'loading' && !services.data ? <Skeleton className="mt-2 h-6 w-32" /> : null}
            {services.status === 'error' ? (
              <SectionError body={services.error} onRetry={services.reload} />
            ) : null}
            {services.status === 'success' ? (
              <p className="mt-2 font-semibold text-navy-950">
                {formatCount(activeServiceCount(services.data))} active service
                {activeServiceCount(services.data) === 1 ? '' : 's'}
              </p>
            ) : null}
            <Link to="/interviewer/services" className="mt-3 inline-block">
              <Button size="sm" variant="outline">
                Manage Services
              </Button>
            </Link>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-slate-500">Availability</p>
            {availability.status === 'loading' && !availability.data ? <Skeleton className="mt-2 h-6 w-28" /> : null}
            {availability.status === 'error' ? (
              <SectionError body={availability.error} onRetry={availability.reload} />
            ) : null}
            {availability.status === 'success' ? (
              <p className="mt-2 font-semibold text-navy-950">
                {isAvailabilityConfigured(availability.data) ? 'Configured' : 'Not configured'}
              </p>
            ) : null}
            <Link to="/interviewer/calendar" className="mt-3 inline-block">
              <Button size="sm" variant="outline">
                Manage Availability
              </Button>
            </Link>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-slate-500">Verification</p>
            <div className="mt-2">
              {verification ? <Badge tone={verification.tone}>{verification.label}</Badge> : null}
            </div>
            <Link to="/interviewer/verification" className="mt-3 inline-block">
              <Button size="sm" variant="outline">
                View Verification
              </Button>
            </Link>
          </Card>
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-navy-950">Notifications</h2>
          <div className="flex items-center gap-3">
            {notifications.status === 'success' && notifications.data.unreadCount > 0 ? (
              <span className="text-sm text-slate-500">
                {formatCount(notifications.data.unreadCount)} unread
              </span>
            ) : null}
            <Link to="/interviewer/notifications" className="text-sm font-medium text-navy-950 hover:underline">
              View all
            </Link>
          </div>
        </div>
        {notifications.status === 'loading' && !notifications.data ? <Skeleton className="h-24" /> : null}
        {notifications.status === 'error' ? (
          <SectionError body={notifications.error} onRetry={notifications.reload} />
        ) : null}
        {notifications.status === 'success' && notifications.data.items.length === 0 ? (
          <p className="text-sm text-slate-500">No notifications yet</p>
        ) : null}
        {notifications.status === 'success' && notifications.data.items.length > 0 ? (
          <Card className="divide-y divide-slate-100">
            {notifications.data.items.map((item) => {
              const bookingId = notificationBookingId(item)
              const booking = bookingId ? notifications.data.bookingsById.get(bookingId) ?? null : null
              return (
                <NotificationListItem
                  key={item.id}
                  item={item}
                  booking={booking}
                  onOpen={() => {
                    void (async () => {
                      if (!item.readAt) {
                        try {
                          await markNotificationRead(item.id)
                          notifications.reload()
                        } catch (caught) {
                          pushToast(
                            caught instanceof Error
                              ? caught.message
                              : 'Could not update that notification. Try again.',
                          )
                        }
                      }
                      if (
                        (item.kind === 'booking_requested' ||
                          item.kind === 'booking_confirmed' ||
                          item.kind === 'booking_rejected' ||
                          item.kind === 'booking_cancelled' ||
                          item.kind === 'booking_rescheduled') &&
                        !bookingId
                      ) {
                        pushToast('This notification is missing booking details.')
                      }
                      navigate(notificationHref(item, booking))
                    })()
                  }}
                />
              )
            })}
          </Card>
        ) : null}
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold text-navy-950">Quick actions</h2>
        <div className="flex flex-wrap gap-2">
          <Link to="/interviewer/services">
            <Button variant="outline">
              <Briefcase className="h-4 w-4" />
              Manage Services
            </Button>
          </Link>
          <Link to="/interviewer/calendar">
            <Button variant="outline">
              <CalendarDays className="h-4 w-4" />
              Manage Availability
            </Button>
          </Link>
          <Link to="/interviewer/bookings">
            <Button variant="outline">
              <ClipboardList className="h-4 w-4" />
              View Bookings
            </Button>
          </Link>
          <Link to="/interviewer/bookings?tab=upcoming">
            <Button variant="outline">
              <Video className="h-4 w-4" />
              View Interviews
            </Button>
          </Link>
          <Link to="/interviewer/earnings">
            <Button variant="outline">
              <IndianRupee className="h-4 w-4" />
              View Earnings
            </Button>
          </Link>
          <Link to="/interviewer/notifications">
            <Button variant="outline">
              <Bell className="h-4 w-4" />
              View Notifications
            </Button>
          </Link>
        </div>
      </section>

    </div>
  )
}
