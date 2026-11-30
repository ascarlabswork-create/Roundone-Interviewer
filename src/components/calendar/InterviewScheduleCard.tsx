import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  addCommonWindow,
  applyCommonSlotsToDays,
  buildMonthCells,
  countAvailableDays,
  countInclusiveDays,
  dateCalendarKind,
  eachDateInRange,
  removeCommonWindow,
  scheduleDraftFromAvailability,
  scheduleSummary,
  updateCommonWindow,
  validateCommonWindows,
  validateScheduleDraft,
  type ScheduleDraft,
  type ScheduleWindow,
} from '../../lib/interviewSchedule.ts'
import { formatClock, formatDateLong, fromYMD, minutesToTime, timeToMinutes, toISODate, timezoneLabel } from '../../lib/dates.ts'
import { cn } from '../../lib/cn.ts'
import type { AvailabilityBoard, CustomSlotRecord } from '../../services/interviewerAvailability.ts'
import { Button } from '../ui/Button.tsx'
import { ClockTimeInput } from '../ui/ClockTimeInput.tsx'
import { Card, FieldLabel, TextInput } from '../ui/primitives.tsx'

type DateOverrideWindow = {
  startTime: string
  endTime: string
}

function cloneWindows(windows: ScheduleWindow[]): DateOverrideWindow[] {
  return windows.map((window) => ({ startTime: window.startTime, endTime: window.endTime }))
}

function windowsFromCustomSlots(slots: CustomSlotRecord[], date: string): DateOverrideWindow[] {
  return slots
    .filter((slot) => slot.on_date === date)
    .map((slot) => ({ startTime: slot.start_time.slice(0, 5), endTime: slot.end_time.slice(0, 5) }))
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
}

function StepBadge({ step }: { step: number }) {
  return (
    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy-950 text-xs font-semibold text-white shadow-sm transition-transform duration-300 group-hover:scale-105">
      {step}
    </span>
  )
}

function Panel({
  step,
  title,
  children,
  className,
}: {
  step: number
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'group rounded-2xl border border-navy-950/10 bg-white p-5 shadow-[0_10px_30px_-18px_rgba(15,23,42,0.35)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-20px_rgba(15,23,42,0.4)]',
        className,
      )}
    >
      <div className="mb-4 flex items-center gap-3">
        <StepBadge step={step} />
        <h3 className="text-sm font-semibold text-navy-950">{title}</h3>
      </div>
      {children}
    </section>
  )
}

function CollapsiblePanel({
  step,
  title,
  description,
  children,
  className,
}: {
  step: number
  title: string
  description: string
  children: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <section
      className={cn(
        'overflow-hidden rounded-2xl border border-navy-950/10 bg-white shadow-[0_10px_30px_-18px_rgba(15,23,42,0.35)]',
        className,
      )}
    >
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 sm:px-5"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <div className="flex min-w-0 items-center gap-3">
          <StepBadge step={step} />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-navy-950">{title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{description}</p>
          </div>
        </div>
        <ChevronDown
          className={cn('h-4 w-4 shrink-0 text-slate-500 transition-transform', open && 'rotate-180')}
          aria-hidden
        />
      </button>
      {open ? <div className="border-t border-slate-100 p-4 sm:p-5">{children}</div> : null}
    </section>
  )
}

export function InterviewScheduleCard({
  board,
  saving,
  onSave,
  onSaveDateCustom,
  onResetDateCustom,
  onBlockDate,
  onUnblockDate,
}: {
  board: AvailabilityBoard
  saving: boolean
  onSave: (draft: ScheduleDraft) => Promise<void> | void
  onSaveDateCustom?: (date: string, windows: DateOverrideWindow[]) => Promise<void> | void
  onResetDateCustom?: (date: string) => Promise<void> | void
  /** Mark a day inside the range as unavailable (all-day block). */
  onBlockDate?: (date: string) => Promise<void> | void
  /** Clear the all-day block so common/custom hours apply again. */
  onUnblockDate?: (date: string) => Promise<void> | void
}) {
  // Only range + weekly hours. Day-off / custom slot updates must not wipe the draft range.
  const scheduleKey = [
    board.availableFrom ?? '',
    board.availableUntil ?? '',
    ...board.availability.map((row) => `${row.id}:${row.weekday}:${row.start_time}:${row.end_time}`),
  ].join('|')

  const [draft, setDraft] = useState(() =>
    scheduleDraftFromAvailability(board.availableFrom, board.availableUntil, board.availability),
  )
  const [attempted, setAttempted] = useState(false)
  const [applyFlash, setApplyFlash] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)
  const [monthCursor, setMonthCursor] = useState(() => {
    const seed = board.availableFrom ? fromYMD(board.availableFrom) : new Date()
    return new Date(seed.getFullYear(), seed.getMonth(), 1)
  })
  const [selectedDate, setSelectedDate] = useState(() => board.availableFrom || toISODate(new Date()))
  const [dateWindows, setDateWindows] = useState<DateOverrideWindow[]>(() =>
    windowsFromCustomSlots(board.customSlots, board.availableFrom || toISODate(new Date())),
  )
  const [dateSaving, setDateSaving] = useState(false)
  const [dateMessage, setDateMessage] = useState<string | null>(null)

  const customDates = useMemo(() => new Set(board.customSlots.map((slot) => slot.on_date)), [board.customSlots])
  const blockedDates = useMemo(
    () => new Set(board.blockedTimes.filter((row) => row.all_day).map((row) => row.on_date)),
    [board.blockedTimes],
  )

  useEffect(() => {
    const next = scheduleDraftFromAvailability(board.availableFrom, board.availableUntil, board.availability)
    setDraft(next)
    setAttempted(false)
    setApplyError(null)
    const seed = next.from ? fromYMD(next.from) : new Date()
    setMonthCursor(new Date(seed.getFullYear(), seed.getMonth(), 1))
    setSelectedDate((current) => {
      const fallback = next.from || toISODate(new Date())
      const keep =
        Boolean(current) &&
        Boolean(next.from) &&
        Boolean(next.until) &&
        current >= next.from &&
        current <= next.until
      return keep ? current : fallback
    })
  }, [scheduleKey, board.availableFrom, board.availableUntil, board.availability])

  useEffect(() => {
    if (blockedDates.has(selectedDate)) {
      setDateWindows([])
      return
    }
    const custom = windowsFromCustomSlots(board.customSlots, selectedDate)
    if (custom.length > 0) setDateWindows(custom)
  }, [board.customSlots, blockedDates, selectedDate])

  const errors = validateScheduleDraft(draft)
  const saved = scheduleDraftFromAvailability(board.availableFrom, board.availableUntil, board.availability)
  const dirty = JSON.stringify({ ...draft, applyMode: 'replace' }) !== JSON.stringify({ ...saved, applyMode: 'replace' })

  const excludedInRange = useMemo(
    () => eachDateInRange(draft.from, draft.until).filter((date) => blockedDates.has(date)),
    [draft.from, draft.until, blockedDates],
  )
  const summary = scheduleSummary(draft, customDates, blockedDates)
  const selectedCount = countInclusiveDays(draft.from, draft.until)
  const availableCount = countAvailableDays(draft.from, draft.until, blockedDates)
  const monthCells = buildMonthCells(monthCursor)
  const monthLabel = monthCursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const selectedKind = dateCalendarKind(selectedDate, draft, customDates, blockedDates)
  const selectedHasCustom = customDates.has(selectedDate)
  const selectedIsBlocked = blockedDates.has(selectedDate)
  const selectedInRange = Boolean(
    draft.from && draft.until && selectedDate >= draft.from && selectedDate <= draft.until,
  )
  const commonWindowsPreview = draft.days.find((day) => day.enabled)?.windows ?? draft.commonWindows

  function selectDate(date: string) {
    setSelectedDate(date)
    setDateMessage(null)
    if (blockedDates.has(date)) {
      setDateWindows([])
      return
    }
    const custom = windowsFromCustomSlots(board.customSlots, date)
    if (custom.length > 0) {
      setDateWindows(custom)
      return
    }
    const weekday = fromYMD(date).getDay()
    const weekly = draft.days[weekday]
    setDateWindows(weekly?.enabled ? cloneWindows(weekly.windows) : cloneWindows(draft.commonWindows))
  }

  function applyCommon() {
    const commonErrors = validateCommonWindows(draft.commonWindows)
    if (commonErrors.length > 0) {
      setApplyError(commonErrors[0] ?? 'Could not apply common hours.')
      return
    }
    if (!draft.from || !draft.until) {
      setApplyError('Choose a start and end date first.')
      return
    }
    setApplyError(null)
    setDraft(applyCommonSlotsToDays(draft))
    setApplyFlash(true)
    window.setTimeout(() => setApplyFlash(false), 900)
  }

  async function persistScheduleIfNeeded() {
    if (!dirty) return
    const saveErrors = validateScheduleDraft(draft)
    if (saveErrors.length > 0) {
      setAttempted(true)
      throw new Error(saveErrors[0] ?? 'Save your date range and common hours first.')
    }
    await onSave(draft)
  }

  function save() {
    setAttempted(true)
    if (errors.length > 0) return
    void onSave(draft)
  }

  async function saveDateCustom() {
    if (!onSaveDateCustom) return
    if (dateWindows.length === 0) {
      setDateMessage('Add at least one time slot for this date.')
      return
    }
    if (dateWindows.some((window) => timeToMinutes(window.startTime) >= timeToMinutes(window.endTime))) {
      setDateMessage('Each slot must end after it starts.')
      return
    }
    setDateSaving(true)
    setDateMessage(null)
    try {
      await persistScheduleIfNeeded()
      await onSaveDateCustom(selectedDate, dateWindows)
      setDateMessage('Custom hours saved for this date.')
    } catch (caught) {
      setDateMessage(caught instanceof Error ? caught.message : 'Could not save custom hours.')
    } finally {
      setDateSaving(false)
    }
  }

  async function resetDateCustom() {
    if (!onResetDateCustom) return
    setDateSaving(true)
    setDateMessage(null)
    try {
      await onResetDateCustom(selectedDate)
      const weekday = fromYMD(selectedDate).getDay()
      const weekly = draft.days[weekday]
      setDateWindows(weekly?.enabled ? cloneWindows(weekly.windows) : cloneWindows(draft.commonWindows))
      setDateMessage('Reset to common hours for this date.')
    } catch (caught) {
      setDateMessage(caught instanceof Error ? caught.message : 'Could not reset this date.')
    } finally {
      setDateSaving(false)
    }
  }

  async function blockSelectedDate() {
    if (!onBlockDate) return
    if (!draft.from || !draft.until) {
      setDateMessage('Choose a start and end date first, then mark a day off inside that range.')
      return
    }
    if (selectedDate < draft.from || selectedDate > draft.until) {
      setDateMessage('Pick a day inside your date range to mark it unavailable.')
      return
    }
    setDateSaving(true)
    setDateMessage(null)
    try {
      // Keep the range on the server so a day-off refresh cannot wipe the calendar.
      await persistScheduleIfNeeded()
      await onBlockDate(selectedDate)
      setDateWindows([])
      setDateMessage(
        `${formatDateLong(`${selectedDate}T12:00:00`)} is now a day off. Your ${draft.from} → ${draft.until} range stays set.`,
      )
    } catch (caught) {
      setDateMessage(caught instanceof Error ? caught.message : 'Could not mark this day unavailable.')
    } finally {
      setDateSaving(false)
    }
  }

  async function unblockSelectedDate() {
    if (!onUnblockDate) return
    setDateSaving(true)
    setDateMessage(null)
    try {
      await onUnblockDate(selectedDate)
      const weekday = fromYMD(selectedDate).getDay()
      const weekly = draft.days[weekday]
      const custom = windowsFromCustomSlots(board.customSlots, selectedDate)
      setDateWindows(
        custom.length > 0
          ? custom
          : weekly?.enabled
            ? cloneWindows(weekly.windows)
            : cloneWindows(draft.commonWindows),
      )
      setDateMessage('This day is available again. Your date range is unchanged.')
    } catch (caught) {
      setDateMessage(caught instanceof Error ? caught.message : 'Could not make this day available.')
    } finally {
      setDateSaving(false)
    }
  }

  return (
    <Card className="overflow-hidden border-navy-950/10 p-0 shadow-[0_24px_60px_-36px_rgba(15,23,42,0.45)]">
      <div className="relative overflow-hidden border-b border-navy-950/8 bg-gradient-to-br from-white via-coral-50/70 to-paper-deep/80 px-5 py-6 text-navy-950 sm:px-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-coral-500/18 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 left-20 h-36 w-36 rounded-full bg-gold-400/18 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-coral-700" aria-hidden />
              <h2 className="text-xl font-semibold tracking-tight">Interview Availability</h2>
            </div>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Set your date range and common hours first. Expand Calendar View or Edit Date Availability when you need to
              adjust a single day or mark a day off.
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5 text-right">
            <span
              className={cn(
                'inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-300',
                dirty
                  ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200/80'
                  : 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80',
              )}
            >
              <span className={cn('h-2 w-2 rounded-full', dirty ? 'animate-pulse bg-amber-500' : 'bg-emerald-500')} />
              {dirty ? 'Draft' : 'Saved'}
            </span>
            <p className="max-w-[11rem] text-[11px] leading-snug text-slate-500 sm:max-w-none">
              {timezoneLabel(board.timezone)}
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_48%)] p-4 sm:p-6">
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel step={1} title="Select Date Range">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
              <div>
                <FieldLabel htmlFor="range-from">Start</FieldLabel>
                <TextInput
                  id="range-from"
                  type="date"
                  value={draft.from}
                  max={draft.until || undefined}
                  disabled={saving}
                  onChange={(event) => {
                    const from = event.target.value
                    setDraft((current) => ({ ...current, from }))
                    if (from) {
                      const seed = fromYMD(from)
                      setMonthCursor(new Date(seed.getFullYear(), seed.getMonth(), 1))
                      selectDate(from)
                    }
                  }}
                />
              </div>
              <div className="hidden items-end justify-center pb-3 text-slate-400 sm:flex">→</div>
              <div>
                <FieldLabel htmlFor="range-until">End</FieldLabel>
                <TextInput
                  id="range-until"
                  type="date"
                  value={draft.until}
                  min={draft.from || undefined}
                  disabled={saving}
                  onChange={(event) => setDraft((current) => ({ ...current, until: event.target.value }))}
                />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-navy-950/8 bg-slate-50 px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <CalendarDays className="h-4 w-4 text-navy-700" aria-hidden />
                  <span>Days in window</span>
                </div>
                <span className="text-sm font-semibold text-navy-950">
                  {selectedCount > 0
                    ? excludedInRange.length > 0
                      ? `${availableCount} available · ${excludedInRange.length} day off`
                      : `${selectedCount} days selected`
                    : 'Set both dates'}
                </span>
              </div>
              {excludedInRange.length > 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
                  <p className="font-medium">Days off inside this range</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {excludedInRange.map((date) => (
                      <button
                        key={date}
                        type="button"
                        disabled={saving}
                        onClick={() => selectDate(date)}
                        className="rounded-full bg-white px-2.5 py-1 font-medium text-amber-900 ring-1 ring-amber-200 transition hover:bg-amber-100"
                      >
                        {formatDateLong(`${date}T12:00:00`)}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-amber-800/80">
                    Select a day in the calendar and choose “Make available again” to reopen it.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Example: range 28 Nov–2 Dec, then open 29 Nov and choose “Mark day unavailable”. The other days stay
                  bookable.
                </p>
              )}
            </div>
          </Panel>

          <Panel step={2} title="Set Common Time Slots">
            <p className="mb-3 text-xs text-slate-500">
              These hours repeat on every open day in your range (days off stay closed). Set the slots, pick how to
              apply them, then press Apply.
            </p>
            <div className="space-y-2">
              {draft.commonWindows.map((window, index) => (
                <div
                  key={`common-${index}`}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition-colors duration-200 hover:border-navy-950/20"
                >
                  <span className="min-w-20 text-xs font-medium text-slate-500">Slot {index + 1}</span>
                  <ClockTimeInput
                    value={window.startTime}
                    disabled={saving}
                    aria-label={`Common slot ${index + 1} start`}
                    onChange={(startTime) => setDraft((current) => updateCommonWindow(current, index, { startTime }))}
                  />
                  <span className="text-sm text-slate-400">to</span>
                  <ClockTimeInput
                    value={window.endTime}
                    disabled={saving}
                    aria-label={`Common slot ${index + 1} end`}
                    onChange={(endTime) => setDraft((current) => updateCommonWindow(current, index, { endTime }))}
                  />
                  {draft.commonWindows.length > 1 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => setDraft((current) => removeCommonWindow(current, index))}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => setDraft((current) => addCommonWindow(current))}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-navy-950/20 px-3 py-2.5 text-sm font-medium text-navy-800 transition-all duration-200 hover:border-coral-500/50 hover:bg-coral-50/60 hover:text-coral-800"
            >
              <Plus className="h-4 w-4" />
              Add another time slot
            </button>

            <div className="mt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                When you press Apply, what should happen?
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {(
                  [
                    {
                      mode: 'replace' as const,
                      title: 'Use only these hours',
                      body: 'Recommended. Clears old hours and uses only the slots above (example: only 1–5 PM).',
                    },
                    {
                      mode: 'add' as const,
                      title: 'Keep old hours + add these',
                      body: 'If you already had 9–12, that stays, and the slots above are added next to it.',
                    },
                  ] as const
                ).map((option) => {
                  const active = draft.applyMode === option.mode
                  return (
                    <button
                      key={option.mode}
                      type="button"
                      disabled={saving}
                      onClick={() => setDraft((current) => ({ ...current, applyMode: option.mode }))}
                      className={cn(
                        'rounded-xl border px-3 py-3 text-left transition-all duration-200',
                        active
                          ? 'border-navy-950 bg-navy-950 text-white shadow-md'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-navy-950/30',
                      )}
                    >
                      <p className="text-sm font-semibold">{option.title}</p>
                      <p className={cn('mt-1 text-xs leading-5', active ? 'text-white/75' : 'text-slate-500')}>
                        {option.body}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>

            <Button
              type="button"
              className={cn('mt-4 w-full transition-transform duration-300', applyFlash && 'scale-[1.02]')}
              disabled={saving}
              onClick={applyCommon}
            >
              {applyFlash ? (
                <span className="inline-flex items-center gap-2">
                  <Check className="h-4 w-4" /> Applied
                </span>
              ) : (
                `Apply to ${
                  availableCount > 0
                    ? excludedInRange.length > 0
                      ? `${availableCount} open dates`
                      : `all ${availableCount} dates`
                    : 'date range'
                }`
              )}
            </Button>
            {applyError ? <p className="mt-2 text-sm text-red-700">{applyError}</p> : null}
          </Panel>
        </div>

        <div className="grid gap-4">
          <CollapsiblePanel
            step={3}
            title="Calendar View"
            description="Open the month grid to pick a day — stays closed until you need it."
          >
            <div className="mx-auto w-full max-w-[17.5rem]">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-navy-950">{monthLabel}</p>
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 px-0"
                    disabled={saving}
                    onClick={() =>
                      setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))
                    }
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 w-7 px-0"
                    disabled={saving}
                    onClick={() =>
                      setMonthCursor((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))
                    }
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium text-slate-400">
                {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => (
                  <div key={`${label}-${index}`} className="py-0.5">
                    {label}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {monthCells.map((cell) => {
                  const kind = dateCalendarKind(cell.date, draft, customDates, blockedDates)
                  const isBlocked = blockedDates.has(cell.date)
                  const selected = cell.date === selectedDate
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      disabled={saving || !cell.inMonth}
                      onClick={() => selectDate(cell.date)}
                      aria-label={
                        isBlocked
                          ? `${cell.date}, day off`
                          : kind === 'custom'
                            ? `${cell.date}, custom hours`
                            : kind === 'available'
                              ? `${cell.date}, available`
                              : cell.date
                      }
                      className={cn(
                        'relative flex h-8 w-full items-center justify-center rounded-md text-[11px] font-medium transition-colors',
                        !cell.inMonth && 'opacity-25',
                        cell.inMonth && isBlocked && 'bg-rose-50 text-rose-700 line-through hover:bg-rose-100',
                        cell.inMonth &&
                          !isBlocked &&
                          kind === 'available' &&
                          'bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
                        cell.inMonth && !isBlocked && kind === 'custom' && 'bg-navy-950 text-white',
                        cell.inMonth &&
                          !isBlocked &&
                          kind === 'unavailable' &&
                          'bg-slate-50 text-slate-400 hover:bg-slate-100',
                        cell.inMonth && kind === 'outside' && 'text-slate-300 hover:bg-slate-50',
                        selected && 'ring-1 ring-coral-500 ring-offset-1',
                      )}
                    >
                      {cell.dayNumber}
                      {cell.inMonth && !isBlocked && kind === 'available' ? (
                        <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-emerald-500" />
                      ) : null}
                      {cell.inMonth && !isBlocked && kind === 'custom' ? (
                        <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-gold-400" />
                      ) : null}
                      {cell.inMonth && isBlocked ? (
                        <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-rose-500" />
                      ) : null}
                    </button>
                  )
                })}
              </div>

              <div className="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[10px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Available
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-navy-950" /> Custom
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Day off
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-300" /> No hours
                </span>
              </div>
            </div>
          </CollapsiblePanel>

          <CollapsiblePanel
            step={4}
            title="Edit Date Availability"
            description="Custom hours or day off for the selected date — expand to edit."
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-navy-950">{formatDateLong(`${selectedDate}T12:00:00`)}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedKind === 'outside'
                    ? 'Outside your date window'
                    : selectedIsBlocked
                      ? 'Marked as a day off — candidates cannot book'
                      : selectedHasCustom
                        ? 'Using custom hours for this date'
                        : selectedKind === 'available'
                          ? 'Using common hours for this weekday'
                          : 'No bookable hours on this date yet'}
                </p>
              </div>
              {selectedIsBlocked ? (
                <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800">Day off</span>
              ) : selectedHasCustom ? (
                <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-semibold text-sky-800">Customized</span>
              ) : null}
            </div>

            {selectedIsBlocked ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
                  This date stays inside your range ({draft.from || '…'} → {draft.until || '…'}) but is closed for
                  bookings. Other days in the window keep their hours.
                </div>
                {onUnblockDate ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving || dateSaving}
                    onClick={() => void unblockSelectedDate()}
                  >
                    {dateSaving ? 'Saving…' : 'Make available again'}
                  </Button>
                ) : null}
              </div>
            ) : (
              <>
                <div className="mt-4 space-y-2">
                  {dateWindows.map((window, index) => (
                    <div
                      key={`date-${selectedDate}-${index}`}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5"
                    >
                      <span className="min-w-20 text-xs font-medium text-slate-500">Slot {index + 1}</span>
                      <ClockTimeInput
                        value={window.startTime}
                        disabled={saving || dateSaving || !onSaveDateCustom}
                        aria-label={`Date slot ${index + 1} start`}
                        onChange={(startTime) =>
                          setDateWindows((current) =>
                            current.map((row, rowIndex) => (rowIndex === index ? { ...row, startTime } : row)),
                          )
                        }
                      />
                      <span className="text-sm text-slate-400">to</span>
                      <ClockTimeInput
                        value={window.endTime}
                        disabled={saving || dateSaving || !onSaveDateCustom}
                        aria-label={`Date slot ${index + 1} end`}
                        onChange={(endTime) =>
                          setDateWindows((current) =>
                            current.map((row, rowIndex) => (rowIndex === index ? { ...row, endTime } : row)),
                          )
                        }
                      />
                      {dateWindows.length > 1 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={saving || dateSaving || !onSaveDateCustom}
                          onClick={() => setDateWindows((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving || dateSaving || !onSaveDateCustom}
                    onClick={() => {
                      const last = dateWindows[dateWindows.length - 1]
                      const start = last ? timeToMinutes(last.endTime) : timeToMinutes(draft.allStart)
                      const end = Math.min(start + 60, 23 * 60 + 59)
                      if (end <= start) return
                      setDateWindows((current) => [
                        ...current,
                        { startTime: minutesToTime(start), endTime: minutesToTime(end) },
                      ])
                    }}
                  >
                    <Plus className="mr-1 h-4 w-4" />
                    Add slot
                  </Button>
                  {onSaveDateCustom ? (
                    <Button type="button" size="sm" disabled={saving || dateSaving} onClick={() => void saveDateCustom()}>
                      {dateSaving ? 'Saving…' : 'Save date hours'}
                    </Button>
                  ) : null}
                  {selectedHasCustom && onResetDateCustom ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={saving || dateSaving}
                      onClick={() => void resetDateCustom()}
                    >
                      Reset to common
                    </Button>
                  ) : null}
                  {selectedInRange && onBlockDate ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving || dateSaving}
                      onClick={() => void blockSelectedDate()}
                      className="border-rose-200 text-rose-800 hover:bg-rose-50"
                    >
                      Mark day unavailable
                    </Button>
                  ) : null}
                </div>

                <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-900">
                  {selectedHasCustom
                    ? `Custom windows are saved for ${formatDateLong(`${selectedDate}T12:00:00`)} and add to your common weekday hours.`
                    : `Save date hours to add custom windows for ${formatDateLong(`${selectedDate}T12:00:00`)} only. Common hours still apply until you customize.`}
                </div>
              </>
            )}
            {dateMessage ? <p className="mt-2 text-sm text-navy-800">{dateMessage}</p> : null}

            {!selectedIsBlocked && commonWindowsPreview.length > 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-xs text-slate-500">
                Common preview:{' '}
                {commonWindowsPreview.map((window) => `${formatClock(window.startTime)}–${formatClock(window.endTime)}`).join(', ')}
              </div>
            ) : null}
          </CollapsiblePanel>
        </div>

        {attempted && errors.length > 0 ? (
          <div className="space-y-1 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        ) : null}

        <div className="z-10 rounded-2xl border border-navy-950/10 bg-white/95 p-4 shadow-[0_18px_50px_-28px_rgba(15,23,42,0.55)] backdrop-blur lg:sticky lg:bottom-3">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-600">
              <span>
                <strong className="text-navy-950">{summary.available}</strong> available
              </span>
              <span>
                <strong className="text-navy-950">{summary.common}</strong> common hours
              </span>
              <span>
                <strong className="text-navy-950">{summary.custom}</strong> custom dates
              </span>
              {summary.blocked > 0 ? (
                <span>
                  <strong className="text-navy-950">{summary.blocked}</strong> day off
                </span>
              ) : null}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                <Clock3 className="h-3.5 w-3.5 text-navy-700" aria-hidden />
                {timezoneLabel(board.timezone)}
              </div>
              <Button
                type="button"
                disabled={saving || !dirty || (attempted && errors.length > 0)}
                onClick={save}
                className="min-w-44"
              >
                {saving ? 'Saving…' : 'Save availability'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  )
}
