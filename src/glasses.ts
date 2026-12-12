import { RebuildPageContainer, TextContainerProperty } from '@evenrealities/even_hub_sdk'
import { exchanges, marketLabels, type Preferences } from './markets.ts'
import { formatClock, formatEvent, formatMarket, marketState, type MarketState } from './sessions.ts'

export type Layout = 'A' | 'C'
export type View = { all: boolean; offset: number }
const visibleRows = 5
const compactStatus = { OPEN: 'OPEN', LUNCH: 'LUNCH', CLOSED: 'CLSD', HOLIDAY: 'HOL', WEEKEND: 'CLSD' }

function activeExchanges(prefs: Preferences, view: View) {
  if (view.all) return exchanges
  return prefs.selected.flatMap(id => exchanges.filter(exchange => exchange.id === id))
}

export function maxOffset(prefs: Preferences, view: View) {
  return Math.max(0, activeExchanges(prefs, view).length - visibleRows)
}

function text(id: number, name: string, x: number, y: number, width: number, height: number, content: string) {
  return new TextContainerProperty({
    containerID: id, containerName: name, xPosition: x, yPosition: y, width, height,
    content: content || ' ', isEventCapture: id === 1 ? 1 : 0,
  })
}

function markers(state: MarketState) {
  const calendar = state.calendarUnknown || state.next?.calendarUnknown ? '?' : ''
  return calendar + (state.hoursUnknown ? '*' : '')
}

function fit(value: string, length: number): string {
  const glyphs = Array.from(value)
  return glyphs.length <= length ? value : glyphs.slice(0, length - 1).join('') + '…'
}

export function glassesPage(layout: Layout, prefs: Preferences, view: View, now: number, tz: string) {
  const markets = activeExchanges(prefs, view).map(exchange => ({
    exchange,
    label: fit(marketLabels[exchange.id] ?? exchange.id, 9),
    state: marketState(exchange, now),
  }))
  const offset = Math.min(view.offset, Math.max(0, markets.length - visibleRows))
  const rows = markets.slice(offset, offset + visibleRows)
  // First-look test: 'Selected 1–5/6' read as a selection and the clock's time zone was unclear.
  const scope = view.all ? 'All' : 'Mine'
  const range = markets.length > visibleRows
    ? ` ${offset + 1}–${offset + rows.length} of ${markets.length}`
    : ` ${markets.length}`
  const footer = `${formatClock(now, tz, prefs.hour12)} here · ${scope}${range} · Info only`
  const calendar = rows.some(row => markers(row.state).includes('?'))
  const hours = rows.some(row => row.state.hoursUnknown)
  const note = [calendar && '? Calendar unknown', hours && '* Close time unknown'].filter(Boolean).join(' · ')
  const empty = 'No exchanges selected. Tap for all.'
  const texts: TextContainerProperty[] = []
  const column = (id: number, name: string, x: number, width: number, title: string, values: string[]) =>
    text(id, name, x, 50, width, 165, [title, ...values].join('\n'))

  if (layout === 'A') {
    const upcoming = markets
      .filter(row => row.state.next)
      .sort((a, b) => a.state.next!.at - b.state.next!.at)[0]
    const next = upcoming?.state.next
    const title = next
      ? `NEXT · ${upcoming.label} ${formatEvent(next, tz, prefs.hour12)}${next.calendarUnknown ? ' ?' : ''}`
      : 'NEXT · No scheduled event'
    const header = text(1, 'next', 8, 4, 560, 47, title)
    Object.assign(header, { borderWidth: 1, borderColor: 9, borderRadius: 5, paddingLength: 8 })
    texts.push(header)
    for (let i = 0; i < visibleRows; i++) {
      const row = rows[i]
      let content = i === 0 && !rows.length ? empty : ' '
      if (row) {
        const { state, label } = row
        const summary = formatMarket(state, tz, prefs.hour12)
        const detail = state.holiday && state.next
          ? `${formatEvent(state.next, tz, prefs.hour12)} · ${fit(summary, 24)}`
          : summary
        content = `${label} ${state.status}${markers(state)} · ${detail}`
      }
      texts.push(text(2 + i, `row${i + 1}`, 12, 56 + i * 34, 552, 34, content))
    }
    texts.push(text(7, 'notes', 12, 226, 552, 28,
      note || (next?.calendarUnknown ? '? Calendar unknown' : ' ')))
  } else {
    texts.push(
      text(1, 'heading', 12, 6, 552, 41, 'MARKET BELL'),
      column(2, 'markets', 12, 102, 'MARKET', rows.map(row => row.label)),
      column(3, 'status', 115, 100, 'STATE', rows.map(row => compactStatus[row.state.status] + markers(row.state))),
      column(4, 'remaining', 217, 222, 'NEXT EVENT', rows.map(({ state }) =>
        state.next ? formatEvent(state.next, tz, prefs.hour12) : 'close time unknown')),
      column(5, 'localtime', 445, 123, 'MKT TIME', rows.map(row => formatClock(now, row.exchange.tz, false))),
      text(6, 'notes', 12, 222, 552, 30, rows.length ? note : empty),
    )
  }

  const bottom = text(8, 'footer', 12, 262, 552, 26, footer)
  bottom.textColor = 3
  texts.push(bottom)
  return new RebuildPageContainer({ containerTotalNum: texts.length, textObject: texts })
}
