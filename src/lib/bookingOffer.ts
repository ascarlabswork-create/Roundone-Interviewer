function sameLabel(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

/** Service name only when this booking actually has a service_id. Fallback "Interview" is not a service. */
export function addedBookingServiceName(
  serviceId: string | null | undefined,
  serviceName: string | null | undefined,
) {
  if (!serviceId?.trim()) return null
  const name = serviceName?.trim() ?? ''
  return name || null
}

export function bookingSessionName(booking: {
  serviceId?: string | null
  serviceName: string
  interviewType: string
}) {
  return addedBookingServiceName(booking.serviceId, booking.serviceName) ?? (booking.interviewType.trim() || 'Interview')
}

export function bookingOfferParts(serviceName: string, interviewType: string, durationMin?: number) {
  const service = serviceName.trim()
  const type = interviewType.trim()
  const parts: string[] = []
  if (service) parts.push(service)
  if (type && (!service || !sameLabel(service, type))) parts.push(type)
  if (durationMin !== undefined) parts.push(`${durationMin} min`)
  if (parts.length === 0) parts.push('Interview')
  return parts
}

export function bookingOfferLabel(serviceName: string, interviewType: string, durationMin?: number) {
  return bookingOfferParts(serviceName, interviewType, durationMin).join(' · ')
}
