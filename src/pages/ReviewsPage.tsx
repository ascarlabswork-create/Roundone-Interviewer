import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button.tsx'
import { VisibilityLabel } from '../components/ui/VisibilityLabel.tsx'
import { Tabs, SlideOver } from '../components/ui/dashboard.tsx'
import { StarRating } from '../components/ui/identity.tsx'
import { Card, EmptyState, ErrorState, Skeleton } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { REVIEW_DIMENSIONS } from '../data/catalogs.ts'
import { formatCount } from '../lib/format.ts'
import { bookingSessionName } from '../lib/bookingOffer.ts'
import { formatDateShortInZone, formatReviewDate, formatTimeInZone } from '../lib/dates.ts'
import { useAsync } from '../lib/useAsync.ts'
import { loadMyInterviewBoard } from '../services/interviewSessions.ts'
import { loadMyPublicReviewSummary, listMyPublicReviews, type PublicReviewRecord } from '../services/interviewerReviews.ts'
import type { InterviewerBooking } from '../services/interviewerBookings.ts'

type ReviewsTab = 'public' | 'candidates'

function tabFromSearch(value: string | null): ReviewsTab {
  return value === 'candidates' || value === 'candidate' || value === 'feedback' ? 'candidates' : 'public'
}

export function ReviewsPage() {
  const [params, setParams] = useSearchParams()
  const tab = tabFromSearch(params.get('tab'))
  const summary = useAsync(() => loadMyPublicReviewSummary(), [])
  const publicReviews = useAsync(() => listMyPublicReviews(), [])
  const board = useAsync(() => loadMyInterviewBoard(), [])
  const [viewing, setViewing] = useState<PublicReviewRecord | null>(null)

  const completed = useMemo(() => {
    if (board.status !== 'success') return []
    return board.data.bookings
      .filter((booking) => booking.status === 'completed')
      .slice()
      .sort((a, b) => Date.parse(b.startsAtUtc) - Date.parse(a.startsAtUtc))
  }, [board])

  const pendingCandidateReviews = useMemo(() => {
    if (board.status !== 'success') return []
    const done = board.data.feedbackBookingIds
    return completed.filter((booking) => !done.has(booking.id))
  }, [board, completed])

  const submittedCandidateReviews = useMemo(() => {
    if (board.status !== 'success') return []
    const done = board.data.feedbackBookingIds
    return completed.filter((booking) => done.has(booking.id))
  }, [board, completed])

  function setTab(next: ReviewsTab) {
    const nextParams = new URLSearchParams(params)
    if (next === 'public') nextParams.delete('tab')
    else nextParams.set('tab', 'candidates')
    setParams(nextParams, { replace: true })
  }

  return (
    <div className="space-y-6">
      <ExpertsPageHero
        title="Reviews & Reputation"
        subtitle="See public reviews you received, and review candidates after each completed interview."
      />

      <Tabs
        value={tab}
        onChange={(id) => setTab(tabFromSearch(id))}
        items={[
          {
            id: 'public',
            label: 'Public',
            count: summary.status === 'success' ? summary.data.count : undefined,
          },
          {
            id: 'candidates',
            label: 'Review candidates',
            count: board.status === 'success' ? pendingCandidateReviews.length : undefined,
          },
        ]}
      />

      {tab === 'public' ? (
        <PublicReviewsPanel
          summary={summary}
          publicReviews={publicReviews}
          viewing={viewing}
          onView={setViewing}
        />
      ) : (
        <CandidateReviewsPanel
          boardStatus={board.status}
          boardError={board.status === 'error' ? board.error : null}
          onRetry={board.reload}
          pending={pendingCandidateReviews}
          submitted={submittedCandidateReviews}
        />
      )}
    </div>
  )
}

function PublicReviewsPanel({
  summary,
  publicReviews,
  viewing,
  onView,
}: {
  summary: ReturnType<typeof useAsync<Awaited<ReturnType<typeof loadMyPublicReviewSummary>>>>
  publicReviews: ReturnType<typeof useAsync<Awaited<ReturnType<typeof listMyPublicReviews>>>>
  viewing: PublicReviewRecord | null
  onView: (review: PublicReviewRecord | null) => void
}) {
  return (
    <div className="space-y-6">
      <VisibilityLabel visibility="public" topic="Reviews you received" />
      <p className="text-sm text-slate-600">
        Only approved public candidate reviews appear here. Private performance feedback you write on candidates is
        under Review candidates.
      </p>

      {summary.status === 'loading' ? <Skeleton className="h-28" /> : null}
      {summary.status === 'error' ? <ErrorState body={summary.error} onRetry={summary.reload} /> : null}
      {summary.status === 'success' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Card className="p-5">
              <p className="text-sm text-slate-500">Overall Rating</p>
              <p className="mt-2 text-3xl font-semibold text-navy-950">
                {summary.data.averageRating ? `${summary.data.averageRating.toFixed(1)} / 5` : '—'}
              </p>
              {summary.data.averageRating ? (
                <div className="mt-2">
                  <StarRating value={Math.round(summary.data.averageRating)} size="md" />
                </div>
              ) : null}
            </Card>
            <Metric label="Public reviews" value={formatCount(summary.data.count)} />
            <Metric label="Source" value="Approved only" />
          </div>

          <Card className="p-5">
            <h2 className="font-semibold text-navy-950">Rating breakdown</h2>
            <div className="mt-4 space-y-3">
              {REVIEW_DIMENSIONS.map((item) => {
                const value = summary.data.dimensionAverages?.[item.key] ?? 0
                return (
                  <div key={item.key}>
                    <div className="flex justify-between text-sm">
                      <span>{item.label}</span>
                      <span className="font-medium text-navy-950">{value ? value.toFixed(1) : '—'}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-50">
                      <div className="h-2 rounded-full bg-navy-950" style={{ width: `${(value / 5) * 100}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </>
      ) : null}

      <div>
        <h2 className="text-lg font-semibold text-navy-950">Recent public candidate reviews</h2>
        <p className="mt-1 text-sm text-slate-500">You cannot edit a candidate’s rating, review, date, or name.</p>
      </div>

      {publicReviews.status === 'loading' ? <Skeleton className="h-48" /> : null}
      {publicReviews.status === 'error' ? (
        <ErrorState body={publicReviews.error} onRetry={publicReviews.reload} />
      ) : null}
      {publicReviews.status === 'success' && publicReviews.data.length === 0 ? (
        <EmptyState
          title="No public reviews yet"
          body="Approved candidate reviews will appear here after moderation."
        />
      ) : null}
      {publicReviews.status === 'success' && publicReviews.data.length > 0 ? (
        <div className="grid gap-4">
          {publicReviews.data.map((review) => (
            <Card key={review.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <VisibilityLabel visibility="public" topic="Candidate Review" />
                <StarRating value={review.overallRating} />
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-700">
                {review.writtenReview ? `“${review.writtenReview}”` : 'No written comments.'}
              </p>
              <p className="mt-3 text-sm text-slate-500">
                Candidate: {review.displayName}
                <span className="mx-2">·</span>
                Date: {formatReviewDate(review.createdAt)}
              </p>
              <div className="mt-4">
                <Button size="sm" variant="outline" onClick={() => onView(review)}>
                  View Review
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : null}

      <SlideOver title="Public candidate review" open={Boolean(viewing)} onClose={() => onView(null)}>
        {viewing ? (
          <div className="space-y-4">
            <VisibilityLabel visibility="public" topic="Candidate Review" />
            <StarRating value={viewing.overallRating} size="md" />
            <p className="text-sm leading-6 text-slate-700">
              {viewing.writtenReview ? `“${viewing.writtenReview}”` : 'No written comments.'}
            </p>
            <dl className="space-y-2 text-sm text-slate-600">
              <div className="flex justify-between">
                <dt>Candidate</dt>
                <dd className="font-medium text-navy-950">{viewing.displayName}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Date</dt>
                <dd>{formatReviewDate(viewing.createdAt)}</dd>
              </div>
            </dl>
            <p className="text-xs text-slate-500">Rating, review text, date, and author cannot be edited.</p>
          </div>
        ) : null}
      </SlideOver>
    </div>
  )
}

function CandidateReviewsPanel({
  boardStatus,
  boardError,
  onRetry,
  pending,
  submitted,
}: {
  boardStatus: 'loading' | 'error' | 'success'
  boardError: string | null
  onRetry: () => void
  pending: InterviewerBooking[]
  submitted: InterviewerBooking[]
}) {
  return (
    <div className="space-y-6">
      <VisibilityLabel visibility="private" topic="Candidate performance feedback" />
      <p className="text-sm text-slate-600">
        After an interview is completed, review the candidate here. Scores and summary are shared with them; internal
        notes stay private.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Metric label="Pending reviews" value={boardStatus === 'success' ? formatCount(pending.length) : '—'} />
        <Metric
          label="Submitted reviews"
          value={boardStatus === 'success' ? formatCount(submitted.length) : '—'}
        />
      </div>

      {boardStatus === 'loading' ? <Skeleton className="h-48" /> : null}
      {boardStatus === 'error' ? <ErrorState body={boardError ?? 'Could not load interviews.'} onRetry={onRetry} /> : null}

      {boardStatus === 'success' ? (
        <>
          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-navy-950">Needs your review</h2>
              <p className="mt-1 text-sm text-slate-500">
                Completed interviews waiting for your feedback on the candidate.
              </p>
            </div>
            {pending.length === 0 ? (
              <EmptyState
                title="You’re caught up"
                body="When a live interview is marked completed, it will show up here so you can review the candidate."
                action={
                  <Link to="/interviewer/bookings?tab=completed">
                    <Button variant="outline" size="sm">
                      View completed bookings
                    </Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid gap-3">
                {pending.map((booking) => (
                  <CandidateReviewCard key={booking.id} booking={booking} hasFeedback={false} />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-navy-950">Already reviewed</h2>
              <p className="mt-1 text-sm text-slate-500">Open a submission anytime to revisit what you sent.</p>
            </div>
            {submitted.length === 0 ? (
              <EmptyState title="No candidate reviews submitted yet" body="Submitted reviews will list here." />
            ) : (
              <div className="grid gap-3">
                {submitted.map((booking) => (
                  <CandidateReviewCard key={booking.id} booking={booking} hasFeedback />
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}

function CandidateReviewCard({
  booking,
  hasFeedback,
}: {
  booking: InterviewerBooking
  hasFeedback: boolean
}) {
  const roleLine = [booking.candidate.targetRole, booking.candidate.candidateLevel].filter(Boolean).join(' · ')
  return (
    <Card className="border-l-4 border-l-coral-600 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="font-medium text-navy-950">{booking.candidate.name}</p>
        {roleLine ? <p className="mt-0.5 text-sm text-slate-600">{roleLine}</p> : null}
        <p className="mt-1 text-sm text-slate-500">
          {bookingSessionName(booking)}
          <span className="mx-2">·</span>
          {formatDateShortInZone(booking.startsAtUtc, booking.displayTimezone)}{' '}
          {formatTimeInZone(booking.startsAtUtc, booking.displayTimezone)}
        </p>
        <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate-500">
          {hasFeedback ? 'Review submitted' : 'Review needed after completed interview'}
        </p>
      </div>
      <div className="mt-3 shrink-0 sm:mt-0">
        <Link to={`/interviewer/feedback/${booking.id}`}>
          <Button size="sm" variant={hasFeedback ? 'outline' : 'primary'}>
            {hasFeedback ? 'View review' : 'Review candidate'}
          </Button>
        </Link>
      </div>
    </Card>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-navy-950">{value}</p>
    </Card>
  )
}
