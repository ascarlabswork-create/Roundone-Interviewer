import { useCallback, useEffect, useMemo, useState } from 'react'
import { Briefcase, CalendarDays, Clock3, Globe2, Layers, Timer } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button.tsx'
import { FeedbackAction } from '../components/interview/FeedbackAction.tsx'
import { JoinInterviewControls, interviewConfirmedCopy } from '../components/interview/JoinInterviewControls.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { SlideOver, Tabs } from '../components/ui/dashboard.tsx'
import { Card, EmptyState, ErrorState, FieldLabel, Skeleton, TextArea, TextInput } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { addedBookingServiceName } from '../lib/bookingOffer.ts'
import { interviewSkillsLabel, targetRoleLabel } from '../lib/bookingCandidateLabels.ts'
import {
  formatDateLongInZone,
  formatDateShortInZone,
  formatInstantInTwoZones,
  formatTimeInZone,
  timezoneLabel,
} from '../lib/dates.ts'
import { formatINR, initials } from '../lib/format.ts'
import { useAsync } from '../lib/useAsync.ts'
import {
  BOOKING_ALREADY_UPDATED,
  BOOKING_NOT_ON_INTERVIEWER_ACCOUNT,
  BOOKING_NOT_YET_LISTED,
  bookingsForTab,
  canCancelBooking,
  canDeleteBooking,
  canRescheduleBooking,
  cancelMyBooking,
  deleteMyBooking,
  getMyBooking,
  isActionableBookingRequest,
  isBookingId,
  listMyBookableSlots,
  rejectBooking,
  rescheduleMyBooking,
  tabForBooking,
  type BookableSlotRow,
  type InterviewerBooking,
  type InterviewerBookingTab,
} from '../services/interviewerBookings.ts'
import { acceptBookingForInterview, type AcceptedInterview } from '../services/bookingRealtime.ts'
import { markBookingNotificationsRead } from '../services/interviewerNotifications.ts'
import { loadMyInterviewBoard, type InterviewSessionRecord } from '../services/interviewSessions.ts'
import { useToast } from '../state/toast.tsx'

const tabs: InterviewerBookingTab[] = ['all', 'pending', 'upcoming', 'completed', 'cancelled']

function isBookingTab(value: string | null): value is InterviewerBookingTab {
  return (
    value === 'all' ||
    value === 'pending' ||
    value === 'upcoming' ||
    value === 'completed' ||
    value === 'cancelled'
  )
}

const emptyCopy: Record<InterviewerBookingTab, { title: string; body: string }> = {
  all: {
    title: 'No bookings yet',
    body: 'Every candidate request and session will appear here once bookings start.',
  },
  pending: {
    title: 'No pending booking requests',
    body: 'New booking requests appear here for you to accept or reject.',
  },
  upcoming: {
    title: 'No upcoming bookings',
    body: 'Confirmed interviews will show here.',
  },
  completed: {
    title: 'No completed bookings',
    body: 'Finished interviews will show here.',
  },
  cancelled: {
    title: 'No cancelled bookings',
    body: 'Rejected and cancelled bookings will show here.',
  },
}

export function BookingsPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const requestedTab = params.get('tab')
  const bookingParam = params.get('booking')
  const tab: InterviewerBookingTab = isBookingTab(requestedTab) ? requestedTab : 'pending'
  const [detailId, setDetailId] = useState<string | null>(null)
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null)
  const [rejectId, setRejectId] = useState<string | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [cancelId, setCancelId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [rescheduleFor, setRescheduleFor] = useState<InterviewerBooking | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleSlots, setRescheduleSlots] = useState<BookableSlotRow[]>([])
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  const [actingId, setActingId] = useState<string | null>(null)
  const { pushToast } = useToast()
  const state = useAsync(() => loadMyInterviewBoard(), [])

  const board = state.data
  const grouped = useMemo(() => {
    const items = board?.bookings ?? []
    return {
      all: bookingsForTab(items, 'all'),
      pending: bookingsForTab(items, 'pending'),
      upcoming: bookingsForTab(items, 'upcoming', board?.sessions),
      completed: bookingsForTab(items, 'completed'),
      cancelled: bookingsForTab(items, 'cancelled'),
    }
  }, [board])

  const rows = grouped[tab]
  const detail = board?.bookings.find((item) => item.id === detailId)
  const sessions = board?.sessions ?? new Map<string, InterviewSessionRecord>()
  const feedbackBookingIds = board?.feedbackBookingIds ?? new Set<string>()

  const writeParams = useCallback(
    (nextTab: InterviewerBookingTab, bookingId: string | null) => {
      const next = new URLSearchParams()
      next.set('tab', nextTab)
      if (bookingId) next.set('booking', bookingId)
      setParams(next, { replace: true })
    },
    [setParams],
  )

  function openDetails(booking: InterviewerBooking) {
    const nextTab = tab === 'all' ? 'all' : (tabForBooking(booking.status) ?? tab)
    writeParams(nextTab, booking.id)
    setDetailId(booking.id)
    setDeepLinkError(null)
  }

  function closeDetails() {
    writeParams(tab, null)
    setDetailId(null)
  }

  const loadedBookings = board?.bookings ?? null

  useEffect(() => {
    if (!bookingParam) {
      setDeepLinkError(null)
      setDetailId(null)
      return
    }
    if (!isBookingId(bookingParam)) {
      setDetailId(null)
      setDeepLinkError(BOOKING_NOT_YET_LISTED)
      return
    }
    if (state.status === 'loading' && !loadedBookings) return
    if (state.status === 'error' && !loadedBookings) {
      setDetailId(null)
      setDeepLinkError('Unable to load this booking.')
      return
    }
    if (!loadedBookings) return
    const found = loadedBookings.find((item) => item.id === bookingParam)
    if (found) {
      setDeepLinkError(null)
      setDetailId(found.id)
      const nextTab = tabForBooking(found.status)
      if (nextTab && nextTab !== tab) writeParams(nextTab, found.id)
      return
    }

    let cancelled = false
    setDetailId(null)
    setDeepLinkError(BOOKING_NOT_YET_LISTED)
    void getMyBooking(bookingParam)
      .then((booking) => {
        if (cancelled) return
        setDeepLinkError(null)
        setDetailId(booking.id)
        const nextTab = tabForBooking(booking.status)
        if (nextTab) writeParams(nextTab, booking.id)
        state.reload()
      })
      .catch(() => {
        if (cancelled) return
        setDeepLinkError(BOOKING_NOT_ON_INTERVIEWER_ACCOUNT)
      })
    return () => {
      cancelled = true
    }
    // Intentionally omit state.reload identity churn; reload only after a successful single-booking fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deep-link resolve against loaded board
  }, [bookingParam, state.status, loadedBookings, tab, writeParams])

  async function runAction(id: string, action: () => Promise<unknown>, successMessage: string | (() => string)) {
    setActingId(id)
    try {
      await action()
      void markBookingNotificationsRead(id).catch(() => {})
      pushToast(typeof successMessage === 'function' ? successMessage() : successMessage)
      setRejectId(null)
      setRejectReason('')
      state.reload()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not update this booking.'
      pushToast(message)
      if (message === BOOKING_ALREADY_UPDATED) state.reload()
    } finally {
      setActingId(null)
    }
  }

  async function onAccept(id: string) {
    const accepted: { result: AcceptedInterview | null } = { result: null }
    await runAction(
      id,
      async () => {
        accepted.result = await acceptBookingForInterview(id)
      },
      () => (accepted.result ? interviewConfirmedCopy(accepted.result.booking) : 'Interview confirmed'),
    )
    if (accepted.result?.lobbyOpen) navigate(accepted.result.callPath)
  }

  async function onCancelConfirm() {
    if (!cancelId) return
    const id = cancelId
    await runAction(id, () => cancelMyBooking(id), 'Booking cancelled')
    setCancelId(null)
  }

  async function onDeleteConfirm() {
    if (!deleteId) return
    const id = deleteId
    await runAction(id, () => deleteMyBooking(id), 'Booking deleted')
    setDeleteId(null)
    if (detailId === id) setDetailId(null)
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

  async function onReschedulePick(startsAtUtc: string) {
    if (!rescheduleFor) return
    const booking = rescheduleFor
    await runAction(
      booking.id,
      () => rescheduleMyBooking(booking.id, startsAtUtc, booking.displayTimezone),
      'Booking rescheduled',
    )
    setRescheduleFor(null)
  }

  async function onRejectConfirm() {
    if (!rejectId) return
    const id = rejectId
    await runAction(id, () => rejectBooking(id, rejectReason), 'Booking rejected')
  }

  return (
    <div className="space-y-6">
      <ExpertsPageHero
        title="Bookings"
        subtitle="Accept requests, join upcoming sessions, and close the loop with feedback."
      />
      <Tabs
        value={tab}
        onChange={(id) => {
          writeParams(id as InterviewerBookingTab, null)
        }}
        items={tabs.map((item) => ({
          id: item,
          label: item === 'all' ? 'All' : item[0].toUpperCase() + item.slice(1),
          count: grouped[item].length,
        }))}
      />

      {deepLinkError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{deepLinkError}</div>
      ) : null}

      {state.status === 'loading' && !board ? <Skeleton className="h-64" /> : null}
      {state.status === 'error' && !board ? <ErrorState body={state.error} onRetry={state.reload} /> : null}
      {board && rows.length === 0 ? (
        <Card className="border-dashed bg-white/70 p-2">
          <EmptyState title={emptyCopy[tab].title} body={emptyCopy[tab].body} />
        </Card>
      ) : null}

      {board && rows.length > 0 ? (
        <div className="space-y-4">
          {rows.map((booking) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              actingId={actingId}
              session={sessions.get(booking.id) ?? null}
              hasFeedback={feedbackBookingIds.has(booking.id)}
              onAccept={onAccept}
              onReject={() => {
                setRejectId(booking.id)
                setRejectReason('')
              }}
              onCancel={() => setCancelId(booking.id)}
              onDelete={() => setDeleteId(booking.id)}
              onReschedule={() => {
                const date = booking.startsAtUtc.slice(0, 10)
                setRescheduleFor(booking)
                setRescheduleDate(date)
                void loadRescheduleSlots(booking, date)
              }}
              onDetails={() => openDetails(booking)}
            />
          ))}
        </div>
      ) : null}

      <SlideOver
        title={detail && isActionableBookingRequest(detail) ? 'Booking Request' : 'Booking details'}
        open={Boolean(detail)}
        onClose={closeDetails}
      >
        {detail ? (
          <BookingDetails
            booking={detail}
            session={sessions.get(detail.id) ?? null}
            hasFeedback={feedbackBookingIds.has(detail.id)}
            actingId={actingId}
            onConfirm={() => void onAccept(detail.id)}
            onReject={() => {
              setRejectId(detail.id)
              setRejectReason('')
            }}
            onReschedule={() => {
              const date = detail.startsAtUtc.slice(0, 10)
              setRescheduleFor(detail)
              setRescheduleDate(date)
              closeDetails()
              void loadRescheduleSlots(detail, date)
            }}
            onCancel={() => {
              setCancelId(detail.id)
              closeDetails()
            }}
            onDelete={() => {
              setDeleteId(detail.id)
              closeDetails()
            }}
          />
        ) : null}
      </SlideOver>

      <SlideOver
        title="Reject Booking"
        open={Boolean(rejectId)}
        onClose={() => {
          if (actingId) return
          setRejectId(null)
          setRejectReason('')
        }}
      >
        <p className="text-sm text-slate-600">This will reject the request. Refunds are not processed in this step.</p>
        <div className="mt-4">
          <FieldLabel htmlFor="reject-reason">Reason (optional)</FieldLabel>
          <TextArea
            id="reject-reason"
            value={rejectReason}
            onChange={(event) => setRejectReason(event.target.value)}
            placeholder="Let the candidate know why you cannot take this session."
          />
        </div>
        <Button className="mt-6" fullWidth onClick={() => void onRejectConfirm()} disabled={Boolean(actingId)}>
          {actingId ? 'Rejecting…' : 'Reject Booking'}
        </Button>
      </SlideOver>

      <SlideOver
        title="Cancel booking"
        open={Boolean(cancelId)}
        onClose={() => {
          if (actingId) return
          setCancelId(null)
        }}
      >
        <p className="text-sm text-slate-600">
          This cancels the booking. Refunds and payouts are not processed here.
        </p>
        <Button className="mt-6" fullWidth variant="danger" onClick={() => void onCancelConfirm()} disabled={Boolean(actingId)}>
          {actingId ? 'Cancelling…' : 'Cancel booking'}
        </Button>
      </SlideOver>

      <SlideOver
        title="Delete booking"
        open={Boolean(deleteId)}
        onClose={() => {
          if (actingId) return
          setDeleteId(null)
        }}
      >
        <p className="text-sm text-slate-600">
          This removes the closed booking from your Bookings, Home, and Dashboard lists.
        </p>
        <Button className="mt-6" fullWidth variant="danger" onClick={() => void onDeleteConfirm()} disabled={Boolean(actingId)}>
          {actingId ? 'Deleting…' : 'Delete booking'}
        </Button>
      </SlideOver>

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
        <div className="mt-4">
          <FieldLabel htmlFor="reschedule-date">Date</FieldLabel>
          <TextInput
            id="reschedule-date"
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

function CandidateSummary({ candidate }: { candidate: InterviewerBooking['candidate'] }) {
  const roleLine = targetRoleLabel(candidate.targetRole)
  const skillsLine = interviewSkillsLabel(candidate.skills)
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span
        aria-hidden="true"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy-900 text-sm font-semibold text-white"
      >
        {initials(candidate.name) || 'C'}
      </span>
      <div className="min-w-0">
        <p className="text-base font-semibold leading-snug text-navy-950 sm:text-lg">{candidate.name}</p>
        {roleLine ? <p className="mt-0.5 text-sm text-slate-500">{roleLine}</p> : null}
        {skillsLine ? <p className="mt-0.5 text-sm text-slate-500">{skillsLine}</p> : null}
      </div>
    </div>
  )
}

function MetaItem({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof CalendarDays
  label: string
  value: string
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-coral-700 ring-1 ring-navy-950/6">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
        <p className="mt-0.5 break-words text-sm font-semibold leading-snug text-navy-950">{value}</p>
      </div>
    </div>
  )
}

function BookingCard({
  booking,
  actingId,
  session,
  hasFeedback,
  onAccept,
  onReject,
  onCancel,
  onDelete,
  onReschedule,
  onDetails,
}: {
  booking: InterviewerBooking
  actingId: string | null
  session: InterviewSessionRecord | null
  hasFeedback: boolean
  onAccept: (id: string) => void
  onReject: () => void
  onCancel: () => void
  onDelete: () => void
  onReschedule: () => void
  onDetails: () => void
}) {
  const pending = isActionableBookingRequest(booking)
  const addedService = addedBookingServiceName(booking.serviceId, booking.serviceName)
  return (
    <Card
      className={`overflow-hidden p-0 ${pending ? 'border-l-4 border-l-coral-500' : ''}`}
    >
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <CandidateSummary candidate={booking.candidate} />
          <div className="shrink-0">
            <LiveBookingStatusBadge status={booking.status} />
          </div>
        </div>

        <div className="rounded-2xl bg-paper/80 px-4 py-4 ring-1 ring-navy-950/6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <MetaItem
              icon={CalendarDays}
              label="Date"
              value={formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}
            />
            <MetaItem
              icon={Clock3}
              label="Time"
              value={formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}
            />
            <MetaItem icon={Timer} label="Duration" value={`${booking.durationMin} minutes`} />
            {addedService ? <MetaItem icon={Briefcase} label="Service" value={addedService} /> : null}
            <MetaItem icon={Layers} label="Type" value={booking.interviewType} />
            <MetaItem icon={Globe2} label="Timezone" value={timezoneLabel(booking.displayTimezone)} />
          </div>
        </div>

        <BookingActions
          booking={booking}
          actingId={actingId}
          onAccept={onAccept}
          onReject={onReject}
          onCancel={onCancel}
          onDelete={onDelete}
          onReschedule={onReschedule}
          onDetails={onDetails}
          session={session}
          hasFeedback={hasFeedback}
        />
      </div>
    </Card>
  )
}

function BookingDetails({
  booking,
  session,
  hasFeedback,
  actingId,
  onConfirm,
  onReject,
  onReschedule,
  onCancel,
  onDelete,
}: {
  booking: InterviewerBooking
  session: InterviewSessionRecord | null
  hasFeedback: boolean
  actingId: string | null
  onConfirm: () => void
  onReject: () => void
  onReschedule: () => void
  onCancel: () => void
  onDelete: () => void
}) {
  const actionable = isActionableBookingRequest(booking)
  const busy = actingId === booking.id
  const locked = actingId !== null
  const canReschedule = canRescheduleBooking(booking)
  const canCancel = canCancelBooking(booking)
  const canDelete = canDeleteBooking(booking)
  const fee = formatINR(Math.trunc(booking.sessionFeePaise / 100))
  const addedService = addedBookingServiceName(booking.serviceId, booking.serviceName)
  return (
    <div className="space-y-4 text-sm">
      <div className="rounded-2xl border border-navy-950/8 bg-paper/70 p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</p>
          <LiveBookingStatusBadge status={booking.status} />
        </div>
        {booking.status === 'pending_payment' ? (
          <p className="mt-2 text-slate-600">
            Waiting for the candidate’s payment. You can accept or reject this request after payment is captured.
          </p>
        ) : !actionable ? (
          <p className="mt-2 text-slate-600">
            This request is no longer waiting for confirmation. The current status is shown above.
          </p>
        ) : (
          <p className="mt-2 text-slate-600">Review the candidate and schedule, then confirm or reject this request.</p>
        )}
      </div>

      <div className="rounded-2xl border border-navy-950/8 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Candidate</p>
        <div className="mt-3">
          <CandidateSummary candidate={booking.candidate} />
        </div>
        <Link
          to={`/interviewer/candidates/${booking.candidate.candidateProfileId}`}
          className="mt-3 inline-block text-sm font-medium text-coral-700 hover:text-coral-800"
        >
          View interview history with this candidate
        </Link>
      </div>

      <div className="rounded-2xl border border-navy-950/8 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {addedService ? 'Service' : 'Interview'}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {addedService ? (
            <div>
              <dt className="text-xs text-slate-500">Service</dt>
              <dd className="mt-0.5 font-medium text-navy-950">{addedService}</dd>
            </div>
          ) : null}
          <div>
            <dt className="text-xs text-slate-500">Interview type</dt>
            <dd className="mt-0.5 font-medium text-navy-950">{booking.interviewType}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Duration</dt>
            <dd className="mt-0.5 font-medium text-navy-950">{booking.durationMin} minutes</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Fee</dt>
            <dd className="mt-0.5 font-medium text-navy-950">{fee}</dd>
          </div>
        </dl>
      </div>

      <div className="rounded-2xl border border-navy-950/8 bg-white p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Schedule</p>
        <dl className="mt-3 space-y-2">
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Date</dt>
            <dd className="font-medium text-navy-950">
              {formatDateLongInZone(booking.startsAtUtc, booking.displayTimezone)}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Time</dt>
            <dd className="max-w-sm text-right font-medium text-navy-950">
              {formatInstantInTwoZones(
                booking.startsAtUtc,
                booking.interviewerTimezone,
                booking.displayTimezone,
                'time',
              )}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Candidate timezone</dt>
            <dd className="font-medium text-navy-950">{timezoneLabel(booking.displayTimezone)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-slate-500">Your timezone</dt>
            <dd className="font-medium text-navy-950">{timezoneLabel(booking.interviewerTimezone)}</dd>
          </div>
        </dl>
      </div>

      {booking.status === 'rejected' && booking.rejectionReason ? (
        <p>
          <span className="text-slate-500">Rejection reason</span>
          <br />
          <span className="font-medium text-navy-950">{booking.rejectionReason}</span>
        </p>
      ) : null}

      {actionable ? (
        <div className="flex flex-col gap-2 pt-1">
          <Button fullWidth onClick={onConfirm} disabled={locked}>
            {busy ? 'Confirming…' : 'Confirm Booking'}
          </Button>
          <Button fullWidth variant="outline" onClick={onReject} disabled={locked}>
            Reject Booking
          </Button>
          {canReschedule ? (
            <Button fullWidth variant="ghost" onClick={onReschedule} disabled={locked}>
              Reschedule
            </Button>
          ) : null}
          {canCancel ? (
            <Button fullWidth variant="ghost" onClick={onCancel} disabled={locked}>
              Cancel booking
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-2 pt-1">
          <JoinInterviewControls booking={booking} session={session} size="md" />
          {canReschedule ? (
            <Button fullWidth variant="outline" onClick={onReschedule} disabled={locked}>
              Reschedule
            </Button>
          ) : null}
          {canCancel ? (
            <Button fullWidth variant="ghost" onClick={onCancel} disabled={locked}>
              Cancel booking
            </Button>
          ) : null}
          {canDelete ? (
            <Button fullWidth variant="ghost" onClick={onDelete} disabled={locked}>
              Delete booking
            </Button>
          ) : null}
          <FeedbackAction booking={booking} hasFeedback={hasFeedback} size="md" />
        </div>
      )}
    </div>
  )
}

function BookingActions({
  booking,
  actingId,
  session,
  hasFeedback,
  onAccept,
  onReject,
  onCancel,
  onDelete,
  onReschedule,
  onDetails,
}: {
  booking: InterviewerBooking
  actingId: string | null
  session: InterviewSessionRecord | null
  hasFeedback: boolean
  onAccept: (id: string) => void
  onReject: () => void
  onCancel: () => void
  onDelete: () => void
  onReschedule: () => void
  onDetails: () => void
}) {
  const busy = actingId === booking.id
  const locked = actingId !== null
  const pending = isActionableBookingRequest(booking)
  const showReschedule = canRescheduleBooking(booking)
  const showCancel = canCancelBooking(booking)
  const showDelete = canDeleteBooking(booking)

  return (
    <div className="flex flex-col gap-3 border-t border-navy-950/8 pt-4">
      {pending ? (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button
            size="sm"
            className="w-full sm:w-auto sm:min-w-28"
            onClick={() => onAccept(booking.id)}
            disabled={locked}
          >
            {busy ? 'Confirming…' : 'Confirm'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="w-full sm:w-auto sm:min-w-28"
            onClick={onReject}
            disabled={locked}
          >
            Reject
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="col-span-2 w-full sm:col-auto sm:w-auto sm:min-w-28"
            onClick={onDetails}
            disabled={locked}
          >
            Details
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <JoinInterviewControls booking={booking} session={session} showWaiting={false} />
          <Button size="sm" variant="outline" className="w-full sm:w-auto" onClick={onDetails} disabled={locked}>
            Details
          </Button>
          {showDelete ? (
            <Button size="sm" variant="ghost" className="w-full sm:w-auto" onClick={onDelete} disabled={locked}>
              Delete
            </Button>
          ) : null}
          <FeedbackAction booking={booking} hasFeedback={hasFeedback} disabled={locked} />
        </div>
      )}

      {showReschedule || showCancel ? (
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
          {showReschedule ? (
            <Button size="sm" variant="ghost" onClick={onReschedule} disabled={locked}>
              Reschedule
            </Button>
          ) : null}
          {showCancel ? (
            <Button size="sm" variant="ghost" onClick={onCancel} disabled={locked}>
              Cancel
            </Button>
          ) : null}
        </div>
      ) : null}

      {pending ? (
        <div className="flex flex-wrap">
          <FeedbackAction booking={booking} hasFeedback={hasFeedback} disabled={locked} />
        </div>
      ) : null}
    </div>
  )
}
