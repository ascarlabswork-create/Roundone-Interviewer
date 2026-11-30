import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { InterviewScheduleCard } from '../components/calendar/InterviewScheduleCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { SlideOver } from '../components/ui/dashboard.tsx'
import {
  Card,
  ErrorState,
  FieldLabel,
  SelectInput,
  Skeleton,
  TextInput,
} from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import { INTERVIEW_TYPES } from '../data/catalogs.ts'
import { DetectedTimezoneNote } from '../components/ui/TimezoneSelect.tsx'
import type { InterviewType } from '../data/catalogs.ts'
import { cn } from '../lib/cn.ts'
import {
  formatClock,
  formatDateLong,
  nextDateWithWeekday,
  timezoneLabel,
} from '../lib/dates.ts'
import { generateBookableSlots, isDateWithinRange } from '../lib/slots.ts'
import type { ScheduleDraft } from '../lib/interviewSchedule.ts'
import { useAsync } from '../lib/useAsync.ts'
import {
  createAvailability,
  createBlockedTime,
  createCustomSlot,
  deleteAvailability,
  deleteBlockedTime,
  deleteCustomSlot,
  loadMyAvailabilityBoard,
  describeAvailableRange,
  updateMyAvailableRange,
  type AvailabilityBoard,
} from '../services/interviewerAvailability.ts'
import { getMyBookings, type InterviewerBooking } from '../services/interviewerBookings.ts'
import { getMyServices } from '../services/interviewerServices.ts'
import { useToast } from '../state/toast.tsx'
import type { AvailabilitySchedule, Booking } from '../types.ts'

function CalendarCollapsible({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)

  return (
    <Card className="overflow-hidden p-0">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 sm:px-5"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy-950">{title}</p>
          {description ? <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">{description}</p> : null}
        </div>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-slate-500 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open ? <div className="border-t border-slate-100 px-4 py-4 sm:px-5 sm:py-5">{children}</div> : null}
    </Card>
  )
}

export function CalendarPage() {
  const boardState = useAsync(() => loadMyAvailabilityBoard(), [])
  const bookingsState = useAsync(() => getMyBookings(), [])
  const servicesState = useAsync(() => getMyServices(), [])
  const { pushToast } = useToast()
  const [board, setBoard] = useState<AvailabilityBoard | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewDate, setPreviewDate] = useState(nextDateWithWeekday(6))
  const [previewServiceId, setPreviewServiceId] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (boardState.status === 'success') setBoard(boardState.data)
  }, [boardState.status, boardState.data])

  const bookings = bookingsState.status === 'success' ? toSlotBookings(bookingsState.data) : []
  const services =
    servicesState.status === 'success'
      ? servicesState.data
          .filter((item) => item.is_active)
          .map((item) => ({ id: item.id, name: item.name, durationMin: item.duration_min }))
      : []
  const previewService = services.find((item) => item.id === previewServiceId) ?? services[0]
  const liveSchedule = board ? toSchedule(board, previewService?.durationMin ?? 60) : null
  const previewSlots = liveSchedule
    ? generateBookableSlots({
        schedule: liveSchedule,
        bookings,
        date: previewDate,
        durationMin: previewService?.durationMin ?? 60,
        serviceId: previewService?.id,
      })
    : []

  async function refreshBoard() {
    const next = await loadMyAvailabilityBoard()
    setBoard(next)
  }

  async function runMutation(action: () => Promise<unknown>, successMessage = 'Saved successfully') {
    setErrors([])
    setSaving(true)
    try {
      await action()
      await refreshBoard()
      pushToast(successMessage)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not save availability.'
      setErrors([message])
      pushToast(message)
    } finally {
      setSaving(false)
    }
  }

  async function onSaveSchedule(draft: ScheduleDraft) {
    if (!board) return
    await runMutation(async () => {
      await updateMyAvailableRange({
        availableFrom: draft.from || null,
        availableUntil: draft.until || null,
      })
      for (const row of board.availability) {
        await deleteAvailability(row.id)
      }
      for (const [weekday, day] of draft.days.entries()) {
        if (!day.enabled) continue
        for (const window of day.windows) {
          await createAvailability({
            weekday: weekday as 0 | 1 | 2 | 3 | 4 | 5 | 6,
            startTime: window.startTime,
            endTime: window.endTime,
          })
        }
      }
    }, 'Interview schedule saved')
  }

  async function onSaveDateCustom(date: string, windows: Array<{ startTime: string; endTime: string }>) {
    if (!board) return
    try {
      const existing = board.customSlots.filter((slot) => slot.on_date === date)
      for (const slot of existing) {
        await deleteCustomSlot(slot.id)
      }
      for (const window of windows) {
        await createCustomSlot({
          onDate: date,
          startTime: window.startTime,
          endTime: window.endTime,
        })
      }
      await refreshBoard()
      pushToast('Custom hours saved for that date')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not save custom hours.'
      pushToast(message)
      throw caught instanceof Error ? caught : new Error(message)
    }
  }

  async function onResetDateCustom(date: string) {
    if (!board) return
    try {
      const existing = board.customSlots.filter((slot) => slot.on_date === date)
      for (const slot of existing) {
        await deleteCustomSlot(slot.id)
      }
      await refreshBoard()
      pushToast('Custom hours cleared for that date')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not reset this date.'
      pushToast(message)
      throw caught instanceof Error ? caught : new Error(message)
    }
  }

  async function onBlockDate(date: string) {
    try {
      // Always read latest board — range may have just been auto-saved before this call.
      const latest = await loadMyAvailabilityBoard()
      setBoard(latest)
      if (
        !isDateWithinRange(date, latest.availableFrom, latest.availableUntil)
      ) {
        throw new Error(
          `Save a date range that includes this day first (${describeAvailableRange(latest)}).`,
        )
      }
      // Replace any partial blocks and clear custom hours so the day is fully closed.
      const existingBlocks = latest.blockedTimes.filter((item) => item.on_date === date)
      for (const item of existingBlocks) {
        await deleteBlockedTime(item.id)
      }
      const existingCustom = latest.customSlots.filter((slot) => slot.on_date === date)
      for (const slot of existingCustom) {
        await deleteCustomSlot(slot.id)
      }
      await createBlockedTime({
        onDate: date,
        allDay: true,
        reason: 'Day off',
      })
      await refreshBoard()
      pushToast('Day marked unavailable — your date range is unchanged')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not mark this day unavailable.'
      pushToast(message)
      throw caught instanceof Error ? caught : new Error(message)
    }
  }

  async function onUnblockDate(date: string) {
    try {
      const latest = await loadMyAvailabilityBoard()
      setBoard(latest)
      const existingBlocks = latest.blockedTimes.filter((item) => item.on_date === date)
      for (const item of existingBlocks) {
        await deleteBlockedTime(item.id)
      }
      await refreshBoard()
      pushToast('Day is available again — your date range is unchanged')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Could not make this day available.'
      pushToast(message)
      throw caught instanceof Error ? caught : new Error(message)
    }
  }

  return (
    <div className="space-y-6">
      <ExpertsPageHero
        title="Availability"
        subtitle="Set when candidates can book your interview sessions."
        actions={
          <Button size="sm" variant="inverse" onClick={() => setPreviewOpen(true)}>
            Preview Candidate View
          </Button>
        }
      />

      {boardState.status === 'loading' && !board ? <Skeleton className="h-64" /> : null}
      {boardState.status === 'error' ? <ErrorState body={boardState.error} onRetry={boardState.reload} /> : null}

      {errors.length ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errors.map((error) => (
            <p key={error}>{error}</p>
          ))}
        </div>
      ) : null}

      {board ? (
        <>
          <InterviewScheduleCard
            board={board}
            saving={saving}
            onSave={onSaveSchedule}
            onSaveDateCustom={onSaveDateCustom}
            onResetDateCustom={onResetDateCustom}
            onBlockDate={onBlockDate}
            onUnblockDate={onUnblockDate}
          />

          <CalendarCollapsible
            title="Timezone"
            description={`Stored in ${timezoneLabel(board.timezone)} — expand to review scheduling timezone.`}
          >
            <p className="text-sm text-slate-500">
              Hours are stored in your detected timezone ({timezoneLabel(board.timezone)}). Candidates book in their
              own zone; each session shows both times so they line up.
            </p>
            <div className="mt-4 max-w-md">
              <DetectedTimezoneNote timezone={board.timezone} />
            </div>
          </CalendarCollapsible>

          <CalendarCollapsible
            title="Preview what candidates will see"
            description="Check candidate-visible slots for a date and service."
          >
            <p className="text-sm text-slate-500">
              Preview from your live availability, blocked times, and current bookings. Candidate-visible slots are
              generated at booking time. This preview is not stored.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="inline-preview-date">Date</FieldLabel>
                <TextInput
                  id="inline-preview-date"
                  type="date"
                  value={previewDate}
                  onChange={(event) => setPreviewDate(event.target.value)}
                />
              </div>
              <div>
                <FieldLabel htmlFor="inline-preview-service">Service</FieldLabel>
                <SelectInput
                  id="inline-preview-service"
                  value={previewService?.id ?? ''}
                  onChange={(event) => setPreviewServiceId(event.target.value)}
                >
                  {services.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name} · {service.durationMin} min
                    </option>
                  ))}
                </SelectInput>
              </div>
            </div>
            <p className="mt-4 text-sm font-semibold text-navy-950">
              {previewDate ? formatDateLong(combineIso(previewDate)) : 'Select a date'}
            </p>
            {previewSlots.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No candidate-visible slots on this date.</p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {previewSlots.map((slot) => (
                  <li key={slot.id} className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-900">
                    {formatClock(slot.startTime)}
                  </li>
                ))}
              </ul>
            )}
          </CalendarCollapsible>
        </>
      ) : null}

      <SlideOver title="Preview what candidates will see" open={previewOpen} onClose={() => setPreviewOpen(false)}>
        <p className="text-sm text-slate-600">
          Local preview only. Candidate booking will use generated slots from the database RPC later.
        </p>
        <div className="mt-4 grid gap-3">
          <div>
            <FieldLabel htmlFor="preview-date">Date</FieldLabel>
            <TextInput id="preview-date" type="date" value={previewDate} onChange={(event) => setPreviewDate(event.target.value)} />
          </div>
          <div>
            <FieldLabel htmlFor="preview-service">Service duration</FieldLabel>
            <SelectInput
              id="preview-service"
              value={previewService?.id ?? ''}
              onChange={(event) => setPreviewServiceId(event.target.value)}
            >
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} · {service.durationMin} min
                </option>
              ))}
            </SelectInput>
          </div>
        </div>
        <div className="mt-5">
          <p className="text-sm font-semibold text-navy-950">
            {previewDate ? formatDateLong(combineIso(previewDate)) : 'Select a date'}
          </p>
          {previewSlots.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No candidate-visible slots on this date.</p>
          ) : null}
          <ul className="mt-3 space-y-2">
            {previewSlots.map((slot) => (
              <li key={slot.id} className="rounded-lg bg-blue-50 px-3 py-2 text-sm font-medium text-blue-900">
                {formatClock(slot.startTime)}
              </li>
            ))}
          </ul>
        </div>
      </SlideOver>
    </div>
  )
}

function combineIso(ymd: string) {
  return `${ymd}T00:00:00`
}

function toSlotBookings(bookings: InterviewerBooking[]): Booking[] {
  return bookings
    .filter((item) => item.status === 'requested' || item.status === 'confirmed' || item.status === 'in_progress')
    .map((item) => ({
      id: item.id,
      interviewerId: item.interviewerProfileId,
      candidateId: item.candidateProfileId,
      serviceId: item.serviceId,
      serviceName: item.serviceName,
      interviewType: (INTERVIEW_TYPES as readonly string[]).includes(item.interviewType)
        ? (item.interviewType as InterviewType)
        : 'Coding',
      durationMin: item.durationMin,
      sessionFee: 0,
      platformFee: 0,
      netEarnings: 0,
      start: item.startsAtUtc,
      timezone: item.displayTimezone,
      status: 'upcoming',
      privateFeedbackStatus: 'none',
      createdAt: item.createdAt,
    }))
}

function toSchedule(board: AvailabilityBoard, defaultDurationMin: number): AvailabilitySchedule {
  return {
    settings: {
      interviewerId: board.interviewerProfileId,
      timezone: board.timezone,
      defaultDurationMin,
      bufferMin: board.bookingBufferMin,
      availableFrom: board.availableFrom,
      availableUntil: board.availableUntil,
    },
    recurring: board.availability.map((item) => ({
      id: item.id,
      interviewerId: item.interviewer_profile_id,
      dayOfWeek: item.weekday,
      startTime: item.start_time,
      endTime: item.end_time,
      timezone: board.timezone,
      isActive: true,
      serviceId: null,
    })),
    customSlots: board.customSlots.map((item) => ({
      id: item.id,
      interviewerId: item.interviewer_profile_id,
      date: item.on_date,
      startTime: item.start_time,
      endTime: item.end_time,
      timezone: board.timezone,
      serviceId: null,
    })),
    blockedTimes: board.blockedTimes.map((item) => ({
      id: item.id,
      interviewerId: item.interviewer_profile_id,
      date: item.on_date,
      startTime: item.start_time,
      endTime: item.end_time,
      allDay: item.all_day,
      reason: item.reason ?? '',
      timezone: board.timezone,
    })),
  }
}

