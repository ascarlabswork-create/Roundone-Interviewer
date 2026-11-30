import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button.tsx'
import { DataTable, TableRow, Td } from '../components/ui/DataTable.tsx'
import { FeedbackAction } from '../components/interview/FeedbackAction.tsx'
import { JoinInterviewControls, interviewConfirmedCopy } from '../components/interview/JoinInterviewControls.tsx'
import { LiveBookingStatusBadge } from '../components/ui/StatusBadge.tsx'
import { SlideOver, Tabs } from '../components/ui/dashboard.tsx'
import { Badge, Card, EmptyState, ErrorState, FieldLabel, Skeleton, TextArea, TextInput } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import {
  formatDateLongInZone,
  formatDateShortInZone,
  formatInstantInTwoZones,
  formatTimeInZone,
  timezoneLabel,
} from '../lib/dates.ts'
import { formatINR } from '../lib/format.ts'
import { useAsync } from '../lib/useAsync.ts'
import {
  BOOKING_ALREADY_UPDATED,
  BOOKING_NOT_ON_INTERVIEWER_ACCOUNT,
  BOOKING_NOT_YET_LISTED,
  bookingsForTab,
  canCancelBooking,
  canRescheduleBooking,
  cancelMyBooking,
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
  const [rescheduleFor, setRescheduleFor] = useState<InterviewerBooking | null>(null)
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleSlots, setRescheduleSlots] = useState<BookableSlotRow[]>([])
  const [rescheduleLoading, setRescheduleLoading] = useState(false)
  const [actingId, setActingId] = useState<string | null>(null)
  const { pushToast } = useToast()
  const state = useAsync(() => loadMyInterviewBoard(), [])

  const grouped = useMemo(() => {
    const items = state.status === 'success' ? state.data.bookings : []
    return {
      all: bookingsForTab(items, 'all'),
      pending: bookingsForTab(items, 'pending'),
      upcoming: bookingsForTab(items, 'upcoming'),
      completed: bookingsForTab(items, 'completed'),
      cancelled: bookingsForTab(items, 'cancelled'),
    }
  }, [state])

  const rows = grouped[tab]
  const detail = state.status === 'success' ? state.data.bookings.find((item) => item.id === detailId) : undefined
  const sessions = state.status === 'success' ? state.data.sessions : new Map<string, InterviewSessionRecord>()
  const feedbackBookingIds = state.status === 'success' ? state.data.feedbackBookingIds : new Set<string>()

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

  const loadedBookings = state.status === 'success' ? state.data.bookings : null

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
    if (state.status === 'loading') return
    if (state.status === 'error' || !loadedBookings) {
      setDetailId(null)
      setDeepLinkError('Unable to load this booking.')
      return
    }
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

      {state.status === 'loading' ? <Skeleton className="h-64" /> : null}
      {state.status === 'error' ? <ErrorState body={state.error} onRetry={state.reload} /> : null}
      {state.status === 'success' && rows.length === 0 ? (
        <Card className="border-dashed bg-white/70 p-2">
          <EmptyState title={emptyCopy[tab].title} body={emptyCopy[tab].body} />
        </Card>
      ) : null}

      {state.status === 'success' && rows.length > 0 ? (
        <>
          <DataTable
            headers={['Candidate', 'Service', 'Interview Type', 'Date', 'Time', 'Duration', 'Timezone', 'Status', '']}
          >
            {rows.map((booking) => (
              <TableRow key={booking.id}>
                <Td>
                  <CandidateSummary candidate={booking.candidate} />
                </Td>
                <Td>{booking.serviceName}</Td>
                <Td>{booking.interviewType}</Td>
                <Td>{formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}</Td>
                <Td>{formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}</Td>
                <Td>{booking.durationMin} minutes</Td>
                <Td>{timezoneLabel(booking.displayTimezone)}</Td>
                <Td>
                  <LiveBookingStatusBadge status={booking.status} />
                </Td>
                <Td>
                  <BookingActions
                    booking={booking}
                    actingId={actingId}
                    onAccept={onAccept}
                    onReject={() => {
                      setRejectId(booking.id)
                      setRejectReason('')
                    }}
                    onCancel={() => setCancelId(booking.id)}
                    onReschedule={() => {
                      const date = booking.startsAtUtc.slice(0, 10)
                      setRescheduleFor(booking)
                      setRescheduleDate(date)
                      void loadRescheduleSlots(booking, date)
                    }}
                    onDetails={() => openDetails(booking)}
                    session={sessions.get(booking.id) ?? null}
                    hasFeedback={feedbackBookingIds.has(booking.id)}
                  />
                </Td>
              </TableRow>
            ))}
          </DataTable>

          <div className="space-y-3 lg:hidden">
            {rows.map((booking) => (
              <Card key={booking.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CandidateSummary candidate={booking.candidate} />
                    <p className="mt-1 text-sm text-slate-600">{booking.serviceName}</p>
                  </div>
                  <LiveBookingStatusBadge status={booking.status} />
                </div>
                <p className="mt-3 text-sm text-slate-600">
                  {formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)} ·{' '}
                  {formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)} · {booking.durationMin} minutes ·{' '}
                  {timezoneLabel(booking.displayTimezone)}
                </p>
                <div className="mt-4">
                  <BookingActions
                    booking={booking}
                    stacked
                    actingId={actingId}
                    onAccept={onAccept}
                    onReject={() => {
                      setRejectId(booking.id)
                      setRejectReason('')
                    }}
                    onCancel={() => setCancelId(booking.id)}
                    onReschedule={() => {
                      const date = booking.startsAtUtc.slice(0, 10)
                      setRescheduleFor(booking)
                      setRescheduleDate(date)
                      void loadRescheduleSlots(booking, date)
                    }}
                    onDetails={() => openDetails(booking)}
                    session={sessions.get(booking.id) ?? null}
                    hasFeedback={feedbackBookingIds.has(booking.id)}
                  />
                </div>
              </Card>
            ))}
          </div>
        </>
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
  const roleLine = [candidate.targetRole, candidate.candidateLevel].filter(Boolean).join(' · ')
  return (
    <div>
      <p className="font-medium text-navy-950">{candidate.name}</p>
      {roleLine ? <p className="text-xs text-slate-500">{roleLine}</p> : null}
      {candidate.skills.length > 0 ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {candidate.skills.map((skill) => (
            <span key={skill} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
              {skill}
            </span>
          ))}
        </div>
      ) : null}
    </div>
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
}: {
  booking: InterviewerBooking
  session: InterviewSessionRecord | null
  hasFeedback: boolean
  actingId: string | null
  onConfirm: () => void
  onReject: () => void
  onReschedule: () => void
  onCancel: () => void
}) {
  const actionable = isActionableBookingRequest(booking)
  const busy = actingId === booking.id
  const locked = actingId !== null
  const canReschedule = canRescheduleBooking(booking)
  const canCancel = canCancelBooking(booking)
  const fee = formatINR(Math.trunc(booking.sessionFeePaise / 100))
  return (
    <div className="space-y-5 text-sm">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</p>
        <div className="mt-1">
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
        ) : null}
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Candidate summary</p>
        <p className="mt-1 font-medium text-navy-950">{booking.candidate.name}</p>
        <dl className="mt-2 space-y-1 text-slate-600">
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Target role</dt>
            <dd className="font-medium text-navy-950">{booking.candidate.targetRole || '—'}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Level</dt>
            <dd className="font-medium text-navy-950">{booking.candidate.candidateLevel || '—'}</dd>
          </div>
        </dl>
        <div className="mt-2 flex flex-wrap gap-1">
          {booking.candidate.skills.length > 0 ? (
            booking.candidate.skills.map((skill) => <Badge key={skill}>{skill}</Badge>)
          ) : (
            <span className="text-slate-500">No skills listed</span>
          )}
        </div>
        <Link
          to={`/interviewer/candidates/${booking.candidate.candidateProfileId}`}
          className="mt-3 inline-block text-sm font-medium text-coral-700 hover:text-coral-800"
        >
          View interview history with this candidate
        </Link>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Service</p>
        <dl className="mt-2 space-y-1 text-slate-600">
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Service</dt>
            <dd className="font-medium text-navy-950">{booking.serviceName}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Interview type</dt>
            <dd className="font-medium text-navy-950">{booking.interviewType}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Duration</dt>
            <dd className="font-medium text-navy-950">{booking.durationMin} minutes</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Fee</dt>
            <dd className="font-medium text-navy-950">{fee}</dd>
          </div>
        </dl>
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Schedule</p>
        <dl className="mt-2 space-y-1 text-slate-600">
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Date</dt>
            <dd className="font-medium text-navy-950">
              {formatDateLongInZone(booking.startsAtUtc, booking.displayTimezone)}
            </dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Time</dt>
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
            <dt>Candidate timezone</dt>
            <dd className="font-medium text-navy-950">{timezoneLabel(booking.displayTimezone)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt>Your timezone</dt>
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
          <FeedbackAction booking={booking} hasFeedback={hasFeedback} size="md" />
        </div>
      )}
    </div>
  )
}

function BookingActions({
  booking,
  stacked,
  actingId,
  session,
  hasFeedback,
  onAccept,
  onReject,
  onCancel,
  onReschedule,
  onDetails,
}: {
  booking: InterviewerBooking
  stacked?: boolean
  actingId: string | null
  session: InterviewSessionRecord | null
  hasFeedback: boolean
  onAccept: (id: string) => void
  onReject: () => void
  onCancel: () => void
  onReschedule: () => void
  onDetails: () => void
}) {
  const wrap = stacked ? 'flex flex-col gap-2' : 'flex flex-wrap justify-end gap-2'
  const busy = actingId === booking.id
  const locked = actingId !== null
  return (
    <div className={wrap}>
      <Button size="sm" variant="ghost" onClick={onDetails} disabled={locked}>
        Details
      </Button>
      {isActionableBookingRequest(booking) ? (
        <>
          <Button size="sm" onClick={() => onAccept(booking.id)} disabled={locked}>
            {busy ? 'Confirming…' : 'Confirm'}
          </Button>
          <Button size="sm" variant="outline" onClick={onReject} disabled={locked}>
            Reject
          </Button>
        </>
      ) : (
        <JoinInterviewControls booking={booking} session={session} showWaiting={false} />
      )}
      {canRescheduleBooking(booking) ? (
        <Button size="sm" variant="ghost" onClick={onReschedule} disabled={locked}>
          Reschedule
        </Button>
      ) : null}
      {canCancelBooking(booking) ? (
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={locked}>
          Cancel
        </Button>
      ) : null}
      <FeedbackAction booking={booking} hasFeedback={hasFeedback} disabled={locked} />
    </div>
  )
}
