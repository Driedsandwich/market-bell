export type Session = { open: string; close: string }
type Holiday = { date: string; name: string }
type EarlyClose = Holiday & { close: string | null }

export type Exchange = {
  id: string
  name: string
  tz: string
  sessions: Session[] | null
  lunch: { start: string; end: string } | null
  holidays: Holiday[] | null
  early_closes: EarlyClose[] | null
  '2027_published': boolean | null
  calendar_through?: string
}

export type ScheduledExchange = Exchange & { sessions: [Session, ...Session[]] }
export type Status = 'OPEN' | 'LUNCH' | 'CLOSED' | 'HOLIDAY' | 'WEEKEND'
type EventKind = 'opens' | 'closes' | 'lunch ends'
export type MarketEvent = {
  kind: EventKind
  at: number
  minutes: number
  calendarUnknown: boolean
}
export type MarketState = {
  status: Status
  date: string
  holiday?: Holiday
  calendarUnknown: boolean
  hoursUnknown: boolean
  next: MarketEvent | null
}

type Interval = { start: number; end: number }
type Clock = { date: string; hour: number; minute: number; second: number; wall: number }

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const clocks = new Map<string, Intl.DateTimeFormat>()
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const pad = (n: number) => String(n).padStart(2, '0')

function clock(at: number, tz: string): Clock {
  let formatter = clocks.get(tz)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    })
    clocks.set(tz, formatter)
  }
  const parts: Record<string, string> = {}
  for (const part of formatter.formatToParts(at)) parts[part.type] = part.value
  const { year, month, day, hour, minute, second } = parts
  return {
    date: `${year}-${month}-${day}`, hour: Number(hour), minute: Number(minute), second: Number(second),
    wall: Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second)),
  }
}

export function wallToInstant(date: string, time: string, tz: string): number {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute, second = 0] = time.split(':').map(Number)
  const target = Date.UTC(year, month - 1, day, hour, minute, second)
  const first = target - (clock(target, tz).wall - target)
  const secondGuess = target - (clock(first, tz).wall - first)
  if (first === secondGuess || clock(secondGuess, tz).wall === target) return secondGuess
  // A skipped wall time has no exact match. Move forward across the gap.
  return Math.max(first, secondGuess)
}

function addDay(date: string): string {
  return new Date(Date.parse(date) + DAY).toISOString().slice(0, 10)
}

export function hasSessions(exchange: Exchange): exchange is ScheduledExchange {
  return Boolean(exchange.sessions?.length)
}

export function calendarThrough(exchange: Exchange): string {
  return exchange.calendar_through ?? (exchange['2027_published'] ? '2027-12-31' : '2026-12-31')
}

function tradingDay(exchange: ScheduledExchange, date: string) {
  const calendarUnknown = date > calendarThrough(exchange)
  const holiday = exchange.holidays?.find(day => day.date === date)
  const weekday = new Date(date).getUTCDay()
  const weekend = weekday === 0 || weekday === 6
  const hours: Interval[] = []
  if (holiday || weekend) return { holiday, weekend, hours, calendarUnknown, hoursUnknown: false }

  const at = (time: string) => wallToInstant(date, time, exchange.tz)
  const early = exchange.early_closes?.find(day => day.date === date)
  const limit = early?.close ? at(early.close) : Infinity
  const lunch = exchange.lunch && { start: at(exchange.lunch.start), end: at(exchange.lunch.end) }

  for (const session of exchange.sessions) {
    const start = at(session.open)
    const end = Math.min(at(session.close), limit)
    if (start >= end) continue
    if (lunch && start < lunch.end && end > lunch.start) {
      if (start < lunch.start) hours.push({ start, end: lunch.start })
      if (end > lunch.end) hours.push({ start: lunch.end, end })
    } else {
      hours.push({ start, end })
    }
  }
  hours.sort((a, b) => a.start - b.start)
  const hasLunch = lunch && hours.some(hour => hour.end === lunch.start)
    && hours.some(hour => hour.start === lunch.end)
  return {
    holiday, weekend, hours, lunch: hasLunch ? lunch : null,
    calendarUnknown, hoursUnknown: early?.close === null,
  }
}

export function marketState(exchange: ScheduledExchange, now: number): MarketState {
  const { date } = clock(now, exchange.tz)
  const today = tradingDay(exchange, date)
  const state = {
    date, holiday: today.holiday, calendarUnknown: today.calendarUnknown, hoursUnknown: today.hoursUnknown,
  }
  function event(kind: EventKind, at: number, calendarUnknown = today.calendarUnknown): MarketEvent {
    return { kind, at, calendarUnknown, minutes: Math.ceil((at - now) / MINUTE) }
  }

  const open = today.hours.find(hour => hour.start <= now && now < hour.end)
  if (open) {
    return { ...state, status: 'OPEN', next: today.hoursUnknown ? null : event('closes', open.end) }
  }
  if (today.lunch && today.lunch.start <= now && now < today.lunch.end) {
    return { ...state, status: 'LUNCH', next: today.hoursUnknown ? null : event('lunch ends', today.lunch.end) }
  }

  const status = today.holiday ? 'HOLIDAY' : today.weekend ? 'WEEKEND' : 'CLOSED'
  const later = today.hours.find(hour => hour.start > now)
  if (later) return { ...state, status, next: event('opens', later.start) }
  for (let day = addDay(date); ; day = addDay(day)) {
    const schedule = tradingDay(exchange, day)
    if (schedule.hours.length) {
      return { ...state, status, next: event('opens', schedule.hours[0].start, schedule.calendarUnknown) }
    }
  }
}

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`
}

export function formatEvent(event: MarketEvent, tz = 'UTC', hour12 = false): string {
  if (event.minutes > 24 * 60) {
    return `${event.kind} ${formatClock(event.at, tz, hour12, true)}`
  }
  return `${event.kind} in ${formatMinutes(event.minutes)}`
}

export function formatMarket(state: MarketState, tz = 'UTC', hour12 = false): string {
  // The status column already says HOLIDAY; long holiday names do not fit a 552 px row, so show the next event instead.
  if (state.next) return formatEvent(state.next, tz, hour12)
  if (state.holiday) return 'closed today'
  return 'close time unknown'
}

export function formatClock(at: number, tz: string, hour12: boolean, showWeekday = false): string {
  const { date, hour, minute } = clock(at, tz)
  const time = hour12 ? `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}` : `${pad(hour)}:${pad(minute)}`
  return showWeekday ? `${weekdays[new Date(date).getUTCDay()]} ${time}` : time
}
