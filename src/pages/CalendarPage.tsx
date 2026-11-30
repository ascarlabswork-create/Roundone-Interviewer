import { useEffect, useState } from 'react'
import { InterviewScheduleCard } from '../components/calendar/InterviewScheduleCard.tsx'
import { ErrorState, Skeleton } from '../components/ui/primitives.tsx'
import { ExpertsPageHero } from '../components/ui/ExpertsPageHero.tsx'
import type { ScheduleDraft } from '../lib/interviewSchedule.ts'
import { isDateWithinRange } from '../lib/slots.ts'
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
import { useToast } from '../state/toast.tsx'

export function CalendarPage() {
  const boardState = useAsync(() => loadMyAvailabilityBoard(), [])
  const { pushToast } = useToast()
  const [board, setBoard] = useState<AvailabilityBoard | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (boardState.status === 'success') setBoard(boardState.data)
  }, [boardState.status, boardState.data])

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
        <InterviewScheduleCard
          board={board}
          saving={saving}
          onSave={onSaveSchedule}
          onSaveDateCustom={onSaveDateCustom}
          onResetDateCustom={onResetDateCustom}
          onBlockDate={onBlockDate}
          onUnblockDate={onUnblockDate}
        />
      ) : null}
    </div>
  )
}