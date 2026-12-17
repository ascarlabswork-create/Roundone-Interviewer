const STORAGE_PREFIX = 'jobround.interviewer.hiddenBookings.'

type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function storageKey(interviewerProfileId: string) {
  return `${STORAGE_PREFIX}${interviewerProfileId}`
}

export function readHiddenBookingIds(interviewerProfileId: string, storage: StorageLike | null = defaultStorage()) {
  if (!interviewerProfileId || !storage) return new Set<string>()
  try {
    const raw = storage.getItem(storageKey(interviewerProfileId))
    if (!raw) return new Set<string>()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set<string>()
    return new Set(parsed.filter((item): item is string => typeof item === 'string' && item.length > 0))
  } catch {
    return new Set<string>()
  }
}

export function hideBookingForInterviewer(
  interviewerProfileId: string,
  bookingId: string,
  storage: StorageLike | null = defaultStorage(),
) {
  if (!interviewerProfileId || !bookingId || !storage) return
  const ids = readHiddenBookingIds(interviewerProfileId, storage)
  ids.add(bookingId)
  storage.setItem(storageKey(interviewerProfileId), JSON.stringify([...ids]))
}

export function isHiddenBooking(
  interviewerProfileId: string,
  bookingId: string,
  storage: StorageLike | null = defaultStorage(),
) {
  return readHiddenBookingIds(interviewerProfileId, storage).has(bookingId)
}
