import { hideBookingForInterviewer, isHiddenBooking } from '../lib/hiddenBookings.ts'
import { interviewSchedule } from '../lib/interviewTiming.ts'
import { supabase } from '../lib/supabase.ts'
import { getCurrentInterviewer } from './interviewer.ts'
import { TABLES } from './tables.ts'

export const DB_BOOKING_STATUSES = [
  'pending_payment',
  'requested',
  'confirmed',
  'rejected',
  'cancelled',
  'expired',
  'rescheduled',
  'in_progress',
  'completed',
  'no_show',
] as const

export type DbBookingStatus = (typeof DB_BOOKING_STATUSES)[number]
export type InterviewerBookingTab = 'all' | 'pending' | 'upcoming' | 'completed' | 'cancelled'

export type InterviewerBookingCandidate = {
  candidateProfileId: string
  name: string
  targetRole: string | null
  candidateLevel: string | null
  skills: string[]
}

export type BookingCandidateSummary = {
  booking_id: string
  candidate_profile_id: string
  display_name: string
  target_role: string | null
  candidate_level: string | null
  skills: string[]
}

export type InterviewerBooking = {
  id: string
  candidateProfileId: string
  interviewerProfileId: string
  serviceId: string
  status: DbBookingStatus
  startsAtUtc: string
  endsAtUtc: string
  displayTimezone: string
  interviewerTimezone: string
  durationMin: number
  sessionFeePaise: number
  platformFeePaise: number
  totalPaise: number
  currency: string
  mode: string
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
  serviceName: string
  interviewType: string
  candidate: InterviewerBookingCandidate
}

export const BOOKING_ALREADY_UPDATED = 'This booking is no longer available for confirmation.'
export const BOOKING_NOT_YET_LISTED =
  'This request isn’t on your list yet. Try refreshing in a moment.'
export const BOOKING_NOT_ON_INTERVIEWER_ACCOUNT =
  'This booking is not on your interviewer list. If you sent the request as a candidate, wait for that interviewer to respond.'

const BOOKING_COLUMNS = [
  'id',
  'candidate_profile_id',
  'interviewer_profile_id',
  'service_id',
  'status',
  'starts_at',
  'ends_at',
  'display_timezone',
  'interviewer_timezone',
  'duration_min',
  'session_fee_paise',
  'platform_fee_paise',
  'total_paise',
  'currency',
  'mode',
  'rejection_reason',
  'created_at',
  'updated_at',
].join(', ')

const BOOKING_COLUMNS_WITH_MATCH = `${BOOKING_COLUMNS}, match_skills`

const CANDIDATE_EMBED =
  'candidate_profiles ( target_role, candidate_level, profiles ( full_name ), candidate_skills ( skill ), candidate_preferences ( skills ) )'

const BOOKING_SELECT_WITH_MATCH = `${BOOKING_COLUMNS_WITH_MATCH}, interviewer_services ( name, interview_type, duration_min ), ${CANDIDATE_EMBED}`

const BOOKING_SELECT_WITH_CANDIDATE = `${BOOKING_COLUMNS}, interviewer_services ( name, interview_type, duration_min ), ${CANDIDATE_EMBED}`

const BOOKING_SELECT_CORE = `${BOOKING_COLUMNS}, interviewer_services ( name, interview_type, duration_min )`

const BOOKING_SELECTS = [
  BOOKING_SELECT_WITH_MATCH,
  BOOKING_SELECT_WITH_CANDIDATE,
  BOOKING_SELECT_CORE,
  BOOKING_COLUMNS,
] as const

const SUMMARY_SELECT = 'booking_id, candidate_profile_id, display_name, target_role, candidate_level, skills'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    const first = value[0]
    return isRecord(first) ? first : null
  }
  return isRecord(value) ? value : null
}

function readString(row: Record<string, unknown>, key: string) {
  const value = row[key]
  return typeof value === 'string' ? value : null
}

function readNumber(row: Record<string, unknown>, key: string) {
  const value = row[key]
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function isBookingId(value: string) {
  return UUID_PATTERN.test(value)
}

function isUuid(value: string) {
  return isBookingId(value)
}

function isDbBookingStatus(value: string): value is DbBookingStatus {
  return (DB_BOOKING_STATUSES as readonly string[]).includes(value)
}

function fail(
  error: { message: string; code?: string; details?: string } | null,
  action?: 'confirm' | 'reject' | 'cancel' | 'reschedule' | 'load',
) {
  if (error) throw mapBookingRpcError(error, action)
}

function errorText(error: { message: string; code?: string; details?: string }) {
  return `${error.code ?? ''} ${error.message} ${error.details ?? ''}`.toLowerCase()
}

export function mapBookingRpcError(
  error: { message: string; code?: string; details?: string },
  action?: 'confirm' | 'reject' | 'cancel' | 'reschedule' | 'load',
) {
  const text = errorText(error)
  if (text.includes('invalid_status') || error.code === 'P0001') {
    return new Error(BOOKING_ALREADY_UPDATED)
  }
  if (text.includes('not_authorized') || error.code === '42501') {
    return new Error('You can only update your own booking requests.')
  }
  if (text.includes('booking_not_found') || error.code === 'P0002') {
    return new Error('This booking is no longer available.')
  }
  if (action === 'confirm') {
    return new Error('Unable to confirm the booking. Please try again.')
  }
  if (action === 'reject') {
    return new Error('Unable to reject the booking. Please try again.')
  }
  if (action === 'load') {
    return new Error('Unable to load this booking.')
  }
  return new Error('Could not update this booking. Try again.')
}

async function myInterviewerProfileId() {
  const account = await getCurrentInterviewer()
  return account.interviewer.id
}

function readStringArray(value: unknown) {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function emptyCandidate(candidateProfileId: string): InterviewerBookingCandidate {
  return {
    candidateProfileId,
    name: 'Candidate',
    targetRole: null,
    candidateLevel: null,
    skills: [],
  }
}

function readSkillList(value: unknown) {
  if (!Array.isArray(value)) return [] as string[]
  const skills: string[] = []
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) {
      skills.push(item.trim())
      continue
    }
    const row = asRecord(item)
    const skill = row ? readString(row, 'skill') : null
    if (skill?.trim()) skills.push(skill.trim())
  }
  return skills
}

function candidateFromEmbed(
  candidateProfileId: string,
  value: unknown,
): InterviewerBookingCandidate {
  const profileRow = asRecord(value)
  if (!profileRow) return emptyCandidate(candidateProfileId)
  const identity = asRecord(profileRow.profiles)
  const name = identity ? readString(identity, 'full_name')?.trim() : null
  return {
    candidateProfileId,
    name: name || 'Candidate',
    targetRole: readString(profileRow, 'target_role'),
    candidateLevel: readString(profileRow, 'candidate_level'),
    skills: [],
  }
}

function bookingMatchSkills(row: Record<string, unknown>) {
  return readSkillList(row.match_skills)
}

function parseSummary(value: unknown): BookingCandidateSummary | null {
  const row = asRecord(value)
  if (!row) return null
  const bookingId = readString(row, 'booking_id')
  const candidateProfileId = readString(row, 'candidate_profile_id')
  const displayName = readString(row, 'display_name')
  if (!bookingId || !candidateProfileId || !displayName) return null
  return {
    booking_id: bookingId,
    candidate_profile_id: candidateProfileId,
    display_name: displayName,
    target_role: readString(row, 'target_role'),
    candidate_level: readString(row, 'candidate_level'),
    skills: readStringArray(row.skills),
  }
}

function mergeCandidate(
  existing: InterviewerBookingCandidate,
  summary: BookingCandidateSummary | undefined,
): InterviewerBookingCandidate {
  if (!summary) return existing
  const summaryName = summary.display_name.trim()
  const preferSummaryName = Boolean(summaryName) && summaryName !== 'Candidate'
  const preferExistingName = existing.name.trim() && existing.name !== 'Candidate'
  return {
    candidateProfileId: summary.candidate_profile_id || existing.candidateProfileId,
    name: preferSummaryName ? summaryName : preferExistingName ? existing.name : summaryName || existing.name || 'Candidate',
    targetRole: summary.target_role ?? existing.targetRole,
    candidateLevel: summary.candidate_level ?? existing.candidateLevel,
    // Only the booking snapshot is shown. Do not fill gaps from Find or profile skills.
    skills: existing.skills,
  }
}

export function parseBooking(value: unknown): InterviewerBooking | null {
  const row = asRecord(value)
  if (!row) return null
  const id = readString(row, 'id')
  const candidateProfileId = readString(row, 'candidate_profile_id')
  const interviewerProfileId = readString(row, 'interviewer_profile_id')
  // service_id can be null (e.g. a booking made without a specific service); the
  // booking is still valid and must appear so the interviewer can act on it.
  const serviceId = readString(row, 'service_id') ?? ''
  const status = readString(row, 'status')
  const startsAtUtc = readString(row, 'starts_at')
  const endsAtUtc = readString(row, 'ends_at')
  const displayTimezone = readString(row, 'display_timezone')
  const interviewerTimezone = readString(row, 'interviewer_timezone')
  const durationMin = readNumber(row, 'duration_min')
  const sessionFeePaise = readNumber(row, 'session_fee_paise')
  const platformFeePaise = readNumber(row, 'platform_fee_paise')
  const totalPaise = readNumber(row, 'total_paise')
  const currency = readString(row, 'currency')
  const mode = readString(row, 'mode')
  const createdAt = readString(row, 'created_at')
  const updatedAt = readString(row, 'updated_at')
  if (
    !id ||
    !candidateProfileId ||
    !interviewerProfileId ||
    !status ||
    !isDbBookingStatus(status) ||
    !startsAtUtc ||
    !endsAtUtc ||
    !displayTimezone ||
    !interviewerTimezone ||
    durationMin === null ||
    sessionFeePaise === null ||
    platformFeePaise === null ||
    totalPaise === null ||
    !currency ||
    !mode ||
    !createdAt ||
    !updatedAt
  ) {
    return null
  }

  const service = asRecord(row.interviewer_services)
  const candidate = candidateFromEmbed(candidateProfileId, row.candidate_profiles)
  const matchSkills = bookingMatchSkills(row)
  return {
    id,
    candidateProfileId,
    interviewerProfileId,
    serviceId,
    status,
    startsAtUtc,
    endsAtUtc,
    displayTimezone,
    interviewerTimezone,
    durationMin,
    sessionFeePaise,
    platformFeePaise,
    totalPaise,
    currency,
    mode,
    rejectionReason: readString(row, 'rejection_reason'),
    createdAt,
    updatedAt,
    serviceName: (service && readString(service, 'name')) || 'Interview',
    interviewType: (service && readString(service, 'interview_type')) || 'Interview',
    candidate: { ...candidate, skills: matchSkills },
  }
}

async function getSummariesByBookingId(bookingIds: string[]) {
  const summaries = new Map<string, BookingCandidateSummary>()
  if (bookingIds.length === 0) return summaries
  const { data, error } = await supabase
    .from(TABLES.bookingCandidateSummary)
    .select(SUMMARY_SELECT)
    .in('booking_id', bookingIds)
  fail(error)
  for (const row of data ?? []) {
    const summary = parseSummary(row)
    if (summary) summaries.set(summary.booking_id, summary)
  }
  return summaries
}

function mergeSummaries(bookings: InterviewerBooking[], summaries: Map<string, BookingCandidateSummary>) {
  return bookings.map((booking) => ({
    ...booking,
    candidate: mergeCandidate(booking.candidate, summaries.get(booking.id)),
  }))
}

export function tabForBooking(status: DbBookingStatus): InterviewerBookingTab | null {
  if (status === 'requested' || status === 'pending_payment') return 'pending'
  if (status === 'confirmed' || status === 'in_progress') return 'upcoming'
  if (status === 'completed') return 'completed'
  if (
    status === 'cancelled' ||
    status === 'rejected' ||
    status === 'expired' ||
    status === 'rescheduled' ||
    status === 'no_show'
  ) {
    return 'cancelled'
  }
  return null
}

export type UpcomingInterviewSession = {
  endedAt: string | null
}

/**
 * Upcoming means a confirmed or live interview that has not finished yet.
 * Confirmed bookings can stay on that status after the slot ends, so Home
 * also checks the scheduled end and whether the session already closed.
 */
export function isUpcomingInterview(
  booking: Pick<InterviewerBooking, 'status' | 'startsAtUtc' | 'endsAtUtc' | 'durationMin'>,
  session?: UpcomingInterviewSession | null,
  now = new Date(),
) {
  if (booking.status === 'completed' || booking.status === 'cancelled' || booking.status === 'no_show') {
    return false
  }
  if (booking.status !== 'confirmed' && booking.status !== 'in_progress') return false
  if (session?.endedAt) return false
  const endsAt = interviewEndsAtMs(booking)
  if (Number.isNaN(endsAt) || endsAt <= now.getTime()) return false
  return true
}

function interviewEndsAtMs(
  booking: Pick<InterviewerBooking, 'startsAtUtc' | 'endsAtUtc' | 'durationMin'>,
) {
  const fromEnd = Date.parse(booking.endsAtUtc)
  if (!Number.isNaN(fromEnd)) return fromEnd
  return interviewSchedule(booking.startsAtUtc, booking.durationMin)?.endsAt ?? Number.NaN
}

export function bookingsForTab(
  bookings: InterviewerBooking[],
  tab: InterviewerBookingTab,
  sessions?: ReadonlyMap<string, UpcomingInterviewSession>,
  now = new Date(),
) {
  if (tab === 'all') {
    return [...bookings].sort((a, b) => b.startsAtUtc.localeCompare(a.startsAtUtc))
  }
  if (tab === 'upcoming') {
    return bookings.filter((item) => isUpcomingInterview(item, sessions?.get(item.id), now))
  }
  if (tab === 'completed') {
    return bookings.filter(
      (item) =>
        item.status === 'completed' ||
        ((item.status === 'confirmed' || item.status === 'in_progress') &&
          !isUpcomingInterview(item, sessions?.get(item.id), now)),
    )
  }
  return bookings.filter((item) => tabForBooking(item.status) === tab)
}

export function isActionableBookingRequest(booking: InterviewerBooking) {
  return booking.status === 'requested'
}

async function selectMyBookings(interviewerProfileId: string, select: string) {
  return supabase
    .from(TABLES.bookings)
    .select(select)
    .eq('interviewer_profile_id', interviewerProfileId)
    .order('starts_at', { ascending: true })
}

export async function listMyBookingsWithStatuses(
  statuses: readonly DbBookingStatus[],
  range?: { fromIso?: string; toExclusiveIso?: string },
): Promise<InterviewerBooking[]> {
  if (statuses.length === 0) return []
  const interviewerProfileId = await myInterviewerProfileId()
  let lastError: { message: string; code?: string; details?: string } | null = null
  for (const select of BOOKING_SELECTS) {
    let query = supabase
      .from(TABLES.bookings)
      .select(select)
      .eq('interviewer_profile_id', interviewerProfileId)
      .in('status', statuses)
      .order('starts_at', { ascending: false })
    if (range?.fromIso) query = query.gte('starts_at', range.fromIso)
    if (range?.toExclusiveIso) query = query.lt('starts_at', range.toExclusiveIso)
    const result = await query
    if (!result.error) {
      const bookings = (result.data ?? [])
        .map(parseBooking)
        .filter((item): item is InterviewerBooking => item !== null)
      const summaries = await getSummariesByBookingId(bookings.map((item) => item.id))
      return mergeSummaries(bookings, summaries)
    }
    lastError = result.error
  }
  fail(lastError)
  return []
}

async function selectMyBooking(bookingId: string, interviewerProfileId: string, select: string) {
  return supabase
    .from(TABLES.bookings)
    .select(select)
    .eq('id', bookingId)
    .eq('interviewer_profile_id', interviewerProfileId)
    .maybeSingle()
}

export async function getMyBookings(): Promise<InterviewerBooking[]> {
  const interviewerProfileId = await myInterviewerProfileId()
  let lastError: { message: string; code?: string; details?: string } | null = null
  for (const select of BOOKING_SELECTS) {
    const result = await selectMyBookings(interviewerProfileId, select)
    if (!result.error) {
      const bookings = (result.data ?? [])
        .map(parseBooking)
        .filter((item): item is InterviewerBooking => item !== null)
        .filter((item) => !isHiddenBooking(interviewerProfileId, item.id))
      const summaries = await getSummariesByBookingId(bookings.map((item) => item.id))
      return mergeSummaries(bookings, summaries)
    }
    lastError = result.error
  }
  fail(lastError)
  return []
}

export async function getMyBooking(bookingId: string): Promise<InterviewerBooking> {
  if (!isUuid(bookingId)) throw new Error('This booking is no longer available.')
  const interviewerProfileId = await myInterviewerProfileId()
  let lastError: { message: string; code?: string; details?: string } | null = null
  for (const select of BOOKING_SELECTS) {
    const result = await selectMyBooking(bookingId, interviewerProfileId, select)
    if (!result.error) {
      const booking = parseBooking(result.data)
      if (!booking) throw new Error('This booking is no longer available.')
      const summaries = await getSummariesByBookingId([booking.id])
      const merged = mergeSummaries([booking], summaries)[0]
      if (!merged) throw new Error('This booking is no longer available.')
      return merged
    }
    lastError = result.error
  }
  fail(lastError, 'load')
  throw new Error('Unable to load this booking.')
}

export async function getMyBookingsByIds(ids: string[]): Promise<Map<string, InterviewerBooking>> {
  const wanted = new Set(ids.filter(isUuid))
  const found = new Map<string, InterviewerBooking>()
  if (wanted.size === 0) return found
  const bookings = await getMyBookings()
  for (const booking of bookings) {
    if (wanted.has(booking.id)) found.set(booking.id, booking)
  }
  return found
}

export function interviewerBookingHref(bookingId: string, status?: DbBookingStatus) {
  const tab = status ? tabForBooking(status) ?? 'pending' : 'pending'
  return `/interviewer/bookings?tab=${tab}&booking=${bookingId}`
}

export async function getPendingBookingRequests(): Promise<InterviewerBooking[]> {
  const bookings = await getMyBookings()
  return bookings.filter((item) => item.status === 'requested')
}

export async function getUpcomingBookings(): Promise<InterviewerBooking[]> {
  const bookings = await getMyBookings()
  return bookings.filter((item) => isUpcomingInterview(item))
}

export async function getCompletedBookings(): Promise<InterviewerBooking[]> {
  const bookings = await getMyBookings()
  return bookings.filter((item) => item.status === 'completed')
}

export async function getCancelledBookings(): Promise<InterviewerBooking[]> {
  const bookings = await getMyBookings()
  return bookings.filter((item) => tabForBooking(item.status) === 'cancelled')
}

export async function confirmBooking(bookingId: string): Promise<InterviewerBooking> {
  if (!isUuid(bookingId)) throw new Error('This booking is no longer available.')
  const current = await getMyBooking(bookingId)
  if (current.status !== 'requested') {
    throw new Error(BOOKING_ALREADY_UPDATED)
  }
  const { error } = await supabase.rpc('confirm_booking', { p_booking_id: bookingId })
  fail(error, 'confirm')
  return getMyBooking(bookingId)
}

export async function rejectBooking(bookingId: string, reason?: string): Promise<InterviewerBooking> {
  if (!isUuid(bookingId)) throw new Error('This booking is no longer available.')
  const current = await getMyBooking(bookingId)
  if (current.status !== 'requested') {
    throw new Error(BOOKING_ALREADY_UPDATED)
  }
  const trimmed = reason?.trim() || null
  const { error } = await supabase.rpc('reject_booking', {
    p_booking_id: bookingId,
    p_reason: trimmed,
  })
  fail(error, 'reject')
  return getMyBooking(bookingId)
}

export function canCancelBooking(booking: InterviewerBooking) {
  return booking.status === 'requested' || booking.status === 'confirmed'
}

export function canDeleteBooking(booking: Pick<InterviewerBooking, 'status'>) {
  return (
    booking.status === 'expired' ||
    booking.status === 'cancelled' ||
    booking.status === 'rejected' ||
    booking.status === 'rescheduled' ||
    booking.status === 'no_show'
  )
}

export async function deleteMyBooking(bookingId: string): Promise<void> {
  if (!isUuid(bookingId)) throw new Error('Booking not found.')
  const interviewerProfileId = await myInterviewerProfileId()
  const current = await getMyBooking(bookingId)
  if (!canDeleteBooking(current)) throw new Error('Only closed bookings can be deleted.')
  hideBookingForInterviewer(interviewerProfileId, bookingId)
}

export function canRescheduleBooking(booking: InterviewerBooking) {
  // Open for pending acceptance or confirmed sessions. Service is optional —
  // bookings made from availability alone still reschedule against open slots.
  return booking.status === 'requested' || booking.status === 'confirmed'
}

export async function cancelMyBooking(bookingId: string, note?: string): Promise<InterviewerBooking> {
  if (!isUuid(bookingId)) throw new Error('Booking not found.')
  const current = await getMyBooking(bookingId)
  if (!canCancelBooking(current)) throw new Error(BOOKING_ALREADY_UPDATED)
  const { error } = await supabase.rpc('cancel_booking', {
    p_booking_id: bookingId,
    p_note: note?.trim() || null,
  })
  fail(error)
  return getMyBooking(bookingId)
}

export async function rescheduleMyBooking(
  bookingId: string,
  startsAtUtc: string,
  displayTimezone?: string,
): Promise<InterviewerBooking> {
  if (!isUuid(bookingId)) throw new Error('Booking not found.')
  const current = await getMyBooking(bookingId)
  if (!canRescheduleBooking(current)) throw new Error(BOOKING_ALREADY_UPDATED)
  const { data, error } = await supabase.rpc('reschedule_booking', {
    p_booking_id: bookingId,
    p_starts_at: startsAtUtc,
    p_display_timezone: displayTimezone ?? current.displayTimezone,
  })
  fail(error)
  const createdId = isRecord(data) ? readString(data, 'id') : null
  if (createdId) return getMyBooking(createdId)
  return getMyBooking(bookingId)
}

export type BookableSlotRow = {
  startsAtUtc: string
  endsAtUtc: string
}

export async function listMyBookableSlots(
  serviceId: string | null | undefined,
  fromIso: string,
  toIso: string,
): Promise<BookableSlotRow[]> {
  const interviewerProfileId = await myInterviewerProfileId()
  const { data, error } = await supabase.rpc('list_bookable_slots', {
    p_interviewer_profile_id: interviewerProfileId,
    p_service_id: serviceId?.trim() ? serviceId : null,
    p_from: fromIso,
    p_to: toIso,
  })
  fail(error)
  return ((data ?? []) as unknown[])
    .map((row): BookableSlotRow | null => {
      if (!isRecord(row)) return null
      const startsAtUtc = readString(row, 'starts_at')
      const endsAtUtc = readString(row, 'ends_at')
      if (!startsAtUtc || !endsAtUtc) return null
      return { startsAtUtc, endsAtUtc }
    })
    .filter((item): item is BookableSlotRow => item !== null)
}
