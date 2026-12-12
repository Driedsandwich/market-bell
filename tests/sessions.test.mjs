import assert from 'node:assert/strict'
import test from 'node:test'
import data from '../src/data/exchanges.json' with { type: 'json' }
import {
  calendarThrough, formatEvent, formatMarket, hasSessions, marketState, wallToInstant,
} from '../src/sessions.ts'

const exchange = id => data.exchanges.find(market => market.id === id)
const state = (id, at) => marketState(exchange(id), Date.parse(at))
const iso = instant => new Date(instant).toISOString()

test('NYSE is open on 2026-12-14 at 15:00Z', () => {
  const market = state('NYSE', '2026-12-14T15:00:00Z')
  assert.equal(market.status, 'OPEN')
  assert.deepEqual(market.next, {
    kind: 'closes', at: Date.parse('2026-12-14T21:00:00Z'), minutes: 360, calendarUnknown: false,
  })
  assert.equal(formatMarket(state('NYSE', '2026-12-14T20:37:00Z')), 'closes in 23m')
})

test('NYSE is on holiday on 2026-12-25 and skips the weekend', () => {
  const market = state('NYSE', '2026-12-25T15:00:00Z')
  assert.equal(market.status, 'HOLIDAY')
  assert.equal(market.holiday.name, 'Christmas')
  assert.equal(formatMarket(market), 'opens Mon 14:30')
  assert.equal(iso(market.next.at), '2026-12-28T14:30:00.000Z')
  assert.equal(formatMarket(state('LSE', '2026-12-25T15:00:00Z')), 'opens Tue 08:00')
})

test('NYSE closes early on 2026-12-24 and then skips Christmas', () => {
  const before = state('NYSE', '2026-12-24T17:37:00Z')
  assert.equal(before.status, 'OPEN')
  assert.equal(formatEvent(before.next), 'closes in 23m')
  assert.equal(iso(before.next.at), '2026-12-24T18:00:00.000Z')
  const after = state('NYSE', '2026-12-24T18:00:00Z')
  assert.equal(after.status, 'CLOSED')
  assert.equal(iso(after.next.at), '2026-12-28T14:30:00.000Z')
})

test('NYSE opens at 13:30Z on the Monday after US DST starts', () => {
  const market = state('NYSE', '2027-03-15T12:18:00Z')
  assert.equal(iso(market.next.at), '2027-03-15T13:30:00.000Z')
  assert.equal(formatMarket(market), 'opens in 1h 12m')
  assert.equal(state('NYSE', '2027-03-15T13:30:00Z').status, 'OPEN')
})

test('London 08:00 maps to 07:00Z on the Monday after DST starts', () => {
  assert.equal(iso(wallToInstant('2027-03-28', '08:00', 'Europe/London')), '2027-03-28T07:00:00.000Z')
  assert.equal(iso(wallToInstant('2027-03-29', '08:00', 'Europe/London')), '2027-03-29T07:00:00.000Z')
})

test('LSE skips Easter Monday and opens on Tuesday at 07:00Z', () => {
  const market = state('LSE', '2027-03-29T07:00:00Z')
  assert.equal(market.status, 'HOLIDAY')
  assert.equal(market.holiday.name, 'Easter Monday')
  assert.equal(iso(market.next.at), '2027-03-30T07:00:00.000Z')
})

test('Sydney switches from UTC+11 to UTC+10 on 2027-04-04', () => {
  assert.equal(iso(wallToInstant('2027-04-03', '09:59:45', 'Australia/Sydney')), '2027-04-02T22:59:45.000Z')
  assert.equal(iso(wallToInstant('2027-04-04', '09:59:45', 'Australia/Sydney')), '2027-04-03T23:59:45.000Z')
  const sunday = state('ASX', '2027-04-04T00:00:00Z')
  assert.equal(sunday.status, 'WEEKEND')
  assert.equal(iso(sunday.next.at), '2027-04-05T00:00:00.000Z')
  assert.equal(state('ASX', '2027-04-04T23:59:00Z').next.minutes, 1)
  assert.equal(state('ASX', '2027-04-04T23:59:59Z').status, 'CLOSED')
  assert.equal(state('ASX', '2027-04-05T00:00:00Z').status, 'OPEN')
})

test('SSE enters lunch at 11:30 and reopens at 13:00 local time', () => {
  assert.equal(state('SSE', '2026-12-14T03:30:00Z').status, 'LUNCH')
  const market = state('SSE', '2026-12-14T04:19:00Z')
  assert.equal(market.status, 'LUNCH')
  assert.equal(formatMarket(market), 'lunch ends in 41m')
  assert.equal(iso(market.next.at), '2026-12-14T05:00:00.000Z')
  assert.equal(state('SSE', '2026-12-14T05:00:00Z').status, 'OPEN')
})

test('Saturday and Sunday are both weekends', () => {
  for (const date of ['2026-12-12', '2026-12-13']) {
    const market = state('NYSE', date + 'T16:00:00Z')
    assert.equal(market.status, 'WEEKEND')
    assert.equal(iso(market.next.at), '2026-12-14T14:30:00.000Z')
  }
})

test('calendar coverage uses exchange-local dates and marks projected openings', () => {
  assert.equal(calendarThrough(exchange('NYSE')), '2027-12-31')
  assert.equal(calendarThrough(exchange('SSE')), '2026-12-31')
  const before = state('SSE', '2026-12-31T15:59:59Z')
  assert.equal(before.calendarUnknown, false)
  assert.equal(before.next.calendarUnknown, true)
  const after = state('SSE', '2026-12-31T16:00:00Z')
  assert.equal(after.calendarUnknown, true)
  assert.equal(after.date, '2027-01-01')
  const krx = state('KRX', '2027-01-01T01:00:00Z')
  assert.equal(krx.calendarUnknown, true)
  assert.equal(krx.status, 'HOLIDAY')
})

test('explicit calendar_through takes precedence over 2027_published', () => {
  const market = { ...exchange('NYSE'), calendar_through: '2026-12-13' }
  assert.equal(calendarThrough(market), '2026-12-13')
  assert.equal(marketState(market, Date.parse('2026-12-14T16:00:00Z')).calendarUnknown, true)
})

test('verified sessions are included and undated close times do not produce a countdown', () => {
  assert.equal(hasSessions(exchange('JPX')), true)
  assert.equal(formatMarket(state('EURONEXT_PARIS', '2026-12-24T10:00:00Z')), 'closes in 2h 55m')
  const halfDay = state('EURONEXT_PARIS', '2027-12-24T10:00:00Z')
  assert.equal(halfDay.hoursUnknown, true)
  assert.equal(halfDay.next, null)
  assert.equal(formatMarket(halfDay), 'close time unknown')
  assert.equal(state('XETRA', '2027-12-30T10:00:00Z').hoursUnknown, true)
})

test('only waits over 24 hours use the viewer’s weekday and clock format', () => {
  const tokyo = 'Asia/Tokyo'
  const boundary = state('NYSE', '2026-12-13T14:30:00Z').next
  const over = state('NYSE', '2026-12-13T14:29:59.999Z').next
  assert.equal(formatEvent(boundary, tokyo), 'opens in 24h 0m')
  assert.equal(formatEvent(over, tokyo), 'opens Mon 23:30')
  assert.equal(formatEvent(over, tokyo, true), 'opens Mon 11:30 PM')
  assert.equal(formatEvent(over, 'Pacific/Auckland'), 'opens Tue 03:30')
})
