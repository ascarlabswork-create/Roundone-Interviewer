import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { InterviewScheduleCard } from '../components/calendar/InterviewScheduleCard.tsx'
import { Button } from '../components/ui/Button.tsx'
import { SlotBadge } from '../components/ui/StatusBadge.tsx'
import { SlideOver, Tabs } from '../components/ui/dashboard.tsx'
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
  addDays,
  formatClock,
  formatDateLong,
  minutesToTime,
  nextDateWithWeekday,
  sameDay,
  startOfWeek,
  timezoneLabel,
  toISODate,
  weekdayShort,
} from '../lib/dates.ts'
import { buildDayPeriods, generateBookableSlots, generateUpcomingSlots, isDateWithinRange } from '../lib/slots.ts'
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
import type { AvailabilitySchedule, Booking, CalendarPeriod } from '../types.ts'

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
  const [view, setView] = useState<'week' | 'month'>('week')
  const [weekOffset, setWeekOffset] = useState(0)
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
  const weekStart = addDays(startOfWeek(new Date()), weekOffset * 7)
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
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
            title="Calendar"
            description="Available, booked, and blocked periods in your timezone."
          >
            <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setWeekOffset((value) => value - 1)}>
                  Previous
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setWeekOffset(0)}>
                  This week
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setWeekOffset((value) => value + 1)}>
                  Next
                </Button>
                <Tabs
                  value={view}
                  onChange={(id) => setView(id as 'week' | 'month')}
                  items={[
                    { id: 'week', label: 'Week' },
                    { id: 'month', label: 'Month' },
                  ]}
                />
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <Legend color="bg-blue-50 text-blue-800 ring-1 ring-blue-100" label="Available" />
              <Legend color="bg-navy-950 text-white" label="Booked" />
              <Legend color="bg-slate-100 text-slate-600 ring-1 ring-slate-200" label="Blocked" />
            </div>
            {liveSchedule && view === 'week' ? (
              <WeekView days={days} schedule={liveSchedule} bookings={bookings} onSelectDate={setPreviewDate} />
            ) : null}
            {liveSchedule && view === 'month' ? (
              <MonthView schedule={liveSchedule} bookings={bookings} onSelectDate={setPreviewDate} />
            ) : null}
            </section>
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

function Legend({ color, label }: { color: string; label: string }) {
  return <span className={cn('rounded-full px-2.5 py-1 font-medium', color)}>{label}</span>
}

function WeekView({
  days,
  schedule,
  bookings,
  onSelectDate,
}: {
  days: Date[]
  schedule: AvailabilitySchedule
  bookings: Booking[]
  onSelectDate: (ymd: string) => void
}) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
        <div className="grid min-w-[860px] grid-cols-7 divide-x divide-slate-100">
          {days.map((day) => {
            const ymd = toISODate(day)
            const periods = buildDayPeriods({
              schedule,
              bookings,
              date: ymd,
              durationMin: schedule.settings.defaultDurationMin,
            })
            return (
              <button key={ymd} type="button" className="min-h-80 p-3 text-left" onClick={() => onSelectDate(ymd)}>
                <p className="text-xs font-semibold uppercase text-slate-500">{weekdayShort(day)}</p>
                <p className="text-sm font-semibold text-navy-950">{day.getDate()}</p>
                <div className="mt-3 space-y-2">
                  {periods.length === 0 ? <p className="text-xs text-slate-400">Unavailable</p> : null}
                  {periods.map((period) => (
                    <PeriodBar key={`${period.startMin}-${period.state}`} period={period} />
                  ))}
                </div>
              </button>
            )
          })}
        </div>
      </div>
      <div className="space-y-3 md:hidden">
        {days.map((day) => {
          const ymd = toISODate(day)
          const periods = buildDayPeriods({
            schedule,
            bookings,
            date: ymd,
            durationMin: schedule.settings.defaultDurationMin,
          })
          return (
            <Card key={ymd} className="p-4">
              <button type="button" className="w-full text-left" onClick={() => onSelectDate(ymd)}>
                <p className="font-semibold text-navy-950">
                  {weekdayShort(day)} {day.getDate()}
                </p>
                <div className="mt-3 space-y-2">
                  {periods.map((period) => (
                    <PeriodBar key={`${period.startMin}-${period.state}`} period={period} />
                  ))}
                </div>
              </button>
            </Card>
          )
        })}
      </div>
    </>
  )
}

function PeriodBar({ period }: { period: CalendarPeriod }) {
  const allDay = period.startMin <= 0 && period.endMin >= 24 * 60
  return (
    <div
      className={cn(
        'rounded-lg px-2 py-2 text-[11px] font-medium',
        period.state === 'available' && 'bg-blue-50 text-blue-800',
        period.state === 'booked' && 'bg-navy-950 text-white',
        period.state === 'blocked' && 'bg-slate-100 text-slate-600',
      )}
    >
      <p>
        {allDay
          ? 'All day'
          : `${formatClock(minutesToTime(period.startMin))} → ${formatClock(minutesToTime(Math.min(period.endMin, 24 * 60 - 1)))}`}
      </p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <SlotBadge state={period.state} />
        {period.label ? <span className="truncate opacity-80">{period.label}</span> : null}
      </div>
    </div>
  )
}

function MonthView({
  schedule,
  bookings,
  onSelectDate,
}: {
  schedule: AvailabilitySchedule
  bookings: Booking[]
  onSelectDate: (ymd: string) => void
}) {
  const start = startOfWeek(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const cells = useMemo(() => Array.from({ length: 35 }, (_, index) => addDays(start, index)), [start])
  const upcoming = generateUpcomingSlots(schedule, bookings, schedule.settings.defaultDurationMin, 40)

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="grid grid-cols-7 bg-slate-50 text-center text-xs font-semibold uppercase text-slate-500">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <div key={day} className="px-2 py-2">
            {day}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((day) => {
          const ymd = toISODate(day)
          const periods = buildDayPeriods({
            schedule,
            bookings,
            date: ymd,
            durationMin: schedule.settings.defaultDurationMin,
          })
          const hasSlots = upcoming.some((slot) => slot.date === ymd)
          return (
            <button
              key={ymd}
              type="button"
              onClick={() => onSelectDate(ymd)}
              className="min-h-24 border-t border-r border-slate-100 p-2 text-left"
            >
              <p className="text-xs font-medium text-slate-500">{day.getDate()}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {periods.slice(0, 3).map((period) => (
                  <span
                    key={`${period.startMin}-${period.state}`}
                    className={cn(
                      'h-2 w-2 rounded-full',
                      period.state === 'available' && 'bg-blue-500',
                      period.state === 'booked' && 'bg-navy-950',
                      period.state === 'blocked' && 'bg-slate-400',
                    )}
                  />
                ))}
              </div>
              {hasSlots ? <p className="mt-2 text-[10px] text-coral-700">Bookable</p> : null}
              {sameDay(day, new Date()) ? <p className="text-[10px] text-slate-400">Today</p> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}
