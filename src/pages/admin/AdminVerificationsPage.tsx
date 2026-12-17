import { useMemo, useState } from 'react'
import { AdminPager } from '../../components/admin/AdminPager.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { VerificationBadge } from '../../components/ui/StatusBadge.tsx'
import { SlideOver, Tabs } from '../../components/ui/dashboard.tsx'
import { Badge, Card, ErrorState, FieldLabel, PageHeader, Skeleton, TextArea, TextInput } from '../../components/ui/primitives.tsx'
import { formatReviewDate } from '../../lib/dates.ts'
import { cn } from '../../lib/cn.ts'
import { formatINR, initials } from '../../lib/format.ts'
import { useAsync } from '../../lib/useAsync.ts'
import {
  listAdminVerifications,
  updateAdminVerification,
  type AdminVerificationRow,
  type AdminVerificationStatus,
} from '../../services/adminOperations.ts'
import { useToast } from '../../state/toast.tsx'
import type { VerificationStatus } from '../../types.ts'

const FILTERS: Array<{ id: 'all' | AdminVerificationStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'verified', label: 'Verified' },
  { id: 'rejected', label: 'Rejected' },
]

type InterviewerGroup = {
  interviewerProfileId: string
  profile: AdminVerificationRow
  checks: AdminVerificationRow[]
}

function Chip({ children }: { children: string }) {
  return <Badge tone="slate">{children}</Badge>
}

function filledText(value: string | null | undefined) {
  const text = value?.trim() ?? ''
  if (!text || text === 'Pending' || text === 'Deleted') return null
  return text
}

function experienceLabel(years: number | null) {
  if (years === null || years <= 0) return null
  return `${years} ${years === 1 ? 'year' : 'years'}`
}

function Fact({ label, value, missing = 'Not added' }: { label: string; value: string | null; missing?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className={cn('mt-1 text-sm', value ? 'font-medium text-navy-950' : 'text-slate-500')}>{value ?? missing}</p>
    </div>
  )
}

function ChipGroup({ label, items, empty }: { label: string; items: string[]; empty: string }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {items.length ? items.map((item) => <Chip key={item}>{item}</Chip>) : <p className="text-sm text-slate-500">{empty}</p>}
      </div>
    </div>
  )
}

function InterviewerProfilePanel({
  row,
  hasDocument,
}: {
  row: AdminVerificationRow
  hasDocument: boolean
}) {
  const role = filledText(row.currentRole)
  const company = filledText(row.company)
  const headline = filledText(row.headline)
  const experience = experienceLabel(row.experienceYears)
  const subtitle = [headline, role && role !== headline ? role : null, experience].filter(Boolean).join(' · ')

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-navy-950 text-sm font-semibold text-white"
        >
          {initials(row.interviewerName)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-navy-950">{row.interviewerName}</h2>
            <Badge tone={row.isListed ? 'green' : 'amber'}>{row.isListed ? 'Listed for candidates' : 'Not listed'}</Badge>
            <Badge tone={hasDocument ? 'blue' : 'slate'}>{hasDocument ? 'ID document uploaded' : 'No ID document'}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">{subtitle || 'Headline and role are not added yet'}</p>
        </div>
      </div>

      <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
        <Fact label="Current role" value={role} />
        <Fact label="Company" value={company} />
        <Fact label="Years of experience" value={experience} />
        <Fact label="Timezone" value={filledText(row.timezone)} />
        <Fact label="Languages" value={row.languages.length ? row.languages.join(', ') : null} />
        <Fact label="WhatsApp" value={filledText(row.whatsappPhone)} />
      </div>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Bio / summary</p>
        {filledText(row.bio) ? (
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{row.bio?.trim()}</p>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No bio yet</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <ChipGroup label="Skills" items={row.skills} empty="No skills yet" />
        <ChipGroup label="Target roles" items={row.targetRoles} empty="No target roles yet" />
        <ChipGroup label="Candidate levels" items={row.candidateLevels} empty="No candidate levels yet" />
      </div>

      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Services offered</p>
        {row.services.length ? (
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {row.services.map((service) => (
              <li
                key={`${service.name}-${service.interviewType}-${service.durationMin}`}
                className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-navy-950">{service.name}</p>
                  <Badge tone={service.isActive ? 'green' : 'slate'}>{service.isActive ? 'Active' : 'Inactive'}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {service.interviewType} · {service.durationMin} min
                  {service.pricePaise !== null ? ` · ${formatINR(service.pricePaise / 100)}` : ''}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No services yet. Candidates cannot book this interviewer until a service is active.</p>
        )}
      </div>
    </div>
  )
}

function groupByInterviewer(items: AdminVerificationRow[]): InterviewerGroup[] {
  const map = new Map<string, InterviewerGroup>()
  for (const row of items) {
    const existing = map.get(row.interviewerProfileId)
    if (existing) {
      existing.checks.push(row)
      continue
    }
    map.set(row.interviewerProfileId, {
      interviewerProfileId: row.interviewerProfileId,
      profile: row,
      checks: [row],
    })
  }
  return [...map.values()]
}

export function AdminVerificationsPage() {
  const { pushToast } = useToast()
  const [status, setStatus] = useState<'all' | AdminVerificationStatus>('pending')
  const [search, setSearch] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [actingId, setActingId] = useState<string | null>(null)
  const [notesFor, setNotesFor] = useState<{ id: string; next: AdminVerificationStatus } | null>(null)
  const [notes, setNotes] = useState('')
  const state = useAsync(() => listAdminVerifications({ status, search: appliedSearch, page }), [
    status,
    appliedSearch,
    page,
  ])

  const groups = useMemo(
    () => (state.status === 'success' ? groupByInterviewer(state.data.items) : []),
    [state],
  )

  async function applyStatus(id: string, next: AdminVerificationStatus, note?: string) {
    setActingId(id)
    try {
      await updateAdminVerification(id, next, note)
      pushToast(next === 'verified' ? 'Verification approved' : next === 'rejected' ? 'Verification rejected' : 'Marked pending')
      setNotesFor(null)
      setNotes('')
      state.reload()
    } catch (caught) {
      pushToast(caught instanceof Error ? caught.message : 'Could not update verification.')
    } finally {
      setActingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Interviewer verification"
        subtitle="Review each interviewer’s profile, then approve or reject identity and employment."
      />
      <Tabs
        items={FILTERS}
        value={status}
        onChange={(id) => {
          setStatus(id as typeof status)
          setPage(1)
        }}
      />
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          setAppliedSearch(search)
          setPage(1)
        }}
      >
        <TextInput
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search interviewer name"
        />
        <Button type="submit">Search</Button>
      </form>

      {state.status === 'loading' ? <Skeleton className="h-64" /> : null}
      {state.status === 'error' ? <ErrorState body={state.error} onRetry={state.reload} /> : null}
      {state.status === 'success' && groups.length === 0 ? (
        <p className="text-sm text-slate-500">No verification records in this view.</p>
      ) : null}

      {groups.map((group) => (
        <Card key={group.interviewerProfileId} className="overflow-hidden p-0">
          <div className="border-b border-slate-100 bg-slate-50/80 px-5 py-4 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Interviewer profile</p>
            <div className="mt-4">
              <InterviewerProfilePanel
                row={group.profile}
                hasDocument={group.checks.some((check) => check.hasDocument)}
              />
            </div>
          </div>

          <div className="space-y-3 px-5 py-4 sm:px-6">
            <p className="text-sm font-semibold text-navy-950">Verification checks</p>
            {group.checks.map((row) => (
              <div
                key={row.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium capitalize text-navy-950">{row.kind}</p>
                    <VerificationBadge status={row.status as VerificationStatus} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    ID document: {row.hasDocument ? 'Uploaded' : 'Not uploaded'}
                    {row.reviewedAt ? ` · Reviewed ${formatReviewDate(row.reviewedAt)}` : ''}
                  </p>
                  {row.notes ? <p className="mt-1 text-sm text-slate-600">{row.notes}</p> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {row.status !== 'verified' ? (
                    <Button size="sm" disabled={actingId !== null} onClick={() => void applyStatus(row.id, 'verified')}>
                      Approve
                    </Button>
                  ) : null}
                  {row.status !== 'rejected' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={actingId !== null}
                      onClick={() => {
                        setNotesFor({ id: row.id, next: 'rejected' })
                        setNotes(row.notes ?? '')
                      }}
                    >
                      Reject
                    </Button>
                  ) : null}
                  {row.status !== 'pending' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={actingId !== null}
                      onClick={() => {
                        setNotesFor({ id: row.id, next: 'pending' })
                        setNotes(row.notes ?? '')
                      }}
                    >
                      Request changes
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}

      {state.status === 'success' && state.data.items.length > 0 ? (
        <AdminPager page={page} pageSize={state.data.pageSize} total={state.data.total} onPage={setPage} />
      ) : null}

      <SlideOver
        title={notesFor?.next === 'rejected' ? 'Reject verification' : 'Request changes'}
        open={Boolean(notesFor)}
        onClose={() => {
          if (actingId) return
          setNotesFor(null)
        }}
      >
        <p className="text-sm text-slate-600">Notes are stored on the verification record. This does not change the user’s role.</p>
        <div className="mt-4">
          <FieldLabel htmlFor="verification-notes">Notes (optional)</FieldLabel>
          <TextArea id="verification-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </div>
        <Button
          className="mt-6"
          fullWidth
          disabled={!notesFor || actingId !== null}
          onClick={() => {
            if (!notesFor) return
            void applyStatus(notesFor.id, notesFor.next, notes)
          }}
        >
          {actingId ? 'Saving…' : 'Save'}
        </Button>
      </SlideOver>
    </div>
  )
}
