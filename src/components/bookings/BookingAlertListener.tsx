import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { supabase } from '../../lib/supabase.ts'
import { useSession } from '../../state/session.tsx'
import { useToast } from '../../state/toast.tsx'

type BookingRow = {
  id?: string
  status?: string
  starts_at?: string
}

function eventKey(bookingId: string, status: string, startsAt: string | null) {
  return `${bookingId}:${status}:${startsAt ?? ''}`
}

/** Site-wide booking popups for interviewers (new requests, cancel, reschedule). */
export function BookingAlertListener() {
  const { account } = useSession()
  const { pushToast } = useToast()
  const location = useLocation()
  const pathRef = useRef(location.pathname)
  const seenRef = useRef(new Set<string>())
  pathRef.current = location.pathname

  useEffect(() => {
    const interviewerProfileId = account?.interviewer.id
    if (!interviewerProfileId) return

    const channel = supabase
      .channel(`bookings-interviewer-alerts-${interviewerProfileId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'bookings',
          filter: `interviewer_profile_id=eq.${interviewerProfileId}`,
        },
        (payload) => {
          const next = payload.new as BookingRow
          const bookingId = typeof next.id === 'string' ? next.id : ''
          const status = typeof next.status === 'string' ? next.status : ''
          const startsAt = typeof next.starts_at === 'string' ? next.starts_at : null
          if (!bookingId || status !== 'requested') return
          const key = eventKey(bookingId, status, startsAt)
          if (seenRef.current.has(key)) return
          seenRef.current.add(key)

          pushToast({
            title: 'New booking request',
            message: 'A candidate requested an interview. Review and accept or reject it.',
            tone: 'danger',
            href: `/interviewer/bookings?tab=pending&booking=${bookingId}`,
            actionLabel: 'Review booking',
            durationMs: 14000,
          })
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'bookings',
          filter: `interviewer_profile_id=eq.${interviewerProfileId}`,
        },
        (payload) => {
          const next = payload.new as BookingRow
          const previous = payload.old as BookingRow
          const bookingId = typeof next.id === 'string' ? next.id : ''
          const nextStatus = typeof next.status === 'string' ? next.status : ''
          const previousStatus = typeof previous.status === 'string' ? previous.status : ''
          const startsAt = typeof next.starts_at === 'string' ? next.starts_at : null
          if (!bookingId || !nextStatus || nextStatus === previousStatus) return

          const key = eventKey(bookingId, nextStatus, startsAt)
          if (seenRef.current.has(key)) return
          seenRef.current.add(key)

          // Actor already toasts on accept/reject from Bookings/Home — avoid double popup there.
          const onBookingsUi =
            pathRef.current.startsWith('/interviewer/bookings') ||
            pathRef.current.startsWith('/interviewer/home') ||
            pathRef.current.startsWith('/interviewer/dashboard')

          if (nextStatus === 'confirmed' && previousStatus === 'requested') {
            if (onBookingsUi) return
            pushToast({
              title: 'Booking confirmed',
              message: 'This interview is confirmed and on your upcoming list.',
              tone: 'success',
              href: `/interviewer/bookings?tab=upcoming&booking=${bookingId}`,
              actionLabel: 'View booking',
              durationMs: 9000,
            })
            return
          }

          if (nextStatus === 'rejected' && previousStatus === 'requested') {
            if (onBookingsUi) return
            pushToast({
              title: 'Booking rejected',
              message: 'You declined this request.',
              tone: 'warning',
              href: '/interviewer/bookings?tab=cancelled',
              actionLabel: 'View bookings',
              durationMs: 8000,
            })
            return
          }

          if (nextStatus === 'cancelled') {
            pushToast({
              title: 'Interview cancelled',
              message: 'A booking was cancelled. Open Bookings for details.',
              tone: 'warning',
              href: '/interviewer/bookings?tab=cancelled',
              actionLabel: 'View bookings',
              durationMs: 12000,
            })
            return
          }

          if (nextStatus === 'rescheduled') {
            pushToast({
              title: 'Interview rescheduled',
              message: 'A booking moved to a new time. Check your bookings list.',
              tone: 'warning',
              href: '/interviewer/bookings',
              actionLabel: 'View bookings',
              durationMs: 12000,
            })
            return
          }

          if (nextStatus === 'expired') {
            pushToast({
              title: 'Booking expired',
              message: 'A pending request expired without a response.',
              tone: 'warning',
              href: '/interviewer/bookings?tab=cancelled',
              actionLabel: 'View bookings',
              durationMs: 10000,
            })
          }
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [account?.interviewer.id, pushToast])

  return null
}
