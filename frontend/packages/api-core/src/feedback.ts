import type { FeedbackTicket } from './generated'

const ticketId = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i
const timestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i

export function isValidRfc3339DateTime(value: string): boolean {
  const date = timestamp.exec(value)?.[1]
  return !!date && Number.isFinite(Date.parse(value)) && new Date(date).toISOString().startsWith(date)
}

export function isFeedbackTicket(value: unknown): value is FeedbackTicket {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { id, message, status, createdAt } = value as Partial<FeedbackTicket>
  if (typeof createdAt !== 'string') return false
  return typeof id === 'string' && ticketId.test(id)
    && typeof message === 'string' && !!message.trim() && Array.from(message).length <= 2000
    && (status === 'open' || status === 'resolved')
    && isValidRfc3339DateTime(createdAt)
}

// Creation echoes the complete trimmed request, never a previously resolved ticket.
export function confirmsNewFeedback(value: unknown, message: string): boolean {
  return isFeedbackTicket(value) && value.status === 'open' && value.message === message
}
