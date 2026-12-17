function sameLabel(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

export function bookingOfferParts(serviceName: string, interviewType: string, durationMin?: number) {
  const service = serviceName.trim() || 'Interview'
  const type = interviewType.trim()
  const parts = [service]
  if (type && !sameLabel(service, type)) parts.push(type)
  if (durationMin !== undefined) parts.push(`${durationMin} min`)
  return parts
}

export function bookingOfferLabel(serviceName: string, interviewType: string, durationMin?: number) {
  return bookingOfferParts(serviceName, interviewType, durationMin).join(' · ')
}
